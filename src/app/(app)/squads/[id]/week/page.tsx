import { requestNow } from "@/lib/now";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { fetchActivity } from "@/lib/data/activity";
import { getSquad, type MemberRow } from "@/lib/data/squads";
import { addDays, localDate, startOfWeek } from "@/lib/dates";
import { weeklyLeaderboard, type LeaderboardRow } from "@/lib/gamification";
import { goalOf } from "@/lib/stats";
import type { DayActivity } from "@/lib/streaks";
import { createClient } from "@/lib/supabase/server";
import { formatMinutes } from "@/lib/time-ago";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "This week" };

const MEDALS = ["🥇", "🥈", "🥉"];

function fmtRange(start: string) {
  const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${f(start)} – ${f(addDays(start, 6))}`;
}

function Board({ rows, members, meId }: { rows: LeaderboardRow[]; members: Map<string, MemberRow>; meId: string }) {
  const top = rows[0]?.xp ?? 0;
  return (
    <ol className="space-y-2">
      {rows.map((r) => {
        const m = members.get(r.userId)!;
        return (
          <li
            key={r.userId}
            className={cn("flex items-center gap-3 rounded-2xl border bg-card p-3", r.userId === meId && "border-primary/50 bg-primary/5")}
          >
            <span className="w-7 text-center text-lg font-black text-muted-foreground">
              {r.xp > 0 && r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}
            </span>
            <UserAvatar id={m.profile.id} name={m.profile.display_name} url={m.profile.avatar_url} className="size-9" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{r.userId === meId ? "You" : m.profile.display_name}</p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-flame to-flame-2"
                  style={{ width: `${top ? Math.round((r.xp / top) * 100) : 0}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatMinutes(r.minutes)} · {r.checkins} check-ins · {r.activeDays}/7 days
              </p>
            </div>
            <span className="text-right">
              <span className="block font-black tabular-nums">{r.xp}</span>
              <span className="text-xs text-muted-foreground">XP</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

async function Week({ params }: { params: PageProps<"/squads/[id]/week">["params"] }) {
  const me = await requireProfile();
  const { id } = await params;
  const data = await getSquad(id);
  if (!data) notFound();

  const now = await requestNow();
  const thisWeek = startOfWeek(localDate(now, data.squad.timezone));
  const lastWeek = addDays(thisWeek, -7);
  const supabase = await createClient();
  const activity = await fetchActivity(
    supabase,
    data.members.map((m) => m.profile.id),
    addDays(lastWeek, -1),
  );

  const inputs = data.members.map((m) => ({
    userId: m.profile.id,
    goal: goalOf(m.profile),
    days: activity.get(m.profile.id) ?? ([] as DayActivity[]),
  }));
  const current = weeklyLeaderboard(inputs, thisWeek);
  const previous = weeklyLeaderboard(inputs, lastWeek);
  const byId = new Map(data.members.map((m) => [m.profile.id, m]));

  const prevMinutes = previous.reduce((s, r) => s + r.minutes, 0);
  const prevCheckins = previous.reduce((s, r) => s + r.checkins, 0);
  const champion = previous[0]?.xp ? byId.get(previous[0].userId) : undefined;
  const everyDay = previous.filter((r) => r.activeDays === 7);

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-lg font-black">This week&apos;s leaderboard</h2>
          <span className="text-xs font-semibold text-muted-foreground">{fmtRange(thisWeek)}</span>
        </div>
        <Board rows={current} members={byId} meId={me.id} />
        <p className="mt-2 text-xs text-muted-foreground">Resets every Monday. XP comes from check-ins, minutes and daily goals.</p>
      </section>

      <section className="rounded-3xl bg-gradient-to-br from-mint/30 via-sky/20 to-grape/25 p-5">
        <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">Weekly recap · {fmtRange(lastWeek)}</p>
        {prevCheckins === 0 && prevMinutes === 0 ? (
          <p className="mt-2 font-semibold">No activity last week. This week is a fresh start! 🌱</p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-card/70 p-3">
                <p className="text-2xl font-black">{Math.round(prevMinutes / 60)}h</p>
                <p className="text-xs font-semibold text-muted-foreground">studied</p>
              </div>
              <div className="rounded-2xl bg-card/70 p-3">
                <p className="text-2xl font-black">{prevCheckins}</p>
                <p className="text-xs font-semibold text-muted-foreground">check-ins</p>
              </div>
              <div className="rounded-2xl bg-card/70 p-3">
                <p className="text-2xl font-black">{everyDay.length}</p>
                <p className="text-xs font-semibold text-muted-foreground">perfect weeks</p>
              </div>
            </div>
            {champion && (
              <p className="mt-4 font-bold">
                🏆 {champion.profile.id === me.id ? "You were" : `${champion.profile.display_name} was`} last week&apos;s
                champion with {previous[0].xp} XP!
              </p>
            )}
            <h3 className="mt-4 mb-2 text-sm font-black">Member totals</h3>
            <ul className="space-y-1.5">
              {previous.map((r) => (
                <li key={r.userId} className="flex items-center justify-between text-sm">
                  <span className="font-semibold">
                    {r.rank}. {r.userId === me.id ? "You" : byId.get(r.userId)!.profile.display_name}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatMinutes(r.minutes)} · {r.activeDays}/7 days · {r.xp} XP
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

export default function WeekPage({ params }: PageProps<"/squads/[id]/week">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <Week params={params} />
    </Suspense>
  );
}
