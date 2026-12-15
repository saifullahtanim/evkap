"use client";

import { LocateFixed } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import { DHAKA_CENTER, distanceBetweenMeters, type ServiceLocation } from "@/lib/dhaka-zones";
import { MAX_RIDE_PLACE_DISTANCE_METERS, type RidePlace, type RidePlaceTarget } from "@/lib/ride-place";
import type { RoadRouteOption } from "@/lib/road-routes";

type MapPoint = { lat: number; lng: number };
type MapVehicle = {
  id: string;
  driver: string;
  zone: string;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  lastSeenAt?: string | null;
};
type MapIcon = {
  path: string;
  scale: number;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWeight: number;
};
type GoogleMarker = {
  setMap: (map: GoogleMap | null) => void;
  addListener: (event: string, listener: () => void) => void;
};
type GoogleMap = {
  setCenter: (point: MapPoint) => void;
  setZoom: (zoom: number) => void;
  fitBounds: (bounds: GoogleMapBounds, padding?: number) => void;
};
type GoogleMapBounds = { extend: (point: MapPoint) => void };
type GoogleMapsApi = {
  Map: new (element: HTMLElement, options: {
    center: MapPoint;
    zoom: number;
    mapTypeControl: boolean;
    mapTypeId: string;
    fullscreenControl: boolean;
    streetViewControl: boolean;
  }) => GoogleMap;
  Marker: new (options: {
    map: GoogleMap;
    position: MapPoint;
    title: string;
    label?: string;
    icon?: MapIcon;
  }) => GoogleMarker;
  InfoWindow: new (options: { content: HTMLElement }) => {
    open: (options: { map: GoogleMap; anchor: GoogleMarker }) => void;
  };
  LatLngBounds: new () => GoogleMapBounds;
  SymbolPath: { CIRCLE: string };
};
type LeafletModule = typeof import("leaflet");
type MapPlace = {
  id: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMapPlaces(value: unknown, center: MapPoint): MapPlace[] {
  if (!isRecord(value) || !Array.isArray(value.features)) {
    throw new Error("Place search returned an invalid response.");
  }

  const places: MapPlace[] = [];
  for (const item of value.features) {
    if (!isRecord(item) || !isRecord(item.geometry) || !Array.isArray(item.geometry.coordinates)) continue;
    const [longitudeValue, latitudeValue] = item.geometry.coordinates;
    const latitude = Number(latitudeValue);
    const longitude = Number(longitudeValue);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    if (distanceBetweenMeters(center.lat, center.lng, latitude, longitude) > MAX_RIDE_PLACE_DISTANCE_METERS) continue;
    const properties = isRecord(item.properties) ? item.properties : {};
    const labels = ["name", "street", "locality", "district", "city", "country"]
      .map((key) => properties[key])
      .filter((label): label is string => typeof label === "string" && Boolean(label.trim()));
    const uniqueLabels = [...new Set(labels)];
    const name = uniqueLabels[0];
    if (!name) continue;
    const id = typeof properties.osm_id === "number" || typeof properties.osm_id === "string"
      ? `${String(properties.osm_type ?? "osm")}-${properties.osm_id}`
      : `${latitude},${longitude}`;
    places.push({ id, name, displayName: uniqueLabels.join(", "), latitude, longitude });
  }
  return places;
}

function directionsUrl(start: MapPoint, end: MapPoint): string {
  const route = `${start.lat},${start.lng};${end.lat},${end.lng}`;
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(route)}`;
}

function isFreshOnlineVehicle(
  vehicle: MapVehicle,
): vehicle is MapVehicle & { latitude: number; longitude: number; lastSeenAt: string } {
  return vehicle.status === "Online"
    && vehicle.latitude != null
    && vehicle.longitude != null
    && vehicle.lastSeenAt != null
    && Date.now() - new Date(vehicle.lastSeenAt).getTime() <= 90_000;
}

declare global {
  interface Window {
    google?: { maps?: GoogleMapsApi };
  }
}

let googleMapsRequest: Promise<GoogleMapsApi> | null = null;

function loadGoogleMapsApi(apiKey: string): Promise<GoogleMapsApi> {
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (googleMapsRequest) return googleMapsRequest;

  googleMapsRequest = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.evkapGoogleMaps = "true";
    script.onload = () => {
      if (window.google?.maps) resolve(window.google.maps);
      else reject(new Error("Google Maps loaded without its API."));
    };
    script.onerror = () => {
      googleMapsRequest = null;
      reject(new Error("Google Maps could not be loaded."));
    };
    document.head.appendChild(script);
  });

  return googleMapsRequest;
}

function infoWindowContent(location: ServiceLocation): HTMLElement {
  const content = document.createElement("div");
  content.className = "google-map-info";

  const title = document.createElement("strong");
  title.textContent = location.nameEn;
  content.appendChild(title);

  const bengaliName = document.createElement("span");
  bengaliName.textContent = location.nameBn ?? "";
  content.appendChild(bengaliName);

  const coordinates = document.createElement("small");
  coordinates.textContent = `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
  content.appendChild(coordinates);

  const detailsLink = document.createElement("a");
  detailsLink.href = `https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=16/${location.latitude}/${location.longitude}`;
  detailsLink.target = "_blank";
  detailsLink.rel = "noreferrer";
  detailsLink.textContent = "Open area in OpenStreetMap";
  content.appendChild(detailsLink);

  return content;
}

