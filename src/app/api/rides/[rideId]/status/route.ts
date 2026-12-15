import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type StatusRequest = {
  status?: "ACCEPTED" | "IN_PROGRESS" | "COMPLETED";
  vehicleId?: string;
};

type RouteContext = {
  params: Promise<{ rideId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let payload: StatusRequest;
  try {
    payload = (await request.json()) as StatusRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!payload.status || !["ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(payload.status)) {
    return NextResponse.json({ error: "A supported ride status is required." }, { status: 400 });
  }
  if (payload.status === "ACCEPTED" && !payload.vehicleId) {
    return NextResponse.json({ error: "A vehicle must be assigned when accepting a ride." }, { status: 400 });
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
  const result = payload.status === "ACCEPTED"
    ? await supabase.rpc("accept_ride", { p_ride_id: rideId, p_vehicle_id: payload.vehicleId })
    : await supabase.rpc("transition_ride", { p_ride_id: rideId, p_next_status: payload.status });

  if (result.error) {
    const message = result.error.message;
    const error = message.includes("nearest available driver")
      ? "A closer available driver has priority for this request."
      : message.includes("No online driver")
        ? "No driver has a fresh GPS location yet. Stay online and try again."
        : message.includes("recently active online vehicle")
          ? "Your assigned vehicle must be online with a fresh GPS location."
          : message.includes("no longer available")
            ? "This ride request is no longer available."
            : "The ride could not be updated.";
    return NextResponse.json(
      { error },
      { status: 409 },
    );
  }

  return NextResponse.json({ ride: result.data });
}
