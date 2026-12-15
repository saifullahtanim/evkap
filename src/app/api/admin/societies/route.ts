import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseRequestClient, getBearerToken, hashInvitationCode } from "@/lib/supabase";

type SocietyRequest = {
  name?: string;
  tenantType?: "RESIDENTIAL" | "CAMPUS";
};

export async function POST(request: Request) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
  }

  let payload: SocietyRequest;
  try {
    payload = (await request.json()) as SocietyRequest;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const name = payload.name?.trim();
  if (!name || name.length > 120 || !["RESIDENTIAL", "CAMPUS"].includes(payload.tenantType ?? "")) {
    return NextResponse.json({ error: "A community name and supported tenant type are required." }, { status: 400 });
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
    .select("role")
    .eq("id", authData.user.id)
    .single();
  if (actorError || actor?.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Only a super administrator can provision communities." }, { status: 403 });
  }

  const inviteCode = randomBytes(24).toString("base64url");
  const { data: society, error } = await admin
    .from("societies")
    .insert({
      name,
      tenant_type: payload.tenantType,
      invite_code_hash: hashInvitationCode(inviteCode),
    })
    .select("id, name, tenant_type, created_at")
    .single();
  if (error || !society) {
    return NextResponse.json({ error: "Community workspace could not be created." }, { status: 400 });
  }

  return NextResponse.json({ society, inviteCode }, { status: 201 });
}
