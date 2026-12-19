import { requestNow } from "@/lib/now";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Confetti } from "@/components/celebration";
import { DayStrip } from "@/components/day-strip";
import { CheckinCard } from "@/components/feed/checkin-card";
import { Flame } from "@/components/flame";
import { UserAvatar } from "@/components/user-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { fetchActivity, HISTORY_DAYS } from "@/lib/data/activity";
import { getFeed } from "@/lib/data/feed";
import { getSquad } from "@/lib/data/squads";
import { historySince, squadStats } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import { formatMinutes } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { InviteCard } from "./invite-card";
import { LeaveSquadButton } from "./leave-button";
import { NudgeButton } from "./nudge-button";

export const metadata: Metadata = { title: "Squad" };

type Props = PageProps<"/squads/[id]">;

async function SquadToday({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const me = await requireProfile();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const data = await getSquad(id);
  if (!data) notFound();
  const { squad, members } = data;

  const now = await requestNow();
  const supabase = await createClient();
  const memberIds = members.map((m) => m.profile.id);
  const [activity, { data: myNudges }] = await Promise.all([
    fetchActivity(supabase, memberIds, historySince(now, HISTORY_DAYS)),
    supabase
      .from("nudges")
      .select("to_user, local_date")
      .eq("squad_id", id)
      .eq("from_user", me.id)
      .gte("created_at", new Date(now.getTime() - 48 * 3600_000).toISOString()),
  ]);
  const stats = squadStats(
    members.map((m) => ({ profile: m.profile, joinedAt: m.joined_at })),
    activity,
    now,
  );
  // A nudge belongs to the recipient's local day.
  const nudgedToday = (userId: string, today: string) =>
    (myNudges ?? []).some((n) => n.to_user === userId && n.local_date === today);
  const isOwner = members.some((m) => m.profile.id === me.id && m.role === "owner");
  const s = stats.streak;
  const sorted = [...stats.members].sort((a, b) => Number(b.todayActive) - Number(a.todayActive));

  return (
    <div className="space-y-5">
      {(sp.created || sp.joined) && <Confetti />}
      {(sp.created || members.length < 2) && (
        <InviteCard squadId={squad.id} squadName={squad.name} code={squad.invite_code} isOwner={isOwner} highlight={!!sp.created} />
      )}

      <section
        className={cn(
          "rounded-3xl p-5",
          s.todayComplete ? "bg-gradient-to-br from-flame to-flame-2 text-white" : "border bg-card",
        )}
      >
        <div className="flex items-center gap-4">
          <Flame lit={s.current > 0 || s.todayComplete} className="size-16" />
          <div className="flex-1">
            <p className="text-4xl leading-none font-black tabular-nums">{s.current}</p>
            <p className={cn("text-sm font-bold", s.todayComplete ? "text-white/90" : "text-muted-foreground")}>
              day squad streak
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black tabular-nums">
              {stats.activeCount}/{members.length}
            </p>
            <p className={cn("text-xs font-bold", s.todayComplete ? "text-white/90" : "text-muted-foreground")}>in today</p>
          </div>
        </div>
        <p className={cn("mt-3 text-sm font-semibold", s.todayComplete ? "text-white" : "text-muted-foreground")}>
          {s.todayComplete
            ? stats.activeCount < members.length
              ? "🎉 Today counts! New members join the streak from tomorrow."
              : "🎉 Everyone showed up today. The squad streak grows!"
            : s.waitingOn.length === 0
              ? "Check in today to get the squad streak going!"
              : s.waitingOn.length === 1
                ? "Waiting on 1 person to grow the streak."
                : `Waiting on ${s.waitingOn.length} people to grow the streak.`}
        </p>
        <DayStrip days={s.recent.slice(-7)} className="mt-4" />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-black">Today&apos;s board</h2>
        <ul className="divide-y rounded-2xl border bg-card">
          {sorted.map((m) => (
            <li key={m.profile.id} className="flex items-center gap-3 px-4 py-3">
              <UserAvatar
                id={m.profile.id}
                name={m.profile.display_name}
                url={m.profile.avatar_url}
                ring={m.todayActive ? "done" : "waiting"}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">
                  {m.profile.id === me.id ? "You" : m.profile.display_name}
                  <span className="ml-1.5 text-xs font-semibold text-muted-foreground">Lv {m.level}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {m.todayActive ? `✅ ${formatMinutes(m.todayMinutes)} today` : "Not checked in yet"}
                  {m.streak > 0 && ` · 🔥 ${m.streak}`}
                </p>
              </div>
              {!m.todayActive && m.profile.id !== me.id && (
                <NudgeButton
                  squadId={squad.id}
                  userId={m.profile.id}
                  name={m.profile.display_name.split(" ")[0]}
                  alreadyNudged={nudgedToday(m.profile.id, m.today)}
                />
              )}
            </li>
          ))}
        </ul>
      </section>

      <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
        <Feed memberIds={memberIds} viewerId={me.id} />
      </Suspense>

      {!sp.created && members.length >= 2 && (
        <InviteCard squadId={squad.id} squadName={squad.name} code={squad.invite_code} isOwner={isOwner} />
      )}
      <LeaveSquadButton squadId={squad.id} squadName={squad.name} />
    </div>
  );
}

async function Feed({ memberIds, viewerId }: { memberIds: string[]; viewerId: string }) {
  const feed = await getFeed(memberIds, viewerId);
  return (
    <section>
      <h2 className="mb-2 text-lg font-black">Squad feed</h2>
      {feed.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed p-6 text-center text-muted-foreground">
          No check-ins yet. Be the first! 💪
        </p>
      ) : (
        <div className="space-y-3">
          {feed.map((item) => (
            <CheckinCard key={item.id} item={item} viewerId={viewerId} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function SquadPage({ params, searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-44 rounded-3xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      }
    >
      <SquadToday params={params} searchParams={searchParams} />
    </Suspense>
  );
}
