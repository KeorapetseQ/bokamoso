import { requestNow } from "@/lib/now";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlusIcon, TicketIcon } from "lucide-react";
import { StreakCount } from "@/components/flame";
import { PageHeader } from "@/components/page-header";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { fetchActivity, HISTORY_DAYS } from "@/lib/data/activity";
import { getMySquads } from "@/lib/data/squads";
import { historySince, squadStats } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Squads" };

async function SquadList({ searchParams }: { searchParams: PageProps<"/squads">["searchParams"] }) {
  const profile = await requireProfile();
  const [squads, sp] = await Promise.all([getMySquads(profile.id), searchParams]);
  const now = await requestNow();

  if (squads.length === 0) {
    return (
      <div className="mt-6 animate-float-up rounded-3xl border-2 border-dashed p-8 text-center">
        <div className="text-6xl">👯</div>
        <h2 className="mt-4 text-xl font-black">
          {sp.welcome ? `Welcome, ${profile.display_name.split(" ")[0]}!` : "No squads yet"}
        </h2>
        <p className="mt-2 text-muted-foreground">
          Streaks are easier with friends. Start a squad and invite your study buddies, or join one with a code.
        </p>
      </div>
    );
  }

  const supabase = await createClient();
  const memberIds = [...new Set(squads.flatMap((s) => s.members.map((m) => m.profile.id)))];
  const activity = await fetchActivity(supabase, memberIds, historySince(now, HISTORY_DAYS));

  return (
    <ul className="space-y-3">
      {squads.map(({ squad, members }) => {
        const stats = squadStats(
          members.map((m) => ({ profile: m.profile, joinedAt: m.joined_at })),
          activity,
          now,
        );
        return (
          <li key={squad.id}>
            <Link
              href={`/squads/${squad.id}`}
              className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-transform active:scale-[0.98]"
            >
              <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-secondary text-3xl">
                {squad.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-black">{squad.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {stats.activeCount}/{members.length} checked in today
                </p>
                <div className="mt-1.5 flex -space-x-2">
                  {stats.members.slice(0, 6).map((m) => (
                    <UserAvatar
                      key={m.profile.id}
                      id={m.profile.id}
                      name={m.profile.display_name}
                      url={m.profile.avatar_url}
                      className="size-7 border-2 border-card text-[10px]"
                    />
                  ))}
                </div>
              </div>
              <StreakCount count={stats.streak.current} lit={stats.streak.todayComplete || stats.streak.current > 0} size="sm" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function SquadsPage({ searchParams }: PageProps<"/squads">) {
  return (
    <>
      <PageHeader title="Your squads" />
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Button asChild size="lg" className="h-12 rounded-xl font-bold">
          <Link href="/squads/new">
            <PlusIcon /> New squad
          </Link>
        </Button>
        <Button asChild size="lg" variant="secondary" className="h-12 rounded-xl font-bold">
          <Link href="/squads/join">
            <TicketIcon /> Join with code
          </Link>
        </Button>
      </div>
      <Suspense
        fallback={
          <div className="space-y-3">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
        }
      >
        <SquadList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
