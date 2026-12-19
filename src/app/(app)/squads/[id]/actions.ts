"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { sendPushToUser } from "@/lib/push";
import { MEET_ANNOUNCE_COOLDOWN_MIN, MEET_CALL_EVENT, type MeetCallAlert, meetCallsTopic, normalizeMeetUrl, shouldAnnounceMeet } from "@/lib/meet";
import { REACTIONS } from "@/lib/reactions";
import { createAdminClient } from "@/lib/supabase/admin";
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

/**
 * Called when someone opens the squad's Google Meet: notifies everyone else in the squad,
 * unless the call is already going or this is a quick rejoin (see shouldAnnounceMeet).
 */
export async function announceMeetStart(squadId: string): Promise<{ notified?: boolean }> {
  if (!uuid.safeParse(squadId).success) return {};
  const me = await getProfile();
  if (!me) return {};

  // Read as the user, so row-level security confirms they're in this squad.
  const supabase = await createClient();
  const { data: squad } = await supabase.from("squads").select("name, meet_url").eq("id", squadId).maybeSingle();
  if (!squad?.meet_url) return {};

  const now = new Date();
  const since = new Date(now.getTime() - MEET_ANNOUNCE_COOLDOWN_MIN * 60_000).toISOString();
  const { data: sessions } = await supabase
    .from("room_sessions")
    .select("user_id, joined_at, last_seen_at")
    .eq("squad_id", squadId)
    .or(`joined_at.gte.${since},last_seen_at.gte.${since}`);
  if (!shouldAnnounceMeet({ sessions: sessions ?? [], me: me.id, now })) return { notified: false };

  const admin = createAdminClient();
  const { data: members } = await admin
    .from("squad_members")
    .select("user_id")
    .eq("squad_id", squadId)
    .neq("user_id", me.id);

  after(async () => {
    // In-app banner for everyone with Bokamoso open (no permission needed)...
    const channel = admin.channel(meetCallsTopic(squadId));
    const live = channel.httpSend(MEET_CALL_EVENT, {
      squadId,
      squadName: squad.name,
      starterId: me.id,
      starterName: me.display_name,
    } satisfies MeetCallAlert);
    // ...and a push notification for everyone who turned notifications on.
    const pushes = (members ?? []).map((m) =>
      sendPushToUser(m.user_id, {
        title: `🎥 ${me.display_name} started a study call`,
        body: `${squad.name} is on Google Meet now. Tap to join and your time counts toward your streak.`,
        url: `/squads/${squadId}/room`,
        tag: `meet-${squadId}`,
      }),
    );
    await Promise.allSettled([live, ...pushes]);
    await admin.removeChannel(channel);
  });
  return { notified: true };
}
