"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicConfig } from "@/lib/supabase-config";

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function isSupabaseBrowserConfigured() {
  return getSupabasePublicConfig() !== null;
}

export function getSupabaseBrowserClient() {
  const config = getSupabasePublicConfig();

  if (!config) {
    throw new Error("Supabase is not configured. Add the project URL and an anon or publishable key to .env.local.");
  }

  browserClient ??= createBrowserClient(config.url, config.key);
  return browserClient;
}
