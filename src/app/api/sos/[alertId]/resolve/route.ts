import { NextResponse } from "next/server";
import { createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type RouteContext = {
  params: Promise<{ alertId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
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

  const { alertId } = await context.params;
  const { data: alert, error } = await supabase.rpc("resolve_sos_alert", { p_alert_id: alertId });
  if (error) {
    return NextResponse.json({ error: "The SOS alert could not be resolved.", details: error.message }, { status: 409 });
  }
  return NextResponse.json({ alert });
}
