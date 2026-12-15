import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";

type ProfileRequest = {
  userId?: string;
  role?: "DRIVER" | "COMMUNITY_ADMIN";
  societyId?: string;
  fullName?: string;
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let payload: ProfileRequest;
  try {
    payload = (await request.json()) as ProfileRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!payload.userId || !payload.fullName?.trim() || !["DRIVER", "COMMUNITY_ADMIN"].includes(payload.role ?? "")) {
    return NextResponse.json({ error: "A verified user ID, full name and supported role are required." }, { status: 400 });
  }

  let supabase;
  let admin;
  try {
    supabase = createSupabaseRequestClient(accessToken);
    admin = createSupabaseAdminClient();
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
  const { data: actor, error: actorError } = await supabase
    .from("profiles")
    .select("society_id, role")
    .eq("id", authData.user.id)
    .single();
  if (actorError || !actor || !["COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(actor.role)) {
    return NextResponse.json({ error: "A community administrator profile is required." }, { status: 403 });
  }
  if (actor.role === "COMMUNITY_ADMIN" && payload.role !== "DRIVER") {
    return NextResponse.json({ error: "Community administrators may only onboard drivers." }, { status: 403 });
  }
  if (payload.userId === authData.user.id) {
    return NextResponse.json({ error: "Administrators cannot change their own role." }, { status: 403 });
  }

  const { data: targetUser, error: targetUserError } = await admin.auth.admin.getUserById(payload.userId);
  if (targetUserError || !targetUser.user || (!targetUser.user.email_confirmed_at && !targetUser.user.phone_confirmed_at)) {
    return NextResponse.json({ error: "The target account must exist and have a verified contact method." }, { status: 404 });
  }
  const societyId = actor.role === "SUPER_ADMIN" ? payload.societyId : actor.society_id;
  if (!societyId) {
    return NextResponse.json({ error: "A target community is required." }, { status: 400 });
  }
  const { data: society, error: societyError } = await admin
    .from("societies")
    .select("id")
    .eq("id", societyId)
    .eq("is_active", true)
    .maybeSingle();
  if (societyError || !society) {
    return NextResponse.json({ error: "Target community is not active." }, { status: 404 });
  }

  const { data: existingProfile, error: lookupError } = await admin
    .from("profiles")
    .select("id, society_id, role")
    .eq("id", payload.userId)
    .maybeSingle();
  if (lookupError || (existingProfile && existingProfile.society_id !== societyId)) {
    return NextResponse.json({ error: "The target profile could not be assigned to this community." }, { status: 409 });
  }
  if (
    actor.role === "COMMUNITY_ADMIN"
    && existingProfile
    && !["PASSENGER", "DRIVER"].includes(existingProfile.role)
  ) {
    return NextResponse.json({ error: "Community administrators cannot change another administrator's role." }, { status: 403 });
  }

  const profileValues = {
    society_id: societyId,
    role: payload.role,
    full_name: payload.fullName.trim(),
    email: targetUser.user.email ?? null,
    phone: targetUser.user.phone ?? null,
    driver_qr_code: payload.role === "DRIVER" ? `EVK-${randomBytes(8).toString("hex").toUpperCase()}` : null,
  };
  const operation = existingProfile
    ? admin.from("profiles").update(profileValues).eq("id", payload.userId)
    : admin.from("profiles").insert({ id: payload.userId, ...profileValues });
  const { data: profile, error } = await operation
    .select("id, society_id, role, full_name, driver_qr_code")
    .single();
  if (error || !profile) {
    return NextResponse.json({ error: "The community profile could not be saved." }, { status: 400 });
  }

  return NextResponse.json({ profile }, { status: existingProfile ? 200 : 201 });
}
