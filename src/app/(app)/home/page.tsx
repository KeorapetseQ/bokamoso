import { requestNow } from "@/lib/now";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AlertTriangleIcon, ChevronRightIcon } from "lucide-react";
import { DayStrip } from "@/components/day-strip";
import { Flame } from "@/components/flame";
import { GoalRing } from "@/components/goal-ring";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { fetchActivity, HISTORY_DAYS } from "@/lib/data/activity";
import { getMySquads } from "@/lib/data/squads";
import { BADGES } from "@/lib/gamification";
import { historySince, personalStats, type PersonalStats } from "@/lib/stats";
import { FREEZES_PER_MONTH } from "@/lib/streaks";
import { createClient } from "@/lib/supabase/server";
import { formatMinutes } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { CelebrationOverlay } from "./celebration-overlay";
import { PushPrompt } from "@/components/push-prompt";

export const metadata: Metadata = { title: "Home" };

function greeting(hour: number) {
  if (hour < 5) return "Burning the midnight oil";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function RiskBanner({ stats }: { stats: PersonalStats }) {
  const { risk, streak } = stats;
  if (risk.level !== "at_risk" && risk.level !== "pending") return null;
  const h = Math.floor(risk.minutesLeft / 60);
  const m = risk.minutesLeft % 60;
  const left = h > 0 ? `${h}h ${m}m` : `${m}m`;
  const urgent = risk.level === "at_risk";
  return (
    <Link
      href="/checkin"
      className={cn(
        "flex items-center gap-3 rounded-2xl p-4 transition-transform active:scale-[0.98]",
        urgent ? "animate-float-up bg-destructive/12 text-destructive" : "bg-accent text-accent-foreground",
      )}
    >
      {urgent ? <AlertTriangleIcon className="size-6 shrink-0 animate-wiggle" /> : <span className="text-2xl">⏳</span>}
      <div className="flex-1">
        <p className="font-black">
          {urgent ? `Your ${streak.current}-day streak ends in ${left}!` : `Check in today to make it ${streak.current + 1}`}
        </p>
        <p className="text-sm opacity-85">
          {risk.freezeWillSave
            ? `A freeze will cover you if you miss (${streak.freezesLeft} left this month).`
            : "No freezes left this month. Don't let it go out!"}
        </p>
      </div>
      <ChevronRightIcon className="size-5" />
    </Link>
  );
}

async function HomeContent({ searchParams }: { searchParams: PageProps<"/home">["searchParams"] }) {
  const profile = await requireProfile();
  const now = await requestNow();
  const supabase = await createClient();
  const [activity, squads, sp, { data: nudges }] = await Promise.all([
    fetchActivity(supabase, [profile.id], historySince(now, HISTORY_DAYS)),
    getMySquads(profile.id),
    searchParams,
    supabase
      .from("nudges")
      .select("id, created_at, from:profiles!nudges_from_user_fkey(id, display_name, avatar_url), squads(name)")
      .eq("to_user", profile.id)
      .gte("created_at", new Date(now.getTime() - 24 * 3600_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const stats = personalStats(profile, activity.get(profile.id) ?? [], now);
  const { streak, level } = stats;
  const hour = Number(new Intl.DateTimeFormat("en", { hour: "numeric", hourCycle: "h23", timeZone: profile.timezone }).format(now));
  const newBadge = BADGES.find((b) => b.days === streak.current);
  const unit = stats.goal.type === "minutes" ? "min" : "tasks";
  const done = stats.goal.type === "minutes" ? stats.todayMinutes : stats.todayCheckins;
  const pendingNudges = streak.todayActive ? [] : (nudges ?? []);

  return (
    <div className="space-y-4">
      {sp.celebrate && streak.todayActive && <CelebrationOverlay streak={streak.current} badge={newBadge} />}

      <header className="flex items-center gap-3">
        <Link href="/profile">
          <UserAvatar id={profile.id} name={profile.display_name} url={profile.avatar_url} className="size-12" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-muted-foreground">{greeting(hour)},</p>
          <h1 className="truncate text-2xl font-black">{profile.display_name.split(" ")[0]} 👋</h1>
        </div>
        <Link href="/badges" className="rounded-full bg-secondary px-3 py-1.5 text-sm font-black text-secondary-foreground">
          Lv {level.level}
        </Link>
      </header>

      <RiskBanner stats={stats} />

      {pendingNudges.map((n) => {
        const from = n.from as unknown as { id: string; display_name: string; avatar_url: string | null };
        return (
          <Link key={n.id} href="/checkin" className="flex animate-float-up items-center gap-3 rounded-2xl bg-secondary p-3">
            <UserAvatar id={from.id} name={from.display_name} url={from.avatar_url} className="size-9" />
            <p className="flex-1 text-sm font-bold text-secondary-foreground">
              👉 {from.display_name} nudged you{n.squads ? ` from ${(n.squads as unknown as { name: string }).name}` : ""}
            </p>
          </Link>
        );
      })}

      <section
        className={cn(
          "relative overflow-hidden rounded-3xl p-5",
          streak.todayActive ? "bg-gradient-to-br from-flame to-flame-2 text-white" : "border bg-card",
        )}
      >
        <div className="flex items-center gap-4">
          <Flame lit={streak.current > 0} className="size-20" />
          <div className="flex-1">
            <p className="text-5xl leading-none font-black tabular-nums">{streak.current}</p>
            <p className={cn("font-bold", streak.todayActive ? "text-white/90" : "text-muted-foreground")}>day streak</p>
          </div>
          <div className="text-right" title={`${streak.freezesLeft} of ${FREEZES_PER_MONTH} streak freezes left this month`}>
            <p className="text-2xl" aria-hidden>
              {Array.from({ length: FREEZES_PER_MONTH }, (_, i) => (
                <span key={i} className={i < streak.freezesLeft ? "" : "opacity-25 grayscale"}>
                  🧊
                </span>
              ))}
            </p>
            <p className={cn("text-xs font-bold", streak.todayActive ? "text-white/90" : "text-muted-foreground")}>
              {streak.freezesLeft} freeze{streak.freezesLeft === 1 ? "" : "s"} left
            </p>
          </div>
        </div>
        <DayStrip days={streak.recent.slice(-7)} className="mt-5" />
        <p className={cn("mt-3 text-xs font-semibold", streak.todayActive ? "text-white/85" : "text-muted-foreground")}>
          Longest streak: {streak.longest} {streak.longest === 1 ? "day" : "days"}
        </p>
      </section>

      <section className="flex items-center gap-4 rounded-3xl border bg-card p-4">
        <GoalRing progress={stats.goalProgress}>
          <span className="text-2xl font-black tabular-nums">{done}</span>
          <span className="text-xs font-semibold text-muted-foreground">
            / {stats.goal.target} {unit}
          </span>
        </GoalRing>
        <div className="flex-1">
          <h2 className="font-black">{stats.goalMet ? "Daily goal smashed! 🎯" : "Today's goal"}</h2>
          <p className="text-sm text-muted-foreground">
            {stats.goalMet
              ? "+20 bonus XP earned. Anything more is extra credit."
              : stats.goal.type === "minutes"
                ? `${formatMinutes(Math.max(0, stats.goal.target - stats.todayMinutes))} to go. Study-room time counts too.`
                : `${stats.goal.target - stats.todayCheckins} more check-in${stats.goal.target - stats.todayCheckins === 1 ? "" : "s"} to go.`}
          </p>
          {!streak.todayActive && (
            <Button asChild size="sm" className="mt-2 rounded-full font-bold">
              <Link href="/checkin">Check in now</Link>
            </Button>
          )}
        </div>
      </section>

      <Link href="/badges" className="block rounded-3xl border bg-card p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-black">Level {level.level}</h2>
          <span className="text-sm font-semibold text-muted-foreground tabular-nums">
            {level.xpIntoLevel} / {level.xpForNext} XP
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-gradient-to-r from-grape to-sky transition-[width] duration-700"
            style={{ width: `${Math.round(level.progress * 100)}%` }}
          />
        </div>
        {stats.nextBadge && (
          <p className="mt-2 text-sm text-muted-foreground">
            {stats.nextBadge.emoji} {stats.nextBadge.days - streak.longest} more days to <b>{stats.nextBadge.name}</b>
          </p>
        )}
      </Link>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-black">Your squads</h2>
          <Link href="/squads" className="text-sm font-bold text-primary">
            See all
          </Link>
        </div>
        {squads.length === 0 ? (
          <Link href="/squads" className="block rounded-2xl border-2 border-dashed p-5 text-center font-semibold text-muted-foreground">
            👯 Start or join a squad. Streaks are easier together.
          </Link>
        ) : (
          <ul className="flex gap-3 overflow-x-auto pb-1">
            {squads.map(({ squad, members }) => (
              <li key={squad.id}>
                <Link href={`/squads/${squad.id}`} className="flex w-32 flex-col items-center gap-1 rounded-2xl border bg-card p-3 text-center">
                  <span className="text-3xl">{squad.emoji}</span>
                  <span className="w-full truncate text-sm font-bold">{squad.name}</span>
                  <span className="text-xs text-muted-foreground">{members.length} members</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PushPrompt />
    </div>
  );
}

export default function HomePage({ searchParams }: PageProps<"/home">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-14 rounded-2xl" />
          <Skeleton className="h-48 rounded-3xl" />
          <Skeleton className="h-32 rounded-3xl" />
        </div>
      }
    >
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
