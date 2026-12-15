import { distanceBetweenMeters } from "@/lib/dhaka-zones";

export type RidePlaceTarget = "pickup" | "destination";
export const MAX_RIDE_PLACE_DISTANCE_METERS = 2_500;

export type RidePlaceInput = {
  latitude: number;
  longitude: number;
  label: string;
};

export type RidePlace = {
  areaName: string;
  catalogId?: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

export function isRidePlaceInput(value: unknown): value is RidePlaceInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const place = value as Record<string, unknown>;
  return typeof place.latitude === "number"
    && Number.isFinite(place.latitude)
    && place.latitude >= -90
    && place.latitude <= 90
    && typeof place.longitude === "number"
    && Number.isFinite(place.longitude)
    && place.longitude >= -180
    && place.longitude <= 180
    && typeof place.label === "string"
    && place.label.trim().length > 0
    && place.label.trim().length <= 180;
}

export function isPlaceWithinServiceArea(
  place: Pick<RidePlaceInput, "latitude" | "longitude">,
  center: { latitude: number; longitude: number },
) {
  return distanceBetweenMeters(
    place.latitude,
    place.longitude,
    center.latitude,
    center.longitude,
  ) <= MAX_RIDE_PLACE_DISTANCE_METERS;
}
