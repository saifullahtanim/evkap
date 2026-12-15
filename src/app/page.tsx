import { redirect } from "next/navigation";
import { EvkapDashboard } from "@/components/evkap-dashboard";
import type { AccountRole } from "@/lib/account";
import { getSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

function isAccountRole(role: string): role is AccountRole {
  return ["PASSENGER", "DRIVER", "COMMUNITY_ADMIN", "SUPER_ADMIN"].includes(role);
}

export default async function Home() {
  const supabase = await getSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, email, phone, role")
    .eq("id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile || !isAccountRole(profile.role)) redirect("/login?profile=unavailable");

  return (
    <EvkapDashboard
      profile={{
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email ?? user.email ?? "",
        phone: profile.phone ?? "",
        role: profile.role,
        profileExists: true,
      }}
    />
  );
}
