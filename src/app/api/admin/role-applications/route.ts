import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type ReviewRequest = {
  applicationId?: string;
  decision?: "APPROVED" | "REJECTED";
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
  if (profileError || !profile?.is_active || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(profile.role)) {
    return { response: NextResponse.json({ error: "An active administrator profile is required." }, { status: 403 }) };
  }
  return { supabase, profile };
}

export async function GET(request: Request) {
  const actor = await getActor(request);
  if ("response" in actor) return actor.response;

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Supabase is not configured." },
      { status: 503 },
    );
  }

  let query = admin
    .from("role_applications")
    .select("id, user_id, society_id, requested_role, submitted_at")
    .eq("status", "PENDING")
    .order("submitted_at", { ascending: false });
  if (actor.profile.role === "COMMUNITY_ADMIN") {
    query = query.eq("society_id", actor.profile.society_id).eq("requested_role", "DRIVER");
  }
  const { data: applications, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Role applications could not be loaded." }, { status: 503 });
  }
  if (!applications.length) return NextResponse.json({ applications: [] });

  const { data: profiles, error: profilesError } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .in("id", applications.map((application) => application.user_id));
  if (profilesError) {
    return NextResponse.json({ error: "Applicant details could not be loaded." }, { status: 503 });
  }
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));

  return NextResponse.json({
    applications: applications.map((application) => ({
      ...application,
      applicant: profilesById.get(application.user_id) ?? null,
    })),
  });
}

export async function POST(request: Request) {
  const actor = await getActor(request);
  if ("response" in actor) return actor.response;

  let payload: ReviewRequest;
  try {
    payload = await request.json() as ReviewRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    !payload.applicationId
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.applicationId)
    || (payload.decision !== "APPROVED" && payload.decision !== "REJECTED")
  ) {
    return NextResponse.json({ error: "A valid application and review decision are required." }, { status: 400 });
  }

  const { data, error } = await actor.supabase.rpc("decide_role_application", {
    p_application_id: payload.applicationId,
    p_decision: payload.decision,
  });
  if (error) {
    return NextResponse.json({ error: "The role application could not be reviewed." }, { status: 409 });
  }
  return NextResponse.json({ application: data });
}
