import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken } from "@/lib/supabase";
import { DHAKA_SERVICE_AREA_NAME } from "@/lib/dhaka-zones";

type RegistrationRequest = {
  email?: string;
  fullName?: string;
  requestedRole?: "PASSENGER" | "DRIVER" | "COMMUNITY_ADMIN" | "SUPER_ADMIN";
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  let payload: RegistrationRequest;
  try {
    payload = await request.json() as RegistrationRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const email = payload.email?.trim().toLowerCase();
  const fullName = payload.fullName?.trim();
  const requestedRole = payload.requestedRole ?? "PASSENGER";
  if (
    !email
    || !emailPattern.test(email)
    || !fullName
    || fullName.length < 2
    || fullName.length > 120
    || !["PASSENGER", "DRIVER", "COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(requestedRole)
  ) {
    return NextResponse.json({ error: "Enter a valid name, email and account type." }, { status: 400 });
  }

  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required to finish registration." }, { status: 401 });
  }

  let userClient;
  try {
    userClient = createSupabaseRequestClient(accessToken);
  } catch {
    return NextResponse.json({ error: "Community registration is not configured yet." }, { status: 503 });
  }
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  const user = userData.user;
  if (userError || !user || user.email?.toLowerCase() !== email) {
    return NextResponse.json({ error: "The signed-in account does not match this registration." }, { status: 403 });
  }

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return NextResponse.json({ error: "Community registration is not configured yet." }, { status: 503 });
  }

  const { data: society, error: societyError } = await admin
    .from("societies")
    .select("id")
    .eq("name", DHAKA_SERVICE_AREA_NAME)
    .eq("is_active", true)
    .maybeSingle();
  if (societyError) {
    return NextResponse.json({ error: "Dhaka registration is temporarily unavailable." }, { status: 503 });
  }
  if (!society) {
    return NextResponse.json({ error: "The Dhaka service area is not configured for registration yet." }, { status: 503 });
  }

  const { data: existingProfile, error: profileLookupError } = await admin
    .from("profiles")
    .select("id, society_id, role, is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileLookupError) {
    return NextResponse.json({ error: "Your community profile could not be checked." }, { status: 503 });
  }
  if (existingProfile && existingProfile.society_id !== society.id) {
    return NextResponse.json({ error: "This account belongs to a different community." }, { status: 403 });
  }

  if (requestedRole === "PASSENGER") {
    if (existingProfile && existingProfile.is_active && existingProfile.role !== "PASSENGER") {
      return NextResponse.json({ error: "This account already has an assigned staff role." }, { status: 409 });
    }
    if (!existingProfile) {
      const { error: insertError } = await admin.from("profiles").insert({
        id: user.id,
        society_id: society.id,
        role: "PASSENGER",
        full_name: fullName,
        phone: user.phone ?? null,
        email,
        preferred_lang: "EN",
        is_active: true,
      });
      if (insertError) {
        console.error("Could not create a passenger profile during registration.", insertError);
        return NextResponse.json({ error: "Your community profile could not be created." }, { status: 503 });
      }
    } else if (!existingProfile.is_active) {
      const { error: activateError } = await admin.from("profiles")
        .update({ role: "PASSENGER", full_name: fullName, email, is_active: true })
        .eq("id", user.id);
      if (activateError) {
        console.error("Could not activate a passenger profile during registration.", activateError);
        return NextResponse.json({ error: "Your passenger profile could not be activated." }, { status: 503 });
      }
    }
    return NextResponse.json({ message: "Your community profile is ready." });
  }

  if (existingProfile?.is_active && existingProfile.role !== "PASSENGER") {
    return NextResponse.json({ error: "This account already has an assigned staff role." }, { status: 409 });
  }

  const { data: pendingApplication, error: pendingLookupError } = await admin
    .from("role_applications")
    .select("id, requested_role")
    .eq("user_id", user.id)
    .eq("status", "PENDING")
    .maybeSingle();
  if (pendingLookupError) {
    console.error("Could not check the pending registration role application.", pendingLookupError);
    return NextResponse.json({ error: "Your pending application could not be checked." }, { status: 503 });
  }
  if (pendingApplication && pendingApplication.requested_role !== requestedRole) {
    return NextResponse.json({ error: "You already have a pending application for another role." }, { status: 409 });
  }

  if (!existingProfile) {
    const { error: insertError } = await admin.from("profiles").insert({
      id: user.id,
      society_id: society.id,
      role: "PASSENGER",
      full_name: fullName,
      phone: user.phone ?? null,
      email,
      preferred_lang: "EN",
      is_active: false,
    });
    if (insertError) {
      console.error("Could not create a pending registration profile.", insertError);
      return NextResponse.json({ error: "Your application profile could not be created." }, { status: 503 });
    }
  }

  if (!pendingApplication) {
    const { error: applicationError } = await admin.from("role_applications").insert({
      user_id: user.id,
      society_id: society.id,
      requested_role: requestedRole,
    });
    if (applicationError) {
      console.error("Could not create a pending registration role application.", applicationError);
      return NextResponse.json({ error: "Your role application could not be submitted." }, { status: 503 });
    }
  }

  return NextResponse.json({ message: "Your role request is waiting for administrator approval.", approvalRequired: true });
}
