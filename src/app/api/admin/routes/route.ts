import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type RouteFareRequest = {
  routeId?: string;
  fixedFareBdt?: number;
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let payload: RouteFareRequest;
  try {
    payload = await request.json() as RouteFareRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    !payload.routeId
    || !Number.isFinite(payload.fixedFareBdt)
    || payload.fixedFareBdt! < 0
    || payload.fixedFareBdt! > 100_000
    || Math.round(payload.fixedFareBdt! * 100) !== payload.fixedFareBdt! * 100
  ) {
    return NextResponse.json({ error: "A route and valid fare amount are required." }, { status: 400 });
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
    .select("society_id, role, is_active")
    .eq("id", authData.user.id)
    .single();
  if (profileError || !profile?.is_active || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(profile.role)) {
    return NextResponse.json({ error: "An active administrator profile is required." }, { status: 403 });
  }

  const { data: route, error } = await supabase
    .from("routes")
    .update({ fixed_fare_bdt: payload.fixedFareBdt })
    .eq("id", payload.routeId)
    .eq("society_id", profile.society_id)
    .eq("is_active", true)
    .select("id, origin_zone_id, destination_zone_id, via_zone_ids, fixed_fare_bdt")
    .maybeSingle();
  if (error || !route) {
    return NextResponse.json({ error: "The route fare could not be updated." }, { status: error ? 409 : 404 });
  }
  return NextResponse.json({ route });
}
