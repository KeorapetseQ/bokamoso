"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { localDate } from "@/lib/dates";
import { isActiveDay } from "@/lib/streaks";
import { createClient } from "@/lib/supabase/server";

export type CheckinState = { error?: string } | undefined;

const schema = z.object({
  subject: z.string().trim().min(1, "What did you study?").max(80),
  minutes: z.coerce.number().int().min(0).max(720, "That's more than 12 hours! Max 720 minutes."),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
  photo_path: z
    .string()
    .optional()
    .transform((v) => v || null),
});

export async function createCheckin(_: CheckinState, formData: FormData): Promise<CheckinState> {
  const profile = await requireProfile();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { photo_path } = parsed.data;
  if (photo_path && !new RegExp(`^${profile.id}/[0-9a-f-]{36}\\.jpg$`).test(photo_path)) {
    return { error: "That photo upload didn't work. Please try again." };
  }

  const supabase = await createClient();
  const today = localDate(new Date(), profile.timezone);
  const { data: before } = await supabase
    .from("daily_activity")
    .select("checkins, room_minutes")
    .eq("user_id", profile.id)
    .eq("local_date", today)
    .maybeSingle();

  const { error } = await supabase.from("checkins").insert(parsed.data);
  if (error) return { error: "Couldn't save your check-in. Please try again." };

  // First active moment of the day? That's the one that extends the streak, so celebrate it.
  const extended = !isActiveDay(before ? { checkins: before.checkins, roomMinutes: before.room_minutes } : undefined);
  redirect(extended ? "/home?celebrate=1" : "/home?logged=1");
}
