"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/lib/env";
import { safeNext } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string } | undefined;

async function origin() {
  return (await headers()).get("origin") ?? env.siteUrl;
}

const credentials = z.object({
  email: z.email("Enter a valid email").trim().toLowerCase(),
  password: z.string().min(8, "Passwords need at least 8 characters").max(72),
});

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      error:
        error.code === "email_not_confirmed"
          ? "Please confirm your email first. Check your inbox."
          : "That email and password don't match.",
    };
  }
  redirect(safeNext(formData.get("next")));
}

const signUpSchema = credentials.extend({
  name: z.string().trim().min(1, "What should we call you?").max(50),
});

export async function signUp(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password, name } = parsed.data;
  const next = safeNext(formData.get("next"), "/onboarding");
  // New accounts always pass through onboarding, then continue to wherever they were going.
  const after = next === "/onboarding" ? next : `/onboarding?next=${encodeURIComponent(next)}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name },
      emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(after)}`,
    },
  });
  if (error) return { error: error.message };

  // With email confirmation off (handy for local demos) we're signed in straight away.
  if (data.session) redirect(after);
  return { message: `We sent a confirmation link to ${email}. Open it on this device to continue.` };
}

/** Asks Supabase whether the Google provider is switched on (a public endpoint). */
async function isGoogleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${env.supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: env.supabaseKey },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return true; // can't tell; let Supabase decide
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return true;
  }
}

export async function signInWithGoogle(formData: FormData) {
  const next = safeNext(formData.get("next"));
  if (!(await isGoogleEnabled())) {
    // Otherwise Supabase shows a raw "provider is not enabled" JSON page.
    redirect(`/login?error=${encodeURIComponent("Google sign-in isn't set up yet. Please use email and password for now.")}`);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect(`/login?error=${encodeURIComponent("Google sign-in isn't available right now.")}`);
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
