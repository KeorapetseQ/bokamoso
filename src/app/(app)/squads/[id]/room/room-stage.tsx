"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { MicIcon, MicOffIcon, VideoIcon, VideoOffIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Tables } from "@/lib/database.types";
import { getBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Pomodoro } from "./pomodoro";

const Call = dynamic(() => import("./call"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-white/80">Connecting…</div>,
});

const HEARTBEAT_MS = 60_000;

/**
 * Logs time in the room: starts a session on connect and extends it every minute.
 * If a beat is refused (the tab slept > 3 min), a fresh session starts, so gaps never count.
 */
function useRoomTime(squadId: string, active: boolean) {
  const session = useRef<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const supabase = getBrowserClient();
    let stopped = false;

    async function start() {
      const { data } = await supabase.rpc("start_room_session", { p_squad: squadId });
      session.current = data ?? null;
    }
    async function beat() {
      if (stopped) return;
      if (!session.current) return start();
      const { data: ok } = await supabase.rpc("room_heartbeat", { p_session: session.current });
      if (!ok) await start();
    }

    start();
    const id = setInterval(beat, HEARTBEAT_MS);
    // Record the last partial minute when the page is hidden or closed.
    const onHide = () => document.visibilityState === "hidden" && beat();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
      if (session.current) supabase.rpc("room_heartbeat", { p_session: session.current });
      session.current = null;
    };
  }, [squadId, active]);
}

export function RoomStage({
  squadId,
  squadName,
  timer,
  studyingNow,
}: {
  squadId: string;
  squadName: string;
  timer: Tables<"room_timers"> | null;
  studyingNow: { id: string; name: string }[];
}) {
  const [conn, setConn] = useState<{ token: string; url: string } | null>(null);
  const [connected, setConnected] = useState(false);
  const [joining, setJoining] = useState(false);
  const [video, setVideo] = useState(false); // camera off by default: saves data
  const [audio, setAudio] = useState(true);

  useRoomTime(squadId, connected);

  async function join() {
    setJoining(true);
    try {
      const res = await fetch("/api/livekit/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ squadId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Couldn't join the room");
      setConn({ token: json.token, url: json.url });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setJoining(false);
    }
  }

  const leave = useCallback(() => {
    setConn(null);
    setConnected(false);
  }, []);

  if (conn) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-[#111]">
        <div className="flex items-center gap-2 px-3 py-2 text-white" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
          <span className="min-w-0 flex-1 truncate font-bold">📹 {squadName} study room</span>
          {connected && <span className="rounded-full bg-success/80 px-2 py-0.5 text-xs font-bold">Counting your time ⏱️</span>}
          <button onClick={leave} aria-label="Leave room" className="flex size-9 items-center justify-center rounded-full bg-white/15">
            <XIcon className="size-5" />
          </button>
        </div>
        <div className="px-3 pb-2">
          <Pomodoro squadId={squadId} initial={timer} compact />
        </div>
        <div className="min-h-0 flex-1">
          <Call
            token={conn.token}
            serverUrl={conn.url}
            video={video}
            audio={audio}
            onConnected={() => setConnected(true)}
            onLeave={leave}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-gradient-to-br from-grape to-sky p-5 text-white">
        <h2 className="text-xl font-black">Study room</h2>
        <p className="mt-1 text-sm text-white/85">
          {studyingNow.length > 0
            ? `${studyingNow.map((p) => p.name.split(" ")[0]).join(", ")} ${studyingNow.length === 1 ? "is" : "are"} studying right now`
            : "Nobody's here yet. Start a session and your squad will see you're in."}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={() => setAudio((a) => !a)}
            aria-pressed={audio}
            aria-label={audio ? "Mic on" : "Mic off"}
            className={cn("flex size-12 items-center justify-center rounded-full", audio ? "bg-white/25" : "bg-black/30")}
          >
            {audio ? <MicIcon /> : <MicOffIcon />}
          </button>
          <button
            onClick={() => setVideo((v) => !v)}
            aria-pressed={video}
            aria-label={video ? "Camera on" : "Camera off"}
            className={cn("flex size-12 items-center justify-center rounded-full", video ? "bg-white/25" : "bg-black/30")}
          >
            {video ? <VideoIcon /> : <VideoOffIcon />}
          </button>
          <Button onClick={join} disabled={joining} size="lg" variant="secondary" className="h-12 flex-1 rounded-full text-base font-black">
            {joining ? "Joining…" : "Join room"}
          </Button>
        </div>
        <p className="mt-3 text-xs text-white/75">
          Camera starts off to save data. Time in the room counts toward your daily goal and streak (10+ minutes).
        </p>
      </section>
      <Pomodoro squadId={squadId} initial={timer} />
    </div>
  );
}
