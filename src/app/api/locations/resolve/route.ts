import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase";
import {
  DHAKA_SERVICE_AREA_NAME,
  distanceBetweenMeters,
  nearestServiceLocation,
  type ServiceLocation,
} from "@/lib/dhaka-zones";

type ResolveRequest = { latitude?: number; longitude?: number; language?: "en" | "bn" };
type GoogleAddressComponent = { longText: string; types: string[] };
type GoogleGeocodeResult = {
  formattedAddress: string;
  addressComponents: GoogleAddressComponent[];
};
type GoogleGeocodeResponse = {
  results: GoogleGeocodeResult[];
};
type GoogleGeocodeError = {
  error?: {
    status?: string;
  };
};

function normalized(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function locationMatchesAddress(location: ServiceLocation, address: string) {
  const search = normalized(address);
  const name = normalized(location.nameEn);
  if (name && search.includes(name)) return true;
  if (location.nameEn === "Bashundhara R/A") {
    return search.includes("bashundhara residential area") || search.includes("bashundhara");
  }
  if (location.nameEn === "Dhaka University") {
    return search.includes("university of dhaka") || search.includes("dhaka university");
  }
  return false;
}

export async function POST(request: Request) {
  let payload: ResolveRequest;
  try {
    payload = await request.json() as ResolveRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    !Number.isFinite(payload.latitude)
    || !Number.isFinite(payload.longitude)
    || Math.abs(payload.latitude!) > 90
    || Math.abs(payload.longitude!) > 180
    || (payload.language !== undefined && payload.language !== "en" && payload.language !== "bn")
  ) {
    return NextResponse.json({ error: "Valid GPS coordinates are required." }, { status: 400 });
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Google Maps location lookup is not configured." }, { status: 503 });
  }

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
  if (societyError || !society) {
    return NextResponse.json({ error: "Dhaka service locations could not be loaded." }, { status: 503 });
  }

  const { data: rows, error: zonesError } = await admin
    .from("zones")
    .select("id, society_id, name_en, name_bn, center_lat, center_lng")
    .eq("society_id", society.id)
    .eq("zone_type", "AREA")
    .eq("is_active", true)
    .not("center_lat", "is", null)
    .not("center_lng", "is", null);
  if (zonesError || !rows?.length) {
    return NextResponse.json({ error: "No active service locations are configured." }, { status: 503 });
  }
  const locations: ServiceLocation[] = rows.map((zone) => ({
    id: zone.id,
    societyId: zone.society_id,
    nameEn: zone.name_en,
    nameBn: zone.name_bn,
    latitude: zone.center_lat,
    longitude: zone.center_lng,
  }));

  const googleUrl = new URL(
    `https://geocode.googleapis.com/v4/geocode/location/${payload.latitude},${payload.longitude}`,
  );
  googleUrl.searchParams.set("languageCode", payload.language ?? "en");

  let geocode: GoogleGeocodeResponse;
  try {
    const response = await fetch(googleUrl, {
      headers: { "X-Goog-Api-Key": apiKey },
      signal: AbortSignal.timeout(7000),
      cache: "no-store",
    });
    const result = await response.json() as GoogleGeocodeResponse & GoogleGeocodeError;
    if (!response.ok) {
      if (response.status === 429 || result.error?.status === "RESOURCE_EXHAUSTED") {
        return NextResponse.json({ error: "Google Maps daily demo-key limit reached. Try again tomorrow." }, { status: 429 });
      }
      if (response.status === 403 || result.error?.status === "PERMISSION_DENIED") {
        return NextResponse.json({ error: "Google Maps API key is invalid or does not have Geocoding API access." }, { status: 503 });
      }
      return NextResponse.json({ error: "Google Maps could not resolve this location." }, { status: 502 });
    }
    geocode = result;
  } catch {
    return NextResponse.json({ error: "Google Maps location lookup failed. Please try again." }, { status: 502 });
  }
  if (!geocode.results[0]) {
    return NextResponse.json({ error: "Google Maps could not identify this location." }, { status: 422 });
  }

  const result = geocode.results[0];
  const addressText = [
    result.formattedAddress,
    ...result.addressComponents.map((component) => component.longText),
  ].join(", ");
  const exactMatch = locations.find((location) => locationMatchesAddress(location, addressText));
  const nearest = nearestServiceLocation(payload.latitude!, payload.longitude!, locations, 1_000);
  const serviceLocation = exactMatch ?? nearest;
  if (!serviceLocation || distanceBetweenMeters(
    payload.latitude!,
    payload.longitude!,
    serviceLocation.latitude,
    serviceLocation.longitude,
  ) > 2_500) {
    return NextResponse.json({ error: "Your location is outside the configured service areas." }, { status: 422 });
  }

  return NextResponse.json({
    area: serviceLocation.nameEn,
    formattedAddress: result.formattedAddress,
    serviceLocation,
  });
}
