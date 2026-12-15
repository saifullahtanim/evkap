import assert from "node:assert/strict";
import test from "node:test";
import { isPlaceWithinServiceArea, isRidePlaceInput } from "@/lib/ride-place";

const bashundharaCenter = { latitude: 23.8189265, longitude: 90.4368229 };

test("validates place endpoint coordinates and labels", () => {
  assert.equal(isRidePlaceInput({
    latitude: bashundharaCenter.latitude,
    longitude: bashundharaCenter.longitude,
    label: "Block C",
  }), true);
  assert.equal(isRidePlaceInput({ latitude: 23, label: "Missing longitude" }), false);
  assert.equal(isRidePlaceInput({ latitude: 91, longitude: 90, label: "Outside coordinate range" }), false);
  assert.equal(isRidePlaceInput({ latitude: 23, longitude: 90, label: "  " }), false);
});

test("limits selected places to 2.5 km from their service-area center", () => {
  assert.equal(isPlaceWithinServiceArea({
    latitude: bashundharaCenter.latitude + 0.02,
    longitude: bashundharaCenter.longitude,
  }, bashundharaCenter), true);
  assert.equal(isPlaceWithinServiceArea({
    latitude: bashundharaCenter.latitude + 0.03,
    longitude: bashundharaCenter.longitude,
  }, bashundharaCenter), false);
});
