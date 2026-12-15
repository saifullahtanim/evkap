export type ServiceLocation = {
  id: string;
  societyId: string;
  nameEn: string;
  nameBn: string | null;
  latitude: number;
  longitude: number;
};

export const DHAKA_SERVICE_AREA_NAME = "Dhaka City Service Area";
export const DHAKA_CENTER: [number, number] = [23.775, 90.411];

export const INITIAL_DHAKA_LOCATIONS: ServiceLocation[] = [
  { id: "bashundhara", societyId: "10000000-0000-4000-8000-000000000001", nameEn: "Bashundhara R/A", nameBn: "বসুন্ধরা আবাসিক এলাকা", latitude: 23.8189265, longitude: 90.4368229 },
  { id: "dhaka-university", societyId: "10000000-0000-4000-8000-000000000001", nameEn: "Dhaka University", nameBn: "ঢাকা বিশ্ববিদ্যালয়", latitude: 23.7348, longitude: 90.3926 },
  { id: "niketan", societyId: "10000000-0000-4000-8000-000000000001", nameEn: "Niketan", nameBn: "নিকেতন", latitude: 23.77485, longitude: 90.41017 },
];

export const DHAKA_ZONES = INITIAL_DHAKA_LOCATIONS.map((location) => ({
  name: location.nameEn,
  latitude: location.latitude,
  longitude: location.longitude,
}));

export const DHAKA_ZONE_NAMES = DHAKA_ZONES.map(({ name }) => name);

export function coordinatesForDhakaZone(
  name: string,
  locations: readonly ServiceLocation[] = INITIAL_DHAKA_LOCATIONS,
): [number, number] {
  const location = locations.find((candidate) => candidate.nameEn === name);
  return location ? [location.latitude, location.longitude] : DHAKA_CENTER;
}

export function distanceBetweenMeters(
  latitude1: number,
  longitude1: number,
  latitude2: number,
  longitude2: number,
) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const deltaLatitude = radians(latitude2 - latitude1);
  const deltaLongitude = radians(longitude2 - longitude1);
  const haversine = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(radians(latitude1))
    * Math.cos(radians(latitude2))
    * Math.sin(deltaLongitude / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function nearestServiceLocation(
  latitude: number,
  longitude: number,
  locations: readonly ServiceLocation[],
  maxDistanceMeters = 1_000,
): ServiceLocation | null {
  let nearest: ServiceLocation | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const location of locations) {
    const distance = distanceBetweenMeters(latitude, longitude, location.latitude, location.longitude);
    if (distance < nearestDistance) {
      nearest = location;
      nearestDistance = distance;
    }
  }
  return nearestDistance <= maxDistanceMeters ? nearest : null;
}

export function estimateDhakaDemoFare(
  origin: string,
  destination: string,
  locations: readonly ServiceLocation[] = INITIAL_DHAKA_LOCATIONS,
): number {
  const [latitude1, longitude1] = coordinatesForDhakaZone(origin, locations);
  const [latitude2, longitude2] = coordinatesForDhakaZone(destination, locations);
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const deltaLatitude = radians(latitude2 - latitude1);
  const deltaLongitude = radians(longitude2 - longitude1);
  const haversine = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(radians(latitude1))
    * Math.cos(radians(latitude2))
    * Math.sin(deltaLongitude / 2) ** 2;
  const distanceKm = 2 * 6371 * Math.asin(Math.sqrt(haversine));

  return Math.max(30, Math.ceil((30 + distanceKm * 18) / 5) * 5);
}
