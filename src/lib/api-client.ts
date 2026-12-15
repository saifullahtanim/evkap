import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

const configuredApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");

export function apiUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${configuredApiBaseUrl ?? ""}${normalizedPath}`;
}

export async function getApiAccessToken() {
  const { data, error } = await getSupabaseBrowserClient().auth.getSession();
  if (error) throw new Error(error.message);
  if (!data.session?.access_token) throw new Error("Your session has expired. Sign in again.");
  return data.session.access_token;
}

export async function authenticatedApiFetch(path: string, init: RequestInit = {}) {
  const accessToken = await getApiAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(apiUrl(path), { ...init, headers });
}
