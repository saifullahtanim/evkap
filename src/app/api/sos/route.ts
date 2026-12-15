import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type SosRequest = {
  rideId?: string;
  zoneId?: string;
  latitude?: number;
  longitude?: number;
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let payload: SosRequest;
  try {
    payload = (await request.json()) as SosRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const hasLatitude = payload.latitude !== undefined;
  const hasLongitude = payload.longitude !== undefined;
  if (
    !payload.zoneId
    || hasLatitude !== hasLongitude
    || (hasLatitude && (!Number.isFinite(payload.latitude) || Math.abs(payload.latitude!) > 90))
    || (hasLongitude && (!Number.isFinite(payload.longitude) || Math.abs(payload.longitude!) > 180))
  ) {
    return NextResponse.json({ error: "Provide a zone and, if supplied, a valid latitude/longitude pair." }, { status: 400 });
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

  const { data: alert, error } = await supabase
    .from("sos_alerts")
    .insert({
      triggered_by: authData.user.id,
      ride_id: payload.rideId ?? null,
      zone_id: payload.zoneId,
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      status: "OPEN",
    })
    .select("id, status, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: "SOS alert could not be submitted.", details: error.message }, { status: 400 });
  }

  return NextResponse.json({ alert }, { status: 201 });
}
