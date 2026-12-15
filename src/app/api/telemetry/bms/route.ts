import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type TelemetryRequest = {
  vehicleId?: string;
  batterySerialNo?: string;
  stateOfCharge?: number;
  chargingState?: "CHARGING" | "DISCHARGING" | "IDLE" | "UNKNOWN";
  chemistry?: string;
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let payload: TelemetryRequest;
  try {
    payload = (await request.json()) as TelemetryRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    !payload.vehicleId
    || !payload.batterySerialNo?.trim()
    || !Number.isFinite(payload.stateOfCharge)
    || payload.stateOfCharge! < 0
    || payload.stateOfCharge! > 100
    || !payload.chargingState
    || !["CHARGING", "DISCHARGING", "IDLE", "UNKNOWN"].includes(payload.chargingState)
  ) {
    return NextResponse.json({ error: "Vehicle, battery serial, valid state of charge and charging state are required." }, { status: 400 });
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
    .select("society_id, role")
    .eq("id", authData.user.id)
    .single();
  if (profileError || !profile || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(profile.role)) {
    return NextResponse.json({ error: "A community administrator profile is required for battery telemetry." }, { status: 403 });
  }
  const { data: vehicle, error: vehicleError } = await supabase
    .from("vehicles")
    .select("id")
    .eq("id", payload.vehicleId)
    .eq("society_id", profile.society_id)
    .single();
  if (vehicleError || !vehicle) {
    return NextResponse.json({ error: "The vehicle is not registered in this community." }, { status: 404 });
  }

  const { data: battery, error } = await supabase
    .from("batteries")
    .upsert({
      society_id: profile.society_id,
      bound_vehicle_id: vehicle.id,
      battery_serial_no: payload.batterySerialNo.trim(),
      last_soc_percent: payload.stateOfCharge,
      charging_state: payload.chargingState,
      chemistry: payload.chemistry?.trim() || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "society_id,battery_serial_no" })
    .select("id, battery_serial_no, last_soc_percent, charging_state, updated_at")
    .single();

  if (error) {
    return NextResponse.json({ error: "Battery telemetry could not be saved." }, { status: 400 });
  }

  return NextResponse.json({ battery }, { status: 200 });
}
