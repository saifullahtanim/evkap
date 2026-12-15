import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type BatteryRequest = {
  batterySerialNo?: string;
  vehicleId?: string;
  chemistry?: string;
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) return NextResponse.json({ error: "Authentication is required." }, { status: 401 });

  let payload: BatteryRequest;
  try {
    payload = await request.json() as BatteryRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const batterySerialNo = payload.batterySerialNo?.trim();
  const chemistry = payload.chemistry?.trim();
  if (!batterySerialNo || batterySerialNo.length > 100 || (chemistry && chemistry.length > 60)) {
    return NextResponse.json({ error: "Enter a valid battery serial number and chemistry." }, { status: 400 });
  }

  let userClient;
  let admin;
  try {
    userClient = createSupabaseRequestClient(accessToken);
    admin = createSupabaseAdminClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Battery service is not configured." },
      { status: 503 },
    );
  }
  const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
  if (authError || !authData.user) return NextResponse.json({ error: "Your session is invalid or expired." }, { status: 401 });
  const { data: profile, error: profileError } = await userClient
    .from("profiles")
    .select("society_id, role, is_active")
    .eq("id", authData.user.id)
    .single();
  if (profileError || !profile?.is_active || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(profile.role)) {
    return NextResponse.json({ error: "An active administrator profile is required." }, { status: 403 });
  }
  if (payload.vehicleId) {
    const { data: vehicle, error } = await admin.from("vehicles")
      .select("id")
      .eq("id", payload.vehicleId)
      .eq("society_id", profile.society_id)
      .maybeSingle();
    if (error || !vehicle) return NextResponse.json({ error: "The selected vehicle is not in this community." }, { status: 400 });
  }

  const { data: battery, error } = await admin.from("batteries")
    .insert({
      society_id: profile.society_id,
      bound_vehicle_id: payload.vehicleId ?? null,
      battery_serial_no: batterySerialNo,
      chemistry: chemistry || null,
      charging_state: "UNKNOWN",
    })
    .select("id, bound_vehicle_id, battery_serial_no, last_soc_percent, charging_state, updated_at")
    .single();
  if (error || !battery) {
    return NextResponse.json({ error: error?.code === "23505" ? "That battery serial is already registered." : "Battery could not be registered." }, { status: error?.code === "23505" ? 409 : 400 });
  }
  return NextResponse.json({ battery }, { status: 201 });
}