function LocalServiceMap({
  pickup,
  destination,
  serviceLocations,
  vehicles = [],
  showZones,
  pickupPlace,
  dropoffPlace,
  onPlaceSelected,
  mapSelectionTarget,
  roadRoutes = [],
  selectedRoadRouteIndex = 0,
}: Pick<DhakaMapProps, "pickup" | "destination" | "serviceLocations" | "vehicles" | "showZones" | "pickupPlace" | "dropoffPlace" | "onPlaceSelected" | "mapSelectionTarget" | "roadRoutes" | "selectedRoadRouteIndex">) {
  const mapElement = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const locationMarkers = useRef<LayerGroup | null>(null);
  const placeMarkers = useRef<LayerGroup | null>(null);
  const routeLayers = useRef<LayerGroup | null>(null);
  const placeLookupAbort = useRef<AbortController | null>(null);
  const [leaflet, setLeaflet] = useState<LeafletModule | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<MapPlace | null>(null);
  const [locationError, setLocationError] = useState("");
  const [locating, setLocating] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<MapPoint | null>(null);

  const pickupLocation = serviceLocations.find((location) => location.nameEn === pickup);
  const selectedLocation = pickupLocation ?? serviceLocations[0];
  const destinationLocation = serviceLocations.find((location) => location.nameEn === destination);
  const selectionArea = mapSelectionTarget === "pickup"
    ? pickupLocation
    : mapSelectionTarget === "destination"
      ? destinationLocation
      : undefined;
  const selectedLatitude = pickupPlace?.latitude ?? selectedLocation?.latitude;
  const selectedLongitude = pickupPlace?.longitude ?? selectedLocation?.longitude;
  const startArea = pickupLocation ?? selectedLocation;
  const startPoint = pickupPlace
    ? { lat: pickupPlace.latitude, lng: pickupPlace.longitude }
    : startArea
      ? { lat: startArea.latitude, lng: startArea.longitude }
      : null;
  const endPoint = dropoffPlace
    ? { lat: dropoffPlace.latitude, lng: dropoffPlace.longitude }
    : selectedPlace
    ? { lat: selectedPlace.latitude, lng: selectedPlace.longitude }
    : destinationLocation && destinationLocation.id !== pickupLocation?.id
      ? { lat: destinationLocation.latitude, lng: destinationLocation.longitude }
      : null;
  const selectedPlaceLabel = selectedPlace?.name
    ?? (mapSelectionTarget === "destination" ? dropoffPlace?.name : pickupPlace?.name)
    ?? dropoffPlace?.name
    ?? pickupPlace?.name;
  const directions = startPoint && endPoint
    ? directionsUrl(startPoint, endPoint)
    : null;

  useEffect(() => {
    let active = true;
    void import("leaflet")
      .then((module) => {
        if (!active || !mapElement.current) return;

        const instance = module.map(mapElement.current, {
          center: DHAKA_CENTER,
          zoom: 13,
          zoomControl: true,
          scrollWheelZoom: true,
        });
        const tiles = module.tileLayer(OSM_TILE_URL, {
          maxZoom: 19,
          attribution: OSM_ATTRIBUTION,
        });
        tiles.on("tileerror", () => {
          if (active) setMapError("OpenStreetMap tiles could not be loaded. Check your internet connection.");
        });
        tiles.addTo(instance);
        locationMarkers.current = module.layerGroup().addTo(instance);
        placeMarkers.current = module.layerGroup().addTo(instance);
        routeLayers.current = module.layerGroup().addTo(instance);
        map.current = instance;
        setLeaflet(module);
        setMapReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMapError(error instanceof Error ? error.message : "The interactive map could not be loaded.");
      });

    return () => {
      active = false;
      placeLookupAbort.current?.abort();
      map.current?.remove();
      map.current = null;
      locationMarkers.current = null;
      placeMarkers.current = null;
      routeLayers.current = null;
    };
  }, []);

  useEffect(() => {
    if (!leaflet || !mapReady || !map.current || serviceLocations.length === 0) return;

    if (showZones) {
      const bounds = leaflet.latLngBounds(
        serviceLocations.map((location) => [location.latitude, location.longitude]),
      );
      map.current.fitBounds(bounds.pad(0.18), { maxZoom: 12 });
      return;
    }

    if (mapSelectionTarget && selectionArea) {
      map.current.setView([selectionArea.latitude, selectionArea.longitude], 15);
      return;
    }

    const activeRoute = roadRoutes[selectedRoadRouteIndex];
    if (activeRoute?.coordinates.length) {
      const bounds = leaflet.latLngBounds(activeRoute.coordinates);
      map.current.fitBounds(bounds.pad(0.12), { maxZoom: 15 });
    } else if (pickupPlace && dropoffPlace) {
      const bounds = leaflet.latLngBounds(
        [pickupPlace.latitude, pickupPlace.longitude],
        [dropoffPlace.latitude, dropoffPlace.longitude],
      );
      map.current.fitBounds(bounds.pad(0.2), { maxZoom: 15 });
    } else if (selectedLatitude !== undefined && selectedLongitude !== undefined) {
      map.current.setView([selectedLatitude, selectedLongitude], pickupPlace ? 17 : 15);
    }
  }, [leaflet, mapReady, mapSelectionTarget, pickupPlace, dropoffPlace, roadRoutes, selectedRoadRouteIndex, selectedLatitude, selectedLongitude, selectionArea, serviceLocations, showZones]);

  useEffect(() => {
    if (!leaflet || !mapReady || !routeLayers.current) return;

    const layer = routeLayers.current;
    layer.clearLayers();
    roadRoutes.forEach((route, index) => {
      const selected = index === selectedRoadRouteIndex;
      leaflet.polyline(route.coordinates, {
        color: selected ? "#16835d" : "#6f8792",
        opacity: selected ? 0.9 : 0.48,
        weight: selected ? 5 : 3,
        dashArray: selected ? undefined : "6 7",
      }).addTo(layer);
    });
  }, [leaflet, mapReady, roadRoutes, selectedRoadRouteIndex]);

  useEffect(() => {
    if (!leaflet || !mapReady || !locationMarkers.current) return;

    const layer = locationMarkers.current;
    layer.clearLayers();
    const currentPickupLocation = serviceLocations.find((location) => location.nameEn === pickup);
    const currentDestinationLocation = serviceLocations.find((location) => location.nameEn === destination);
    const addPoint = (point: MapPoint, title: string, kind: "pickup" | "destination" | "area") => {
      const fillColor = kind === "pickup" ? "#16835d" : kind === "destination" ? "#2379b8" : "#547286";
      const marker: CircleMarker = leaflet.circleMarker(
        [point.lat, point.lng],
        {
          radius: kind === "pickup" ? 9 : 7,
          color: "#ffffff",
          weight: 3,
          fillColor,
          fillOpacity: 1,
        },
      );
      marker.bindTooltip(title, {
        permanent: kind !== "area" || showZones,
        direction: "top",
        className: "map-area-tooltip",
      });
      marker.addTo(layer);
    };
    const addLocation = (location: ServiceLocation, kind: "pickup" | "destination" | "area") => {
      addPoint({ lat: location.latitude, lng: location.longitude }, location.nameEn, kind);
    };

    if (showZones) {
      serviceLocations.forEach((location) => addLocation(location, "area"));
    } else {
      if (!pickupPlace && currentPickupLocation) {
        addLocation(currentPickupLocation, "pickup");
      }
      if (!dropoffPlace && currentDestinationLocation && currentDestinationLocation.id !== currentPickupLocation?.id) {
        addLocation(currentDestinationLocation, "destination");
      }
    }

    vehicles.filter(isFreshOnlineVehicle).forEach((vehicle) => {
      const marker = leaflet.circleMarker(
        [vehicle.latitude, vehicle.longitude],
        {
          radius: 7,
          color: "#ffffff",
          weight: 2,
          fillColor: "#1d3340",
          fillOpacity: 1,
        },
      );
      marker.bindTooltip(`${vehicle.id} · ${vehicle.driver}`);
      marker.addTo(layer);
    });
  }, [destination, dropoffPlace, leaflet, mapReady, pickup, pickupPlace, serviceLocations, showZones, vehicles]);

  useEffect(() => {
    setSelectedPlace(null);
    setLocationError("");
  }, [destination, pickup]);

  useEffect(() => {
    if (!leaflet || !mapReady || !map.current || !placeMarkers.current) return;

    const layer = placeMarkers.current;
    layer.clearLayers();
    const points = [
      ...(pickupPlace ? [{ latitude: pickupPlace.latitude, longitude: pickupPlace.longitude, name: `P · ${pickupPlace.name}`, color: "#16835d" }] : []),
      ...(dropoffPlace ? [{ latitude: dropoffPlace.latitude, longitude: dropoffPlace.longitude, name: `D · ${dropoffPlace.name}`, color: "#2379b8" }] : []),
      ...(!pickupPlace && !dropoffPlace && selectedPlace
        ? [{ latitude: selectedPlace.latitude, longitude: selectedPlace.longitude, name: selectedPlace.name, color: "#2379b8" }]
        : []),
      ...(currentLocation
        ? [{ latitude: currentLocation.lat, longitude: currentLocation.lng, name: "You are here", color: "#385ed8" }]
        : []),
    ];

    points.forEach((point) => {
      const marker = leaflet.circleMarker(
        [point.latitude, point.longitude],
        {
          radius: 9,
          color: "#ffffff",
          weight: 3,
          fillColor: point.color,
          fillOpacity: 1,
        },
      );
      marker.bindTooltip(point.name, {
        permanent: true,
        direction: "top",
        className: "map-area-tooltip",
      });
      marker.addTo(layer);
    });
  }, [currentLocation, dropoffPlace, leaflet, mapReady, pickupPlace, selectedPlace]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !mapReady || !mapSelectionTarget || !selectionArea || !onPlaceSelected) return;

    const container = instance.getContainer();
    container.classList.add("map-selecting");
    const handleMapClick = (event: import("leaflet").LeafletMouseEvent) => {
      const point = { lat: event.latlng.lat, lng: event.latlng.lng };
      if (distanceBetweenMeters(selectionArea.latitude, selectionArea.longitude, point.lat, point.lng) > MAX_RIDE_PLACE_DISTANCE_METERS) {
        setLocationError(`Choose a point within 2.5 km of ${selectionArea.nameEn}.`);
        return;
      }

      placeLookupAbort.current?.abort();
      const controller = new AbortController();
      placeLookupAbort.current = controller;
      setLocationError("");

      void (async () => {
        try {
          const params = new URLSearchParams({
            lat: String(point.lat),
            lon: String(point.lng),
            lang: "en",
          });
          const response = await fetch(`https://photon.komoot.io/reverse?${params.toString()}`, {
            headers: { "Accept-Language": "en" },
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`Map place lookup failed (${response.status}).`);
          const places = parseMapPlaces(await response.json(), point);
          const place = places[0];
          const coordinateLabel = `Map pin (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`;
          const selected: RidePlace = {
            areaName: selectionArea.nameEn,
            name: place?.name ?? "Map pin",
            displayName: place?.displayName ?? coordinateLabel,
            latitude: point.lat,
            longitude: point.lng,
          };

          setSelectedPlace({
            id: place?.id ?? `${point.lat},${point.lng}`,
            name: selected.name,
            displayName: selected.displayName,
            latitude: point.lat,
            longitude: point.lng,
          });
          onPlaceSelected(mapSelectionTarget, selected);
          setLocationError(place ? "" : "No nearby OSM place name was found; this map pin will be used.");
          instance.flyTo([point.lat, point.lng], 17);
        } catch (error: unknown) {
          if (controller.signal.aborted) return;
          setLocationError(error instanceof Error ? error.message : "Map place lookup failed.");
        } finally {
          if (placeLookupAbort.current === controller) placeLookupAbort.current = null;
        }
      })();
    };

    instance.on("click", handleMapClick);
    return () => {
      container.classList.remove("map-selecting");
      instance.off("click", handleMapClick);
    };
  }, [mapReady, mapSelectionTarget, onPlaceSelected, selectionArea]);

  function findMyLocation() {
    if (!navigator.geolocation) {
      setLocationError("Current location is not available in this browser.");
      return;
    }

    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        setCurrentLocation(point);
        map.current?.flyTo([point.lat, point.lng], 17);
        setLocating(false);
      },
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? "Allow location access in your browser to find your position."
          : error.code === error.POSITION_UNAVAILABLE
            ? "Your current location could not be determined."
            : "Finding your location timed out. Try again.";
        setLocationError(message);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 15_000 },
    );
  }

  return (
    <div className="map-fallback" role="region" aria-label="Interactive OpenStreetMap of the selected Dhaka service area">
      <div ref={mapElement} className="osm-map-canvas" aria-label="Drag to explore streets; use plus and minus to zoom" />
      {mapSelectionTarget && selectionArea && (
        <div className="map-selection-hint" role="status">
          Tap the map to set your {mapSelectionTarget} in {selectionArea.nameEn}
        </div>
      )}
      {directions && (
        <a className="map-directions-link" href={directions} target="_blank" rel="noreferrer">
          Open directions
        </a>
      )}
      {selectedPlaceLabel && <div className="map-selected-place">{selectedPlaceLabel}</div>}
      <button
        className="map-location-button"
        type="button"
        onClick={findMyLocation}
        disabled={locating}
        aria-label="Find my current location"
        title="Find my current location"
      >
        <LocateFixed size={18} />
      </button>
      {(mapError || locationError) && (
        <div className="map-fallback-note" role="status">{locationError || mapError}</div>
      )}
    </div>
  );
}

