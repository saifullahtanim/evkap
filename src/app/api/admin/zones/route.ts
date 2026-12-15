import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type ZoneRequest = {
  nameEn?: string;
  nameBn?: string;
  latitude?: number;
  longitude?: number;
};

async function getAdministrator(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) return { response: NextResponse.json({ error: "Authentication is required." }, { status: 401 }) };

  let supabase;
  try {
    supabase = createSupabaseRequestClient(accessToken);
  } catch (error) {
    return {
      response: NextResponse.json(
        { error: error instanceof Error ? error.message : "Supabase is not configured." },
        { status: 503 },
      ),
    };
  }
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return { response: NextResponse.json({ error: "Your session is invalid or expired." }, { status: 401 }) };
  }
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, society_id, role, is_active")
    .eq("id", authData.user.id)
    .single();
  if (profileError || !profile?.is_active || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(profile.role)) {
    return { response: NextResponse.json({ error: "An active administrator profile is required." }, { status: 403 }) };
  }
  return { supabase, profile };
}

export async function GET(request: Request) {
  const actor = await getAdministrator(request);
  if ("response" in actor) return actor.response;

  const { data: zones, error } = await actor.supabase
    .from("zones")
    .select("id, society_id, name_en, name_bn, center_lat, center_lng, is_active")
    .eq("society_id", actor.profile.society_id)
    .eq("zone_type", "AREA")
    .order("name_en");
  if (error) {
    return NextResponse.json({ error: "Locations could not be loaded." }, { status: 503 });
  }

  return NextResponse.json({
    locations: zones.map((zone) => ({
      id: zone.id,
      societyId: zone.society_id,
      nameEn: zone.name_en,
      nameBn: zone.name_bn,
      latitude: zone.center_lat,
      longitude: zone.center_lng,
      active: zone.is_active,
    })),
  });
}

export async function POST(request: Request) {
  const actor = await getAdministrator(request);
  if ("response" in actor) return actor.response;

  let payload: ZoneRequest;
  try {
    payload = await request.json() as ZoneRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const nameEn = payload.nameEn?.trim();
  const nameBn = payload.nameBn?.trim() || null;
  if (
    !nameEn
    || nameEn.length > 100
    || (nameBn && nameBn.length > 100)
    || !Number.isFinite(payload.latitude)
    || !Number.isFinite(payload.longitude)
    || Math.abs(payload.latitude!) > 90
    || Math.abs(payload.longitude!) > 180
  ) {
    return NextResponse.json({ error: "A location name and valid latitude/longitude are required." }, { status: 400 });
  }

  const { data: zone, error } = await actor.supabase
    .from("zones")
    .insert({
      society_id: actor.profile.society_id,
      name_en: nameEn,
      name_bn: nameBn,
      zone_type: "AREA",
      center_lat: payload.latitude,
      center_lng: payload.longitude,
      is_active: true,
    })
    .select("id, society_id, name_en, name_bn, center_lat, center_lng, is_active")
    .single();
  if (error || !zone) {
    return NextResponse.json({
      error: error?.code === "23505" ? "A location with this name already exists." : "Location could not be added.",
    }, { status: error?.code === "23505" ? 409 : 400 });
  }

  return NextResponse.json({
    location: {
      id: zone.id,
      societyId: zone.society_id,
      nameEn: zone.name_en,
      nameBn: zone.name_bn,
      latitude: zone.center_lat,
      longitude: zone.center_lng,
      active: zone.is_active,
    },
  }, { status: 201 });
}
