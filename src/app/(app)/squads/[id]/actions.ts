"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { sendPushToUser } from "@/lib/push";
import { normalizeMeetUrl } from "@/lib/meet";
import { REACTIONS } from "@/lib/reactions";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();

export async function nudgeMember(squadId: string, toUser: string): Promise<{ error?: string }> {
  const me = await getProfile();
  if (!me) return { error: "Please log in again." };
  if (!uuid.safeParse(squadId).success || !uuid.safeParse(toUser).success) return { error: "Invalid request" };

  const supabase = await createClient();
  const { error } = await supabase.from("nudges").insert({ squad_id: squadId, to_user: toUser });
  if (error) {
    if (error.code === "23505") return { error: "You already nudged them today." };
    if (error.message.includes("already_checked_in")) return { error: "They've already checked in today 🎉" };
    return { error: "Couldn't send the nudge." };
  }

  const { data: squad } = await supabase.from("squads").select("name").eq("id", squadId).single();
  // Deliver after the response so the button feels instant.
  after(() =>
    sendPushToUser(toUser, {
      title: `👉 ${me.display_name} nudged you`,
      body: `Your squad ${squad?.name ?? ""} is counting on you. Check in to keep the streak alive!`,
      url: "/checkin",
      tag: "nudge",
    }),
  );
  return {};
}

export async function toggleReaction(checkinId: string, emoji: string, on: boolean): Promise<{ error?: string }> {
  if (!uuid.safeParse(checkinId).success || !(REACTIONS as readonly string[]).includes(emoji)) {
    return { error: "Invalid reaction" };
  }
  const supabase = await createClient();
  const me = await getProfile();
  if (!me) return { error: "Please log in again." };

  const { error } = on
    ? await supabase.from("checkin_reactions").upsert({ checkin_id: checkinId, emoji }, { ignoreDuplicates: true })
    : await supabase.from("checkin_reactions").delete().match({ checkin_id: checkinId, emoji, user_id: me.id });
  return error ? { error: "Couldn't save your reaction." } : {};
}

const commentSchema = z.object({ checkinId: uuid, body: z.string().trim().min(1).max(500) });

export async function addComment(checkinId: string, body: string): Promise<{ error?: string }> {
  const parsed = commentSchema.safeParse({ checkinId, body });
  if (!parsed.success) return { error: "Comments need 1–500 characters." };
  const me = await getProfile();
  if (!me) return { error: "Please log in again." };

  const supabase = await createClient();
  const { data: checkin } = await supabase.from("checkins").select("user_id, subject").eq("id", checkinId).single();
  const { error } = await supabase.from("checkin_comments").insert({ checkin_id: checkinId, body: parsed.data.body });
  if (error) return { error: "Couldn't post your comment." };

  if (checkin && checkin.user_id !== me.id) {
    after(() =>
      sendPushToUser(checkin.user_id, {
        title: `💬 ${me.display_name} commented`,
        body: parsed.data.body.slice(0, 120),
        url: "/home",
        tag: `comment-${checkinId}`,
      }),
    );
  }
  refresh();
  return {};
}

export async function deleteComment(commentId: string): Promise<{ error?: string }> {
  if (!uuid.safeParse(commentId).success) return { error: "Invalid comment" };
  const supabase = await createClient();
  const { error } = await supabase.from("checkin_comments").delete().eq("id", commentId);
  if (error) return { error: "Couldn't delete it." };
  refresh();
  return {};
}

/** Saves (or clears, with an empty string) the squad's Google Meet link. Any member may change it. */
export async function setMeetUrl(squadId: string, input: string): Promise<{ error?: string; url?: string | null }> {
  if (!uuid.safeParse(squadId).success) return { error: "Invalid request" };
  const url = input.trim() === "" ? null : normalizeMeetUrl(input);
  if (input.trim() !== "" && !url) {
    return { error: "That doesn't look like a Google Meet link. It should look like meet.google.com/abc-defg-hij" };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_meet_url", { p_squad: squadId, p_url: url ?? "" });
  if (error) return { error: error.code === "42501" ? "Only squad members can change the link." : "Couldn't save the link." };
  refresh();
  return { url };
}
