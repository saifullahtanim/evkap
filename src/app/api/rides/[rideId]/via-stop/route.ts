import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type ViaStopRequest = {
  zoneId?: string;
};

type RouteContext = {
  params: Promise<{ rideId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }
  let payload: ViaStopRequest;
  try {
    payload = (await request.json()) as ViaStopRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!payload.zoneId) {
    return NextResponse.json({ error: "An approved via-stop zone is required." }, { status: 400 });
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
  const { rideId } = await context.params;
  const { data: ride, error } = await supabase.rpc("check_ride_via_stop", {
    p_ride_id: rideId,
    p_zone_id: payload.zoneId,
  });
  if (error) {
    return NextResponse.json({ error: "The via stop could not be recorded.", details: error.message }, { status: 409 });
  }
  return NextResponse.json({ ride });
}
