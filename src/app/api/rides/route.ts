import { NextResponse } from "next/server";
import {
  isPlaceWithinServiceArea,
  isRidePlaceInput,
  type RidePlaceInput,
} from "@/lib/ride-place";
import { distanceBetweenMeters } from "@/lib/dhaka-zones";
import { fetchRoadRoutes } from "@/lib/road-routes";
import { createSupabaseAdminClient, getBearerToken, createSupabaseRequestClient } from "@/lib/supabase";

type RideRequest = {
  routeId?: string;
  pickupZoneId?: string;
  dropoffZoneId?: string;
  paymentMethod?: "BKASH" | "NAGAD" | "ROCKET" | "CARD";
  roadRouteIndex?: number;
  pickupPlace?: RidePlaceInput | null;
  dropoffPlace?: RidePlaceInput | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptionalRidePlace(value: unknown): value is RidePlaceInput | null | undefined {
  return value === undefined || value === null || isRidePlaceInput(value);
}

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Request body must be a JSON object." }, { status: 400 });
  }
  const payload = body as RideRequest;

  if (
    !payload.pickupZoneId
    || !payload.dropoffZoneId
    || (payload.paymentMethod !== undefined && !["BKASH", "NAGAD", "ROCKET", "CARD"].includes(payload.paymentMethod))
    || (payload.roadRouteIndex !== undefined && (!Number.isInteger(payload.roadRouteIndex) || payload.roadRouteIndex < 0 || payload.roadRouteIndex > 2))
    || !isOptionalRidePlace(payload.pickupPlace)
    || !isOptionalRidePlace(payload.dropoffPlace)
  ) {
    return NextResponse.json({ error: "Choose valid pickup and drop-off locations and a supported payment method." }, { status: 400 });
  }
  let supabase;
  try {
    supabase = createSupabaseRequestClient(accessToken);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Supabase is not configured." },
      { status: 503 },
    );
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Your session is invalid or expired." }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, society_id, role")
    .eq("id", authData.user.id)
    .single();

  if (profileError || !profile) {
    return NextResponse.json({ error: "A verified community profile is required." }, { status: 403 });
  }
  if (profile.role !== "PASSENGER") {
    return NextResponse.json({ error: "Only passengers can request rides." }, { status: 403 });
  }

  let routeQuery = supabase
    .from("routes")
    .select("id, society_id, origin_zone_id, destination_zone_id, fixed_fare_bdt")
    .eq("society_id", profile.society_id)
    .eq("is_active", true);
  if (payload.routeId) {
    routeQuery = routeQuery.eq("id", payload.routeId);
  } else {
    routeQuery = routeQuery
      .eq("origin_zone_id", payload.pickupZoneId)
      .eq("destination_zone_id", payload.dropoffZoneId);
  }
  const { data: route, error: routeError } = await routeQuery.limit(1).maybeSingle();

  if (routeError || !route) {
    return NextResponse.json({ error: "That route is not available in your community." }, { status: 404 });
  }
  if (
    route.origin_zone_id !== payload.pickupZoneId ||
    route.destination_zone_id !== payload.dropoffZoneId
  ) {
    return NextResponse.json({ error: "Pickup and drop-off must match the approved route." }, { status: 400 });
  }

  const placeSelections: { place: RidePlaceInput; zoneId: string; title: string }[] = [];
  if (payload.pickupPlace) {
    placeSelections.push({ place: payload.pickupPlace, zoneId: route.origin_zone_id, title: "Pickup" });
  }
  if (payload.dropoffPlace) {
    placeSelections.push({ place: payload.dropoffPlace, zoneId: route.destination_zone_id, title: "Drop-off" });
  }
  if (placeSelections.length > 0) {
    const zoneIds = [...new Set(placeSelections.map((selection) => selection.zoneId))];
    const { data: zones, error: zonesError } = await supabase
      .from("zones")
      .select("id, center_lat, center_lng")
      .eq("society_id", profile.society_id)
      .in("id", zoneIds);
    if (zonesError) {
      return NextResponse.json({ error: "Service areas could not be verified.", details: zonesError.message }, { status: 503 });
    }

    const zonesById = new Map((zones ?? []).map((zone) => [zone.id, zone]));
    for (const selection of placeSelections) {
      const zone = zonesById.get(selection.zoneId);
      if (
        !zone
        || zone.center_lat == null
        || zone.center_lng == null
        || !isPlaceWithinServiceArea(selection.place, {
          latitude: zone.center_lat,
          longitude: zone.center_lng,
        })
      ) {
        return NextResponse.json(
          { error: `${selection.title} must be within 2.5 km of its selected service area.` },
          { status: 400 },
        );
      }
    }
  }

  const sameAreaTrip = route.origin_zone_id === route.destination_zone_id;
  let roadDistanceMeters: number | null = null;
  if (sameAreaTrip) {
    if (!payload.paymentMethod || !payload.pickupPlace || !payload.dropoffPlace) {
      return NextResponse.json(
        { error: "Choose exact pickup and destination points to book within the same service area." },
        { status: 400 },
      );
    }
    if (distanceBetweenMeters(
      payload.pickupPlace.latitude,
      payload.pickupPlace.longitude,
      payload.dropoffPlace.latitude,
      payload.dropoffPlace.longitude,
    ) < 50) {
      return NextResponse.json({ error: "Choose two different pickup and destination points." }, { status: 400 });
    }
    try {
      const routes = await fetchRoadRoutes(
        payload.pickupPlace,
        payload.dropoffPlace,
        AbortSignal.timeout(8_000),
      );
      const selectedRoadRoute = routes[payload.roadRouteIndex ?? 0];
      if (!selectedRoadRoute) {
        return NextResponse.json({ error: "That route option is no longer available. Review the route choices and try again." }, { status: 409 });
      }
      roadDistanceMeters = selectedRoadRoute.distanceMeters;
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "The road distance could not be calculated." },
        { status: 503 },
      );
    }
  }

  if (payload.paymentMethod) {
    let admin;
    try {
      admin = createSupabaseAdminClient();
    } catch {
      return NextResponse.json({ error: "Ride booking is not configured on the server." }, { status: 503 });
    }
    const { data: result, error: paymentError } = await admin.rpc("request_demo_ride_with_places_service", {
      p_passenger_id: authData.user.id,
      p_pickup_zone_id: payload.pickupZoneId,
      p_dropoff_zone_id: payload.dropoffZoneId,
      p_payment_method: payload.paymentMethod,
      p_pickup_latitude: payload.pickupPlace?.latitude ?? null,
      p_pickup_longitude: payload.pickupPlace?.longitude ?? null,
      p_pickup_place_label: payload.pickupPlace?.label.trim() ?? null,
      p_dropoff_latitude: payload.dropoffPlace?.latitude ?? null,
      p_dropoff_longitude: payload.dropoffPlace?.longitude ?? null,
      p_dropoff_place_label: payload.dropoffPlace?.label.trim() ?? null,
      p_road_distance_meters: roadDistanceMeters,
    });
    if (paymentError) {
      if (paymentError.code === "42883" || paymentError.code === "PGRST202") {
        return NextResponse.json({ error: "Ride place booking is not installed. Apply the latest Supabase migration." }, { status: 503 });
      }
      return NextResponse.json({ error: paymentError.message }, { status: 409 });
    }
    return NextResponse.json(result, { status: 201 });
  }

  const { data: ride, error: insertError } = await supabase
    .from("rides")
    .insert({
      society_id: profile.society_id,
      passenger_id: authData.user.id,
      route_id: route.id,
      pickup_zone_id: route.origin_zone_id,
      dropoff_zone_id: route.destination_zone_id,
      pickup_latitude: payload.pickupPlace?.latitude ?? null,
      pickup_longitude: payload.pickupPlace?.longitude ?? null,
      pickup_place_label: payload.pickupPlace?.label.trim() ?? null,
      dropoff_latitude: payload.dropoffPlace?.latitude ?? null,
      dropoff_longitude: payload.dropoffPlace?.longitude ?? null,
      dropoff_place_label: payload.dropoffPlace?.label.trim() ?? null,
      fixed_fare_bdt: route.fixed_fare_bdt,
      status: "REQUESTED",
    })
    .select("id, status, fixed_fare_bdt, receipt_code, created_at, pickup_latitude, pickup_longitude, pickup_place_label, dropoff_latitude, dropoff_longitude, dropoff_place_label")
    .single();

  if (insertError) {
    return NextResponse.json({ error: "Ride could not be created.", details: insertError.message }, { status: 400 });
  }

  return NextResponse.json({ ride }, { status: 201 });
}
