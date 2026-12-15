import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase";
import { DHAKA_SERVICE_AREA_NAME } from "@/lib/dhaka-zones";

export async function GET() {
  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Location service is not configured." },
      { status: 503 },
    );
  }

  const { data: society, error: societyError } = await admin
    .from("societies")
    .select("id")
    .eq("name", DHAKA_SERVICE_AREA_NAME)
    .eq("is_active", true)
    .maybeSingle();
  if (societyError) {
    return NextResponse.json({ error: "Service locations could not be loaded." }, { status: 503 });
  }
  if (!society) {
    return NextResponse.json({ error: "The Dhaka service area is not configured." }, { status: 503 });
  }

  const { data: zones, error: zonesError } = await admin
    .from("zones")
    .select("id, society_id, name_en, name_bn, center_lat, center_lng")
    .eq("society_id", society.id)
    .eq("zone_type", "AREA")
    .eq("is_active", true)
    .not("center_lat", "is", null)
    .not("center_lng", "is", null)
    .order("name_en");
  if (zonesError) {
    return NextResponse.json({ error: "Service locations could not be loaded." }, { status: 503 });
  }

  return NextResponse.json({
    locations: zones.map((zone) => ({
      id: zone.id,
      societyId: zone.society_id,
      nameEn: zone.name_en,
      nameBn: zone.name_bn,
      latitude: zone.center_lat,
      longitude: zone.center_lng,
    })),
  });
}
