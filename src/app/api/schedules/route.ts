import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type ScheduleRequest = {
  scheduleId?: string;
  active?: boolean;
  pickupZoneId?: string;
  dropoffZoneId?: string;
  daysOfWeek?: number[];
  departureTime?: string;
};

async function getActor(request: Request) {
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
  if (profileError || !profile?.is_active) {
    return { response: NextResponse.json({ error: "An active EVkap profile is required." }, { status: 403 }) };
  }
  return { supabase, profile };
}

export async function GET(request: Request) {
  const actor = await getActor(request);
  if ("response" in actor) return actor.response;

  let query = actor.supabase
    .from("recurring_schedules")
    .select("id, passenger_id, pickup_zone_id, dropoff_zone_id, days_of_week, departure_time, is_active, created_at")
    .eq("society_id", actor.profile.society_id)
    .eq("is_active", true)
    .order("created_at", { ascending: false });
  if (actor.profile.role === "PASSENGER") query = query.eq("passenger_id", actor.profile.id);
  const { data: schedules, error } = await query;
  if (error) return NextResponse.json({ error: "Commute schedules could not be loaded." }, { status: 503 });
  return NextResponse.json({ schedules });
}

export async function POST(request: Request) {
  const actor = await getActor(request);
  if ("response" in actor) return actor.response;

  let payload: ScheduleRequest;
  try {
    payload = await request.json() as ScheduleRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (payload.scheduleId && payload.active === false) {
    const { data: schedule, error } = await actor.supabase
      .from("recurring_schedules")
      .update({ is_active: false })
      .eq("id", payload.scheduleId)
      .eq("society_id", actor.profile.society_id)
      .eq("passenger_id", actor.profile.id)
      .select("id")
      .maybeSingle();
    if (error || !schedule) return NextResponse.json({ error: "The commute schedule could not be paused." }, { status: 409 });
    return NextResponse.json({ schedule });
  }
  if (
    actor.profile.role !== "PASSENGER"
    || !payload.pickupZoneId
    || !payload.dropoffZoneId
    || payload.pickupZoneId === payload.dropoffZoneId
    || !Array.isArray(payload.daysOfWeek)
    || payload.daysOfWeek.length === 0
    || payload.daysOfWeek.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
    || !payload.departureTime
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.departureTime)
  ) {
    return NextResponse.json({ error: "Choose valid service areas, commute days and departure time." }, { status: 400 });
  }

  const { data: schedule, error } = await actor.supabase
    .from("recurring_schedules")
    .insert({
      society_id: actor.profile.society_id,
      passenger_id: actor.profile.id,
      pickup_zone_id: payload.pickupZoneId,
      dropoff_zone_id: payload.dropoffZoneId,
      days_of_week: [...new Set(payload.daysOfWeek)],
      departure_time: payload.departureTime,
      is_active: true,
    })
    .select("id, passenger_id, pickup_zone_id, dropoff_zone_id, days_of_week, departure_time, is_active, created_at")
    .single();
  if (error || !schedule) return NextResponse.json({ error: "The commute schedule could not be saved." }, { status: 409 });
  return NextResponse.json({ schedule }, { status: 201 });
}
