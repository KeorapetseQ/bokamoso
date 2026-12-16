import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { getSquad } from "@/lib/data/squads";
import { createClient } from "@/lib/supabase/server";
import { ChatRoom } from "./chat-room";

export const metadata: Metadata = { title: "Squad chat" };

async function Chat({ params }: { params: PageProps<"/squads/[id]/chat">["params"] }) {
  const me = await requireProfile();
  const { id } = await params;
  const data = await getSquad(id);
  if (!data) notFound();

  const supabase = await createClient();
  const { data: recent } = await supabase
    .from("messages")
    .select("id, user_id, body, created_at")
    .eq("squad_id", id)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <ChatRoom
      squadId={id}
      meId={me.id}
      members={data.members.map((m) => ({ id: m.profile.id, name: m.profile.display_name, avatarUrl: m.profile.avatar_url }))}
      initial={(recent ?? []).reverse()}
    />
  );
}

export default function ChatPage({ params }: PageProps<"/squads/[id]/chat">) {
  return (
    <Suspense fallback={<Skeleton className="h-[60dvh] rounded-2xl" />}>
      <Chat params={params} />
    </Suspense>
  );
}
