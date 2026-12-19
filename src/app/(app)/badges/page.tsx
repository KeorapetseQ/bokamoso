import { requestNow } from "@/lib/now";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Flame } from "@/components/flame";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { fetchActivity, HISTORY_DAYS } from "@/lib/data/activity";
import { BADGES, XP } from "@/lib/gamification";
import { historySince, personalStats } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Badges & level" };

async function Progress() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const now = await requestNow();
  const activity = await fetchActivity(supabase, [profile.id], historySince(now, HISTORY_DAYS));
  const stats = personalStats(profile, activity.get(profile.id) ?? [], now);
  const { level, streak } = stats;
  const earned = new Set(stats.badges.map((b) => b.id));

  return (
    <div className="space-y-5">
      <section className="rounded-3xl bg-gradient-to-br from-grape to-sky p-5 text-white">
        <p className="text-sm font-bold text-white/80">Level</p>
        <p className="text-6xl leading-none font-black">{level.level}</p>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/25">
          <div className="h-full rounded-full bg-white" style={{ width: `${Math.round(level.progress * 100)}%` }} />
        </div>
        <p className="mt-2 text-sm font-semibold text-white/90">
          {stats.xp.toLocaleString()} XP total · {level.xpForNext - level.xpIntoLevel} XP to level {level.level + 1}
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-black">Streak badges</h2>
        <ul className="grid grid-cols-3 gap-3">
          {BADGES.map((b) => {
            const has = earned.has(b.id);
            return (
              <li
                key={b.id}
                className={cn(
                  "flex flex-col items-center rounded-2xl border p-3 text-center",
                  has ? "border-sun/60 bg-gradient-to-b from-sun/25 to-transparent" : "opacity-60",
                )}
              >
                <span className={cn("text-4xl", has ? "animate-pop" : "grayscale")}>{b.emoji}</span>
                <span className="mt-1 text-sm leading-tight font-black">{b.name}</span>
                <span className="text-xs text-muted-foreground">
                  {has ? "Earned!" : `${Math.max(0, b.days - streak.longest)} days to go`}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-muted-foreground">
          Badges unlock at your <b>longest</b> streak, so once earned they&apos;re yours forever.
        </p>
      </section>

      <section className="flex items-center gap-4 rounded-2xl border bg-card p-4">
        <Flame lit={streak.current > 0} className="size-12" />
        <div>
          <p className="font-black">
            Current {streak.current} · Longest {streak.longest}
          </p>
          <p className="text-sm text-muted-foreground">
            {streak.freezesLeft} of 2 freezes left this month
          </p>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-black">How you earn XP</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>✅ {XP.perCheckin} XP per check-in (up to {XP.maxCheckinsPerDay} a day)</li>
          <li>⏱️ 1 XP per {XP.minutesPerPoint} minutes studied, including live rooms (up to {XP.maxMinutesPerDay / 60}h a day)</li>
          <li>🎯 {XP.goalBonus} bonus XP for hitting your daily goal</li>
        </ul>
      </section>
    </div>
  );
}

export default function BadgesPage() {
  return (
    <>
      <PageHeader title="Badges & level" back="/profile" />
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Progress />
      </Suspense>
    </>
  );
}
