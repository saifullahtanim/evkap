import { NextResponse } from "next/server";
import { getDhakaRidePlace } from "@/lib/dhaka-places";
import {
  DHAKA_SERVICE_AREA_NAME,
  distanceBetweenMeters,
} from "@/lib/dhaka-zones";
import { MAX_RIDE_PLACE_DISTANCE_METERS } from "@/lib/ride-place";
import { createSupabaseAdminClient } from "@/lib/supabase";

type NominatimPlace = {
  display_name?: string;
  lat?: string;
  lon?: string;
  name?: string;
  importance?: number;
};

type ResolvedPlace = {
  catalogId: string;
  areaName: string;
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
};

const placeCache = new Map<string, ResolvedPlace>();
let nominatimQueue: Promise<void> = Promise.resolve();
let lastNominatimRequestAt = 0;

async function fetchNominatim(url: URL) {
  const request = nominatimQueue.then(async () => {
    const wait = Math.max(0, 1_000 - (Date.now() - lastNominatimRequestAt));
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastNominatimRequestAt = Date.now();
    return fetch(url, {
      headers: {
        "User-Agent": "EVkap/1.0 Dhaka community ride planner",
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
  });
  nominatimQueue = request.then(() => undefined, () => undefined);
  return request;
}

function isNominatimPlace(value: unknown): value is NominatimPlace {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const place = value as Record<string, unknown>;
  return typeof place.lat === "string" && typeof place.lon === "string";
}

function normalizePlaceText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hasMatchingPlaceContext(
  result: NominatimPlace,
  place: NonNullable<ReturnType<typeof getDhakaRidePlace>>,
  distanceMeters: number,
) {
  const resultText = normalizePlaceText(`${result.name ?? ""} ${result.display_name ?? ""}`);
  const resultTokens = resultText.split(" ");
  const areaTerms = place.areaName === "Bashundhara R/A"
    ? ["bashundhara"]
    : place.areaName === "Niketan"
      ? ["niketan"]
      : ["dhaka university", "university of dhaka"];
  const hasAreaContext = areaTerms.some((term) => resultText.includes(term));

  const resultName = normalizePlaceText(result.name ?? "");
  const placeLabel = normalizePlaceText(place.label);
  if (resultName === placeLabel && distanceMeters <= 1_500) return true;

  const genericTerms = new Set([
    ...areaTerms.flatMap((term) => term.split(" ")),
    "dhaka",
    "road",
    "rd",
    "block",
    "gate",
    "main",
    "street",
  ]);
  const queryTerms = normalizePlaceText(place.query)
    .split(" ")
    .filter((term) => (term.length > 2 || /^\d+$/.test(term)) && !genericTerms.has(term));
  const queryMatches = queryTerms.length > 0 && queryTerms.every((term) => resultTokens.includes(term));
  if (queryTerms.length > 0 && !queryMatches) return false;
  if (hasAreaContext) return queryTerms.length > 0 || resultName === placeLabel;
  return queryMatches && queryTerms.some((term) => !/^\d+$/.test(term));
}

export async function POST(request: Request) {
  let payload: { placeId?: string };
  try {
    payload = await request.json() as { placeId?: string };
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const place = typeof payload.placeId === "string" ? getDhakaRidePlace(payload.placeId) : null;
  if (!place) {
    return NextResponse.json({ error: "Choose a location from the approved Dhaka place list." }, { status: 400 });
  }

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "Place lookup is not configured." }, { status: 503 });
  }

  const { data: society, error: societyError } = await admin
    .from("societies")
    .select("id")
    .eq("name", DHAKA_SERVICE_AREA_NAME)
    .eq("is_active", true)
    .maybeSingle();
  if (societyError || !society) {
    return NextResponse.json({ error: "Dhaka service areas could not be loaded." }, { status: 503 });
  }

  const { data: area, error: areaError } = await admin
    .from("zones")
    .select("center_lat, center_lng")
    .eq("society_id", society.id)
    .eq("name_en", place.areaName)
    .eq("zone_type", "AREA")
    .eq("is_active", true)
    .not("center_lat", "is", null)
    .not("center_lng", "is", null)
    .maybeSingle();
  if (areaError || !area || area.center_lat == null || area.center_lng == null) {
    return NextResponse.json({ error: "The selected Dhaka service area is unavailable." }, { status: 503 });
  }

  const cached = placeCache.get(place.id);
  if (cached) return NextResponse.json({ place: cached });

  const viewbox = [
    area.center_lng - 0.04,
    area.center_lat + 0.03,
    area.center_lng + 0.04,
    area.center_lat - 0.03,
  ].join(",");
  const geocodeUrl = new URL("https://nominatim.openstreetmap.org/search");
  geocodeUrl.searchParams.set("format", "jsonv2");
  geocodeUrl.searchParams.set("limit", "8");
  geocodeUrl.searchParams.set("q", place.query);
  geocodeUrl.searchParams.set("viewbox", viewbox);
  geocodeUrl.searchParams.set("bounded", "1");

  let results: unknown;
  try {
    const response = await fetchNominatim(geocodeUrl);
    if (!response.ok) {
      return NextResponse.json({ error: "OpenStreetMap could not look up this place. Try again or choose it on the map." }, { status: 502 });
    }
    results = await response.json();
  } catch {
    return NextResponse.json({ error: "Place lookup timed out. Try again or choose the point on the map." }, { status: 502 });
  }

  if (!Array.isArray(results)) {
    return NextResponse.json({ error: "OpenStreetMap returned an invalid place result." }, { status: 502 });
  }

  const candidates = results
    .filter(isNominatimPlace)
    .map((result) => ({
      source: result,
      latitude: Number(result.lat),
      longitude: Number(result.lon),
      importance: Number(result.importance ?? 0),
    }))
    .map((result) => ({
      ...result,
      distanceMeters: Number.isFinite(result.latitude) && Number.isFinite(result.longitude)
        ? distanceBetweenMeters(
          result.latitude,
          result.longitude,
          area.center_lat!,
          area.center_lng!,
        )
        : Number.POSITIVE_INFINITY,
    }))
    .filter((result) => (
      Number.isFinite(result.latitude)
      && Number.isFinite(result.longitude)
      && hasMatchingPlaceContext(result.source, place, result.distanceMeters)
      && result.distanceMeters
        <= MAX_RIDE_PLACE_DISTANCE_METERS
    ))
    .sort((left, right) => right.importance - left.importance);

  const candidate = candidates[0];
  if (!candidate) {
    return NextResponse.json(
      { error: `Could not locate ${place.label} inside ${place.areaName}. Choose it directly on the map instead.` },
      { status: 404 },
    );
  }

  const resolvedPlace: ResolvedPlace = {
    catalogId: place.id,
    areaName: place.areaName,
    name: place.label,
    displayName: `${place.label}, ${place.areaName}`,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
  };
  placeCache.set(place.id, resolvedPlace);
  return NextResponse.json({ place: resolvedPlace });
}
