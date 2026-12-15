import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase";
import { getSupabasePublicConfig } from "@/lib/supabase-config";
import { DHAKA_SERVICE_AREA_NAME } from "@/lib/dhaka-zones";

export async function GET() {
  const publicConfig = getSupabasePublicConfig();
  const serviceRoleConfigured = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  let communitySeeded = false;

  if (publicConfig && serviceRoleConfigured) {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("societies")
      .select("id")
      .eq("name", DHAKA_SERVICE_AREA_NAME)
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        {
          status: "degraded",
          application: "EVkap",
          mode: "setup-required",
          supabaseConfigured: true,
          serviceRoleConfigured,
          communitySeeded: false,
          registrationConfigured: false,
          timestamp: new Date().toISOString(),
        },
      );
    }
    communitySeeded = Boolean(data);
  }

  const registrationConfigured = Boolean(publicConfig && serviceRoleConfigured && communitySeeded);

  return NextResponse.json({
    status: "ok",
    application: "EVkap",
    mode: registrationConfigured ? "supabase-ready" : "setup-required",
    supabaseConfigured: publicConfig !== null,
    serviceRoleConfigured,
    communitySeeded,
    registrationConfigured,
    timestamp: new Date().toISOString(),
  });
}
