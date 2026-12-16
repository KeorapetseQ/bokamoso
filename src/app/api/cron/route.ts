import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { fetchActivity } from "@/lib/data/activity";
import { addDays, localDate } from "@/lib/dates";
import { weeklyLeaderboard } from "@/lib/gamification";
import { sendPushToUser } from "@/lib/push";
import { isReminderDue, isWeeklyRecapDue } from "@/lib/reminders";
import { goalOf } from "@/lib/stats";
import { isActiveDay } from "@/lib/streaks";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMinutes } from "@/lib/time-ago";

/**
 * Scheduled job: daily reminders + Monday weekly recaps. Call every 5–15 minutes with
 *   Authorization: Bearer $CRON_SECRET
 * (Vercel Cron sends this header automatically; see README for Supabase pg_cron.)
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = new Date();

  // Only users who can receive a push are worth processing.
  const { data: subs, error: subErr } = await admin.from("push_subscriptions").select("user_id");
  if (subErr) return NextResponse.json({ error: subErr.message }, { status: 500 });
  const userIds = [...new Set(subs.map((s) => s.user_id))];
  if (userIds.length === 0) return NextResponse.json({ reminders: 0, recaps: 0 });

  const since = addDays(localDate(now, "UTC"), -16);
  const [{ data: profiles }, activity, { data: logs }] = await Promise.all([
    admin.from("profiles").select("id, timezone, goal_type, goal_target, reminder_enabled, reminder_time").in("id", userIds),
    fetchActivity(admin, userIds, since),
    admin.from("notification_log").select("user_id, kind, local_date").in("user_id", userIds).gte("local_date", since),
  ]);
  const sent = new Set((logs ?? []).map((l) => `${l.user_id}|${l.kind}|${l.local_date}`));

  let reminders = 0;
  let recaps = 0;
  for (const p of profiles ?? []) {
    const days = activity.get(p.id) ?? [];

    if (p.reminder_enabled) {
      const r = isReminderDue({
        now,
        timezone: p.timezone,
        reminderTime: p.reminder_time,
        activeToday: (d) => isActiveDay(days.find((x) => x.date === d)),
        alreadySent: (d) => sent.has(`${p.id}|reminder|${d}`),
      });
      // Log first, so overlapping runs can't double-send (the primary key rejects the second).
      if (r.due && !(await admin.from("notification_log").insert({ user_id: p.id, kind: "reminder", local_date: r.today })).error) {
        await sendPushToUser(p.id, {
          title: "🔥 Keep your streak alive",
          body: "You haven't checked in today. Even 10 minutes counts!",
          url: "/checkin",
          tag: "daily-reminder",
        });
        reminders++;
      }
    }

    const w = isWeeklyRecapDue({ now, timezone: p.timezone, alreadySent: (d) => sent.has(`${p.id}|weekly|${d}`) });
    if (w.due && !(await admin.from("notification_log").insert({ user_id: p.id, kind: "weekly", local_date: w.monday })).error) {
      const [row] = weeklyLeaderboard([{ userId: p.id, goal: goalOf(p), days }], w.lastWeekStart);
      await sendPushToUser(p.id, {
        title: "📊 Your week in review",
        body:
          row.checkins > 0
            ? `${formatMinutes(row.minutes)} studied, ${row.checkins} check-ins, ${row.activeDays}/7 days, +${row.xp} XP. See how your squad did!`
            : "A fresh week starts today. Check in and get your streak going!",
        url: "/squads",
        tag: "weekly-recap",
      });
      recaps++;
    }
  }

  return NextResponse.json({ reminders, recaps, users: userIds.length });
}