type DhakaMapProps = {
  pickup?: string;
  destination?: string;
  serviceLocations: ServiceLocation[];
  vehicles?: MapVehicle[];
  showZones?: boolean;
  pickupPlace?: RidePlace | null;
  dropoffPlace?: RidePlace | null;
  onPlaceSelected?: (target: RidePlaceTarget, place: RidePlace) => void;
  mapSelectionTarget?: RidePlaceTarget | null;
  roadRoutes?: RoadRouteOption[];
  selectedRoadRouteIndex?: number;
};

export default function DhakaMap({
  pickup,
  destination,
  serviceLocations,
  vehicles = [],
  showZones = false,
  pickupPlace = null,
  dropoffPlace = null,
  onPlaceSelected,
  mapSelectionTarget = null,
  roadRoutes = [],
  selectedRoadRouteIndex = 0,
}: DhakaMapProps) {
  const usesOpenStreetMap = Boolean(onPlaceSelected);
  const mapElement = useRef<HTMLDivElement>(null);
  const map = useRef<GoogleMap | null>(null);
  const markers = useRef<GoogleMarker[]>([]);
  const [mapsApi, setMapsApi] = useState<GoogleMapsApi | null>(null);
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
    if (!apiKey || usesOpenStreetMap) return;

    let active = true;
    loadGoogleMapsApi(apiKey)
      .then((api) => {
        if (!active || !mapElement.current) return;
        map.current = new api.Map(mapElement.current, {
          center: { lat: DHAKA_CENTER[0], lng: DHAKA_CENTER[1] },
          zoom: 13,
          mapTypeControl: true,
          mapTypeId: "roadmap",
          fullscreenControl: true,
          streetViewControl: true,
        });
        setMapsApi(api);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMapError(error instanceof Error ? error.message : "Google Maps could not be loaded.");
      });

    return () => {
      active = false;
    };
  }, [usesOpenStreetMap]);

  useEffect(() => {
    if (!mapsApi || !map.current || serviceLocations.length === 0) return;

    markers.current.forEach((marker) => marker.setMap(null));
    markers.current = [];

    const selectedLocation = serviceLocations.find((location) => location.nameEn === pickup) ?? serviceLocations[0];
    const destinationLocation = serviceLocations.find((location) => location.nameEn === destination);
    const bounds = new mapsApi.LatLngBounds();
    let hasBounds = false;
    const addCoordinateMarker = (point: MapPoint, title: string, label: string, color: string) => {
      const marker = new mapsApi.Marker({
        map: map.current!,
        position: point,
        title,
        label,
        icon: {
          path: mapsApi.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3,
        },
      });
      markers.current.push(marker);
      bounds.extend(point);
      hasBounds = true;
    };
    const addAreaMarker = (location: ServiceLocation, label: string, color: string) => {
      const marker = new mapsApi.Marker({
        map: map.current!,
        position: { lat: location.latitude, lng: location.longitude },
        title: location.nameEn,
        label,
        icon: {
          path: mapsApi.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3,
        },
      });
      const infoWindow = new mapsApi.InfoWindow({ content: infoWindowContent(location) });
      marker.addListener("click", () => infoWindow.open({ map: map.current!, anchor: marker }));
      markers.current.push(marker);
      bounds.extend({ lat: location.latitude, lng: location.longitude });
      hasBounds = true;
    };

    if (showZones) {
      serviceLocations.forEach((location) => {
        addAreaMarker(location, location.id === selectedLocation.id ? "●" : "•", location.id === selectedLocation.id ? "#1573ca" : "#7c8994");
      });
    } else if (selectedLocation) {
      if (pickupPlace) {
        addCoordinateMarker(
          { lat: pickupPlace.latitude, lng: pickupPlace.longitude },
          pickupPlace.displayName,
          "P",
          "#16835d",
        );
      } else {
        addAreaMarker(selectedLocation, "P", "#16835d");
      }
      if (dropoffPlace) {
        addCoordinateMarker(
          { lat: dropoffPlace.latitude, lng: dropoffPlace.longitude },
          dropoffPlace.displayName,
          "D",
          "#2379b8",
        );
      } else if (destinationLocation && destinationLocation.id !== selectedLocation.id) {
        addAreaMarker(destinationLocation, "D", "#2379b8");
      }
    }

    vehicles.forEach((vehicle) => {
      if (
        vehicle.status !== "Online"
        || vehicle.latitude == null
        || vehicle.longitude == null
        || !vehicle.lastSeenAt
        || Date.now() - new Date(vehicle.lastSeenAt).getTime() > 90_000
      ) return;
      const marker = new mapsApi.Marker({
        map: map.current!,
        position: { lat: vehicle.latitude, lng: vehicle.longitude },
        title: `${vehicle.id} · ${vehicle.driver}`,
        label: "EV",
      });
      markers.current.push(marker);
    });

    if (showZones && hasBounds) {
      map.current.fitBounds(bounds, 60);
    } else if (selectedLocation) {
      map.current.setCenter({
        lat: pickupPlace?.latitude ?? selectedLocation.latitude,
        lng: pickupPlace?.longitude ?? selectedLocation.longitude,
      });
      map.current.setZoom(pickupPlace ? 17 : 15);
    }
  }, [destination, dropoffPlace, mapsApi, pickup, pickupPlace, serviceLocations, showZones, vehicles]);

  return (
    <div className="zone-map">
      <div
        ref={mapElement}
        className="zone-map-canvas google-map-canvas"
        aria-label="Google Map of selected service area"
        style={{ visibility: mapError || !mapsApi || usesOpenStreetMap ? "hidden" : "visible" }}
      />
      {(mapError || !mapsApi || usesOpenStreetMap) && (
        <LocalServiceMap
          pickup={pickup}
          destination={destination}
          serviceLocations={serviceLocations}
          vehicles={vehicles}
          showZones={showZones}
          pickupPlace={pickupPlace}
          dropoffPlace={dropoffPlace}
          onPlaceSelected={onPlaceSelected}
          mapSelectionTarget={mapSelectionTarget}
          roadRoutes={roadRoutes}
          selectedRoadRouteIndex={selectedRoadRouteIndex}
        />
      )}
      {mapError && !usesOpenStreetMap && <span className="map-fallback-note map-fallback-status">{mapError}</span>}
    </div>
  );
}
