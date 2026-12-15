import assert from "node:assert/strict";
import test from "node:test";
import { findNearestAvailableDriverId, type DispatchVehicle } from "@/lib/ride-dispatch";

const now = Date.parse("2026-12-15T04:00:00.000Z");
const pickup = { latitude: 23.775, longitude: 90.411 };

function vehicle(
  id: string,
  driverId: string,
  latitude: number,
  longitude: number,
  overrides: Partial<DispatchVehicle> = {},
): DispatchVehicle {
  return {
    id,
    assigned_driver_id: driverId,
    operational_status: "ONLINE",
    last_lat: latitude,
    last_lng: longitude,
    last_seen_at: new Date(now - 5_000).toISOString(),
    ...overrides,
  };
}

test("chooses the nearest online driver with fresh GPS", () => {
  const vehicles = [
    vehicle("far", "driver-far", 23.815, 90.425),
    vehicle("near", "driver-near", 23.776, 90.412),
    vehicle("stale", "driver-stale", 23.7751, 90.4111, {
      last_seen_at: new Date(now - 100_000).toISOString(),
    }),
  ];

  assert.equal(findNearestAvailableDriverId(vehicles, pickup, new Set(), now), "driver-near");
});

test("skips offline and busy drivers before choosing the next nearest", () => {
  const vehicles = [
    vehicle("near", "driver-busy", 23.776, 90.412),
    vehicle("offline", "driver-offline", 23.7751, 90.4111, { operational_status: "OFFLINE" }),
    vehicle("next", "driver-next", 23.78, 90.414),
  ];

  assert.equal(findNearestAvailableDriverId(vehicles, pickup, new Set(["driver-busy"]), now), "driver-next");
});

test("does not dispatch without pickup coordinates or a live driver", () => {
  assert.equal(findNearestAvailableDriverId([], pickup, new Set(), now), null);
  assert.equal(findNearestAvailableDriverId([], { latitude: null, longitude: null }, new Set(), now), null);
});
