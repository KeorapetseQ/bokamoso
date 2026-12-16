"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUserId } from "@/lib/auth";
import { isValidTimeZone } from "@/lib/dates";
import { env } from "@/lib/env";
import { safeNext } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

const profileSchema = z.object({
  display_name: z.string().trim().min(1, "Please add your name").max(50),
  timezone: z.string().refine(isValidTimeZone, "Pick a valid timezone"),
  goal_type: z.enum(["minutes", "tasks"]),
  goal_target: z.coerce.number().int().min(1).max(720),
  reminder_enabled: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  reminder_time: z.string().regex(/^\d{2}:\d{2}$/, "Pick a reminder time"),
  avatar_url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null)
    // Only accept avatars from our own storage (or Google's, set at sign-up).
    .refine(
      (v) => !v || v.startsWith(`${env.supabaseUrl}/storage/v1/object/public/avatars/`) || /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(v),
      "Unsupported avatar URL",
    ),
});

export type ProfileState = { error?: string; ok?: boolean } | undefined;

export async function saveProfile(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const userId = await getUserId();
  if (!userId) redirect("/login");

  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ ...parsed.data, onboarded: true })
    .eq("id", userId);
  if (error) return { error: "Couldn't save your profile. Please try again." };

  if (formData.get("mode") === "onboarding") redirect(safeNext(formData.get("next"), "/squads?welcome=1"));
  refresh();
  return { ok: true };
}
