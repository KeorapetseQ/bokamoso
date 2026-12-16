import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { env, isSupabaseConfigured } from "@/lib/env";

/** Supabase client for Server Components, Server Actions and Route Handlers. Create one per request. */
export async function createClient() {
  // Read cookies first: it marks the render as request-time, so prerendering skips it.
  const cookieStore = await cookies();
  // supabase-js reads the clock (session expiry), so keep everything after this out of prerenders.
  await io();
  if (!isSupabaseConfigured) {
    throw new Error("Supabase is not configured: copy .env.example to .env.local and fill in your project's URL and key.");
  }
  return createServerClient<Database>(env.supabaseUrl, env.supabaseKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session instead.
        }
      },
    },
  });
}
