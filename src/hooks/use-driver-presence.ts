"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl, getApiAccessToken } from "@/lib/api-client";

type DriverVehicle = {
  id: string;
  operational_status: "ONLINE" | "OFFLINE" | "CHARGING" | "DAMAGED";
};

type PresenceResponse = { vehicle?: DriverVehicle | null; error?: string };
type ApiResponse = { error?: string };

function currentPosition() {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This device does not support GPS location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000,
    });
  });
}

function positionErrorMessage(error: unknown) {
  if (typeof GeolocationPositionError !== "undefined" && error instanceof GeolocationPositionError) {
    if (error.code === error.PERMISSION_DENIED) return "Allow location access to go online.";
    if (error.code === error.POSITION_UNAVAILABLE) return "Your phone could not determine its GPS location.";
    if (error.code === error.TIMEOUT) return "Getting your GPS location timed out. Try again.";
  }
  return error instanceof Error ? error.message : "Driver location could not be updated.";
}

export function useDriverPresence(enabled: boolean) {
  const [vehicleId, setVehicleId] = useState("");
  const [online, setOnline] = useState(false);
  const [isLoading, setIsLoading] = useState(enabled);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState("");
  const watchId = useRef<number | null>(null);
  const heartbeat = useRef<number | null>(null);
  const lastSentAt = useRef(0);

  const stopTracking = useCallback(() => {
    if (watchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    if (heartbeat.current !== null) {
      window.clearInterval(heartbeat.current);
      heartbeat.current = null;
    }
    lastSentAt.current = 0;
  }, []);

  const updatePresence = useCallback(async (
    accessToken: string,
    status: "ONLINE" | "OFFLINE",
    assignedVehicleId = vehicleId,
  ) => {
    if (!assignedVehicleId) throw new Error("No vehicle is assigned to this driver yet. Ask your administrator to assign one.");
    const response = await fetch(apiUrl("/api/vehicles/presence"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ vehicleId: assignedVehicleId, status }),
    });
    const result = await response.json() as ApiResponse;
    if (!response.ok) throw new Error(result.error ?? "Driver availability could not be updated.");
  }, [vehicleId]);

  const sendPosition = useCallback(async (position: GeolocationPosition, accessToken: string) => {
    const now = Date.now();
    if (now - lastSentAt.current < 12000) return;
    lastSentAt.current = now;
    const response = await fetch(apiUrl("/api/zones/match"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }),
    });
    const result = await response.json() as ApiResponse;
    if (!response.ok) throw new Error(result.error ?? "Your current zone could not be updated.");
  }, []);

  const goOfflineAfterGpsFailure = useCallback(async (trackingError: unknown, assignedVehicleId = vehicleId) => {
    const message = positionErrorMessage(trackingError);
    stopTracking();
    setOnline(false);
    setError(message);
    if (!assignedVehicleId) return;

    try {
      const accessToken = await getApiAccessToken();
      await updatePresence(accessToken, "OFFLINE", assignedVehicleId);
    } catch (offlineError) {
      const detail = offlineError instanceof Error ? offlineError.message : "availability could not be changed.";
      setError(`${message} The backend could not confirm that you are offline: ${detail}`);
    }
  }, [stopTracking, updatePresence, vehicleId]);

  const startTracking = useCallback((accessToken: string, assignedVehicleId: string) => {
    if (!navigator.geolocation) throw new Error("This device does not support GPS location.");
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        void sendPosition(position, accessToken).catch((trackingError: unknown) => {
          void goOfflineAfterGpsFailure(trackingError, assignedVehicleId);
        });
      },
      (trackingError) => {
        void goOfflineAfterGpsFailure(trackingError, assignedVehicleId);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    heartbeat.current = window.setInterval(() => {
      void currentPosition()
        .then((position) => sendPosition(position, accessToken))
        .catch((trackingError: unknown) => goOfflineAfterGpsFailure(trackingError, assignedVehicleId));
    }, 25000);
  }, [goOfflineAfterGpsFailure, sendPosition]);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }

    let active = true;
    const loadPresence = async () => {
      setIsLoading(true);
      let accessToken = "";
      let assignedVehicle: DriverVehicle | null = null;
      try {
        accessToken = await getApiAccessToken();
        const response = await fetch(apiUrl("/api/vehicles/presence"), {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const result = await response.json() as PresenceResponse;
        if (!response.ok) throw new Error(result.error ?? "Driver availability could not be loaded.");
        assignedVehicle = result.vehicle ?? null;
        if (!active) return;
        setVehicleId(assignedVehicle?.id ?? "");
        if (assignedVehicle?.operational_status !== "ONLINE") {
          setOnline(false);
          return;
        }

        const position = await currentPosition();
        await sendPosition(position, accessToken);
        if (!active) return;
        setOnline(true);
        startTracking(accessToken, assignedVehicle.id);
      } catch (loadError) {
        if (!active) return;
        setOnline(false);
        setError(positionErrorMessage(loadError));
        if (assignedVehicle?.operational_status === "ONLINE" && accessToken) {
          try {
            await updatePresence(accessToken, "OFFLINE", assignedVehicle.id);
          } catch (offlineError) {
            const detail = offlineError instanceof Error ? offlineError.message : "availability could not be changed.";
            setError(`${positionErrorMessage(loadError)} The backend could not confirm that you are offline: ${detail}`);
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadPresence();
    return () => {
      active = false;
      stopTracking();
    };
  }, [enabled, sendPosition, startTracking, stopTracking, updatePresence]);

  useEffect(() => {
    if (!error) return;
    const timeout = window.setTimeout(() => setError(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [error]);

  const toggleOnline = useCallback(async () => {
    if (isUpdating) return;
    setError("");
    setIsUpdating(true);
    try {
      const accessToken = await getApiAccessToken();
      if (online) {
        await updatePresence(accessToken, "OFFLINE");
        stopTracking();
        setOnline(false);
        return;
      }

      const position = await currentPosition();
      await updatePresence(accessToken, "ONLINE");
      try {
        await sendPosition(position, accessToken);
        startTracking(accessToken, vehicleId);
      } catch (trackingError) {
        stopTracking();
        await updatePresence(accessToken, "OFFLINE");
        throw trackingError;
      }
      setOnline(true);
    } catch (toggleError) {
      setError(positionErrorMessage(toggleError));
    } finally {
      setIsUpdating(false);
    }
  }, [isUpdating, online, sendPosition, startTracking, stopTracking, updatePresence, vehicleId]);

  return {
    online,
    vehicleId,
    isLoading,
    isUpdating,
    error,
    toggleOnline,
  };
}
