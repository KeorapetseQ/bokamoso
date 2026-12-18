import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { getSquad } from "@/lib/data/squads";
import { createClient } from "@/lib/supabase/server";
import { minutesAgoIso } from "@/lib/time-ago";
import { io } from "next/cache";
import { RoomStage } from "./room-stage";

export const metadata: Metadata = { title: "Study room" };

async function Room({ params }: { params: PageProps<"/squads/[id]/room">["params"] }) {
  await requireProfile();
  const { id } = await params;
  const data = await getSquad(id);
  if (!data) notFound();

  const supabase = await createClient();
  await io(); // the "who is live" cutoff below reads the clock
  const [{ data: timer }, { data: live }] = await Promise.all([
    supabase.from("room_timers").select("*").eq("squad_id", id).maybeSingle(),
    supabase
      .from("room_sessions")
      .select("user_id")
      .eq("squad_id", id)
      .gte("last_seen_at", minutesAgoIso(3)),
  ]);
  const liveIds = new Set((live ?? []).map((s) => s.user_id));
  const studyingNow = data.members
    .filter((m) => liveIds.has(m.profile.id))
    .map((m) => ({ id: m.profile.id, name: m.profile.display_name }));

  return <RoomStage squadId={id} meetUrl={data.squad.meet_url} timer={timer} studyingNow={studyingNow} />;
}

export default function RoomPage({ params }: PageProps<"/squads/[id]/room">) {
  return (
    <Suspense fallback={<Skeleton className="h-72 rounded-3xl" />}>
      <Room params={params} />
    </Suspense>
  );
}
