import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type PresenceRequest = {
  vehicleId?: string;
  status?: "ONLINE" | "OFFLINE";
};

export async function GET(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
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
    .select("id, society_id, role, is_active")
    .eq("id", authData.user.id)
    .single();
  if (profileError || !profile?.is_active || profile.role !== "DRIVER") {
    return NextResponse.json({ error: "An active driver profile is required." }, { status: 403 });
  }

  const { data: vehicle, error: vehicleError } = await supabase
    .from("vehicles")
    .select("id, operational_status, current_zone_id, last_lat, last_lng, last_seen_at")
    .eq("assigned_driver_id", authData.user.id)
    .eq("society_id", profile.society_id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (vehicleError) {
    return NextResponse.json({ error: "Driver availability could not be loaded." }, { status: 503 });
  }

  if (
    vehicle?.operational_status === "ONLINE"
    && (!vehicle.last_seen_at || Date.now() - new Date(vehicle.last_seen_at).getTime() > 90_000)
  ) {
    const { data: offlineVehicle, error: offlineError } = await supabase
      .from("vehicles")
      .update({ operational_status: "OFFLINE" })
      .eq("id", vehicle.id)
      .eq("assigned_driver_id", authData.user.id)
      .select("id, operational_status, current_zone_id, last_lat, last_lng, last_seen_at")
      .single();
    if (offlineError) {
      return NextResponse.json({ error: "Stale driver availability could not be cleared." }, { status: 503 });
    }
    return NextResponse.json({ vehicle: offlineVehicle });
  }

  return NextResponse.json({ vehicle });
}

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }
  let payload: PresenceRequest;
  try {
    payload = (await request.json()) as PresenceRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!payload.vehicleId || (payload.status !== "ONLINE" && payload.status !== "OFFLINE")) {
    return NextResponse.json({ error: "Vehicle ID and online/offline status are required." }, { status: 400 });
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
    .select("role, is_active")
    .eq("id", authData.user.id)
    .single();
  if (profileError || !profile?.is_active || profile.role !== "DRIVER") {
    return NextResponse.json({ error: "An active driver profile is required." }, { status: 403 });
  }

  const { data: vehicle, error } = await supabase
    .from("vehicles")
    .update({ operational_status: payload.status, last_seen_at: new Date().toISOString() })
    .eq("id", payload.vehicleId)
    .eq("assigned_driver_id", authData.user.id)
    .select("id, operational_status, current_zone_id, last_seen_at")
    .single();
  if (error || !vehicle) {
    return NextResponse.json({ error: "Only your assigned vehicle can be updated." }, { status: 403 });
  }
  return NextResponse.json({ vehicle });
}
