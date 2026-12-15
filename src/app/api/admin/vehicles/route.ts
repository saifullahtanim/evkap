import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type VehicleRequest = {
  registrationNo?: string;
  chassisNo?: string;
  motorNo?: string;
  driverId?: string;
  currentZoneId?: string;
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }
  let payload: VehicleRequest;
  try {
    payload = (await request.json()) as VehicleRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const registrationNo = payload.registrationNo?.trim();
  const chassisNo = payload.chassisNo?.trim();
  const motorNo = payload.motorNo?.trim();
  if (
    !registrationNo || registrationNo.length > 40
    || !chassisNo || chassisNo.length > 80
    || !motorNo || motorNo.length > 80
  ) {
    return NextResponse.json({ error: "Valid registration, chassis and motor numbers are required." }, { status: 400 });
  }

  let supabase;
  let admin;
  try {
    supabase = createSupabaseRequestClient(accessToken);
    admin = createSupabaseAdminClient();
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
  const { data: actor, error: actorError } = await supabase
    .from("profiles")
    .select("society_id, role")
    .eq("id", authData.user.id)
    .single();
  if (actorError || !actor || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(actor.role)) {
    return NextResponse.json({ error: "A community administrator profile is required." }, { status: 403 });
  }
  if (payload.driverId) {
    const { data: driver, error } = await admin
      .from("profiles")
      .select("id")
      .eq("id", payload.driverId)
      .eq("society_id", actor.society_id)
      .eq("role", "DRIVER")
      .eq("is_active", true)
      .maybeSingle();
    if (error || !driver) {
      return NextResponse.json({ error: "The assigned driver must be active in this community." }, { status: 400 });
    }
  }
  if (payload.currentZoneId) {
    const { data: zone, error } = await supabase
      .from("zones")
      .select("id")
      .eq("id", payload.currentZoneId)
      .eq("society_id", actor.society_id)
      .eq("is_active", true)
      .maybeSingle();
    if (error || !zone) {
      return NextResponse.json({ error: "The vehicle zone must be active in this community." }, { status: 400 });
    }
  }

  const { data: vehicle, error } = await admin
    .from("vehicles")
    .insert({
      society_id: actor.society_id,
      assigned_driver_id: payload.driverId ?? null,
      current_zone_id: payload.currentZoneId ?? null,
      registration_no: registrationNo,
      chassis_no: chassisNo,
      motor_no: motorNo,
      operational_status: "OFFLINE",
    })
    .select("id, registration_no, chassis_no, motor_no, operational_status")
    .single();
  if (error || !vehicle) {
    return NextResponse.json({ error: "Vehicle could not be registered." }, { status: 400 });
  }

  return NextResponse.json({ vehicle }, { status: 201 });
}
