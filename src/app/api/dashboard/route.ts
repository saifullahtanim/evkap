import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";
import { findNearestAvailableDriverId } from "@/lib/ride-dispatch";

export async function GET(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let userClient;
  let admin;
  try {
    userClient = createSupabaseRequestClient(accessToken);
    admin = createSupabaseAdminClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Dashboard service is not configured." },
      { status: 503 },
    );
  }

  const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json({ error: "Your session is invalid or expired." }, { status: 401 });
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, society_id, role, full_name")
    .eq("id", authData.user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (profileError || !profile) {
    return NextResponse.json({ error: "An active EVkap profile is required." }, { status: 403 });
  }

  const isAdministrator = profile.role === "COMMUNITY_ADMIN" || profile.role === "SUPER_ADMIN";
  let ridesQuery = admin
    .from("rides")
    .select("id, society_id, passenger_id, driver_id, vehicle_id, route_id, pickup_zone_id, dropoff_zone_id, pickup_latitude, pickup_longitude, pickup_place_label, dropoff_latitude, dropoff_longitude, dropoff_place_label, status, fixed_fare_bdt, via_zone_check_ins, receipt_code, created_at, completed_at")
    .eq("society_id", profile.society_id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (profile.role === "PASSENGER") ridesQuery = ridesQuery.eq("passenger_id", profile.id);
  if (profile.role === "DRIVER") {
    ridesQuery = ridesQuery.or(`status.in.(REQUESTED,ACCEPTED,IN_PROGRESS),driver_id.eq.${profile.id}`);
  }

  let alertsQuery = admin
    .from("sos_alerts")
    .select("id, triggered_by, zone_id, ride_id, status, created_at, latitude, longitude")
    .eq("society_id", profile.society_id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (!isAdministrator) alertsQuery = alertsQuery.eq("triggered_by", profile.id);

  const [
    zonesResult,
    ridesResult,
    paymentsResult,
    vehiclesResult,
    alertsResult,
    batteriesResult,
    routesResult,
    profilesResult,
  ] = await Promise.all([
    admin.from("zones")
      .select("id, society_id, name_en, name_bn, center_lat, center_lng, is_active, zone_type")
      .eq("society_id", profile.society_id)
      .eq("zone_type", "AREA")
      .order("name_en"),
    ridesQuery,
    admin.from("ride_payments")
      .select("ride_id, payment_method")
      .eq("society_id", profile.society_id)
      .limit(200),
    admin.from("vehicles")
      .select("id, assigned_driver_id, current_zone_id, registration_no, operational_status, last_lat, last_lng, last_seen_at")
      .eq("society_id", profile.society_id)
      .order("created_at", { ascending: false })
      .limit(200),
    alertsQuery,
    admin.from("batteries")
      .select("id, bound_vehicle_id, battery_serial_no, last_soc_percent, charging_state, updated_at")
      .eq("society_id", profile.society_id)
      .order("updated_at", { ascending: false })
      .limit(200),
    admin.from("routes")
      .select("id, origin_zone_id, destination_zone_id, via_zone_ids, fixed_fare_bdt, is_active")
      .eq("society_id", profile.society_id)
      .eq("is_active", true)
      .order("created_at"),
    admin.from("profiles")
      .select("id, full_name, role, is_active")
      .eq("society_id", profile.society_id)
      .limit(500),
  ]);

  const failedQuery = [
    zonesResult.error,
    ridesResult.error,
    paymentsResult.error,
    vehiclesResult.error,
    alertsResult.error,
    batteriesResult.error,
    routesResult.error,
    profilesResult.error,
  ].find(Boolean);
  if (failedQuery) {
    console.error("Could not load dashboard records.", failedQuery);
    return NextResponse.json({ error: "Dashboard data could not be loaded." }, { status: 503 });
  }

  let rides = ridesResult.data ?? [];
  if (profile.role === "DRIVER") {
    const zonesById = new Map((zonesResult.data ?? []).map((zone) => [zone.id, zone]));
    const activeDriverIds = new Set(
      (profilesResult.data ?? [])
        .filter((member) => member.role === "DRIVER" && member.is_active)
        .map((member) => member.id),
    );
    const busyDriverIds = new Set(
      rides.flatMap((ride) => (
        ride.driver_id && (ride.status === "ACCEPTED" || ride.status === "IN_PROGRESS")
          ? [ride.driver_id]
          : []
      )),
    );

    rides = rides.filter((ride) => {
      if (ride.driver_id === profile.id) return true;
      if (ride.status !== "REQUESTED" || ride.driver_id) return false;
      const pickupZone = zonesById.get(ride.pickup_zone_id);
      if (!pickupZone) return false;

      return findNearestAvailableDriverId(
        (vehiclesResult.data ?? []).filter((vehicle) => (
          vehicle.assigned_driver_id !== null && activeDriverIds.has(vehicle.assigned_driver_id)
        )),
        {
          latitude: ride.pickup_latitude ?? pickupZone.center_lat,
          longitude: ride.pickup_longitude ?? pickupZone.center_lng,
        },
        busyDriverIds,
      ) === profile.id;
    });
  }

  return NextResponse.json({
    profile,
    zones: zonesResult.data,
    rides,
    payments: paymentsResult.data,
    vehicles: vehiclesResult.data,
    alerts: alertsResult.data,
    batteries: batteriesResult.data,
    routes: routesResult.data,
    profiles: (profilesResult.data ?? []).map(({ id, full_name, role: memberRole }) => ({
      id,
      full_name,
      role: memberRole,
    })),
    drivers: isAdministrator
      ? (profilesResult.data ?? [])
        .filter((member) => member.role === "DRIVER" && member.is_active)
        .map(({ id, full_name }) => ({ id, full_name }))
      : [],
  });
}
