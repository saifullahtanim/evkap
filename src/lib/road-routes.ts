export type RoadRouteOption = {
  id: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: [number, number][];
};

type RoutePoint = { latitude: number; longitude: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseRoadRoutes(value: unknown): RoadRouteOption[] {
  if (!isRecord(value) || value.code !== "Ok" || !Array.isArray(value.routes)) {
    throw new Error("No road routes were found for these locations.");
  }

  const routes = value.routes.flatMap((item, index) => {
    if (!isRecord(item) || !isRecord(item.geometry) || !Array.isArray(item.geometry.coordinates)) return [];
    if (typeof item.distance !== "number" || !Number.isFinite(item.distance) || item.distance <= 0) return [];
    if (typeof item.duration !== "number" || !Number.isFinite(item.duration) || item.duration <= 0) return [];

    const coordinates = item.geometry.coordinates.flatMap((coordinate): [number, number][] => {
      if (!Array.isArray(coordinate) || coordinate.length < 2) return [];
      const longitude = coordinate[0];
      const latitude = coordinate[1];
      if (
        typeof latitude !== "number"
        || !Number.isFinite(latitude)
        || latitude < -90
        || latitude > 90
        || typeof longitude !== "number"
        || !Number.isFinite(longitude)
        || longitude < -180
        || longitude > 180
      ) return [];
      return [[latitude, longitude]];
    });

    if (coordinates.length < 2) return [];
    return [{
      id: `route-${index + 1}`,
      distanceMeters: item.distance,
      durationSeconds: item.duration,
      coordinates,
    }];
  });

  if (routes.length === 0) throw new Error("The routing service returned no usable road routes.");
  return routes.slice(0, 3);
}

export async function fetchRoadRoutes(
  start: RoutePoint,
  end: RoutePoint,
  signal: AbortSignal,
) {
  const coordinates = `${start.longitude},${start.latitude};${end.longitude},${end.latitude}`;
  const url = new URL(`https://router.project-osrm.org/route/v1/driving/${coordinates}`);
  url.searchParams.set("overview", "full");
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("steps", "false");
  url.searchParams.set("alternatives", "3");

  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`Road route lookup failed (${response.status}).`);
  return parseRoadRoutes(await response.json());
}

export function estimateSameAreaFare(distanceMeters: number) {
  const distanceKm = distanceMeters / 1_000;
  return Math.max(30, Math.ceil((30 + distanceKm * 18) / 5) * 5);
}

export function formatRoadDistance(distanceMeters: number) {
  return distanceMeters < 1_000
    ? `${Math.round(distanceMeters)} m`
    : `${(distanceMeters / 1_000).toFixed(1)} km`;
}

export function formatRoadDuration(durationSeconds: number) {
  const minutes = Math.max(1, Math.round(durationSeconds / 60));
  if (minutes < 60) return `~${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `~${hours} hr ${remainingMinutes} min` : `~${hours} hr`;
}
