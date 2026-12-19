"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/lib/database.types";
import { getBrowserClient, subscribeToRows } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Timer = Tables<"room_timers">;

const PRESETS = [
  { phase: "focus" as const, minutes: 25, label: "Focus 25" },
  { phase: "focus" as const, minutes: 50, label: "Focus 50" },
  { phase: "break" as const, minutes: 5, label: "Break 5" },
  { phase: "break" as const, minutes: 15, label: "Break 15" },
];

function remainingSec(t: Timer | null, serverNowMs: number): number {
  if (!t || t.phase === "idle" || !t.started_at) return t?.duration_sec ?? 1500;
  if (t.paused_remaining_sec !== null) return t.paused_remaining_sec;
  return Math.max(0, t.duration_sec - Math.floor((serverNowMs - new Date(t.started_at).getTime()) / 1000));
}

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880, 990].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.55);
    });
  } catch {
    /* audio not allowed yet */
  }
}

/** A Pomodoro timer shared by everyone in the squad, synced through Supabase Realtime. */
export function Pomodoro({ squadId, initial, compact }: { squadId: string; initial: Timer | null; compact?: boolean }) {
  const [timer, setTimer] = useState<Timer | null>(initial);
  const [offset, setOffset] = useState(0); // serverNow - clientNow, in ms
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const wasRunning = useRef(false);

  useEffect(() => {
    const supabase = getBrowserClient();
    const t0 = Date.now();
    supabase.rpc("server_now").then(({ data }) => {
      if (data) setOffset(new Date(data).getTime() - (t0 + Date.now()) / 2);
    });
    const unsubscribe = subscribeToRows(`timer:${squadId}`, "room_timers", `squad_id=eq.${squadId}`, setTimer, (status) => {
      // Catch up on a change made between the page render and the subscription going live.
      if (status === "SUBSCRIBED") {
        supabase
          .from("room_timers")
          .select("*")
          .eq("squad_id", squadId)
          .maybeSingle()
          .then(({ data }) => data && setTimer(data));
      }
    });
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      unsubscribe();
    };
  }, [squadId]);

  const left = remainingSec(timer, now + offset);
  const running = !!timer && timer.phase !== "idle" && timer.paused_remaining_sec === null && left > 0;
  const finished = !!timer && timer.phase !== "idle" && left === 0;

  useEffect(() => {
    if (wasRunning.current && finished) {
      chime();
      toast(timer?.phase === "focus" ? "🍅 Focus block done! Take a break." : "☕ Break's over. Back to it!");
    }
    wasRunning.current = running;
  }, [running, finished, timer?.phase]);

  async function act(action: "start" | "pause" | "resume" | "reset", phase?: "focus" | "break", minutes?: number) {
    setBusy(true);
    const { data, error } = await getBrowserClient().rpc("set_room_timer", {
      p_squad: squadId,
      p_action: action,
      p_phase: phase,
      p_duration_sec: minutes ? minutes * 60 : undefined,
    });
    setBusy(false);
    if (error) toast.error("Couldn't update the timer.");
    else if (data) setTimer(data);
  }

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const total = timer?.duration_sec ?? 1500;
  const progress = timer && timer.phase !== "idle" ? 1 - left / total : 0;
  const isBreak = timer?.phase === "break";

  return (
    <section className={cn("rounded-3xl border bg-card p-4", compact && "p-3")}>
      <div className="flex items-center gap-4">
        <div className="relative size-20 shrink-0">
          <svg viewBox="0 0 36 36" className="size-full -rotate-90" aria-hidden>
            <circle cx="18" cy="18" r="16" fill="none" stroke="var(--muted)" strokeWidth="3.5" />
            <circle
              cx="18"
              cy="18"
              r="16"
              fill="none"
              stroke={isBreak ? "var(--mint)" : "var(--flame)"}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={100.5}
              strokeDashoffset={100.5 * (1 - progress)}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-2xl">{isBreak ? "☕" : "🍅"}</span>
        </div>
        <div className="flex-1">
          <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
            Shared timer · {timer?.phase === "idle" || !timer ? "ready" : isBreak ? "break" : "focus"}
            {timer?.paused_remaining_sec != null && " · paused"}
          </p>
          <p className="text-4xl font-black tabular-nums" aria-live="off" suppressHydrationWarning>
            {mm}:{ss}
          </p>
        </div>
        <div className="flex gap-1">
          {running && (
            <button onClick={() => act("pause")} disabled={busy} aria-label="Pause" className="flex size-10 items-center justify-center rounded-full bg-muted">
              <PauseIcon className="size-5" />
            </button>
          )}
          {timer?.paused_remaining_sec != null && (
            <button onClick={() => act("resume")} disabled={busy} aria-label="Resume" className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <PlayIcon className="size-5" />
            </button>
          )}
          {timer && timer.phase !== "idle" && (
            <button onClick={() => act("reset")} disabled={busy} aria-label="Reset" className="flex size-10 items-center justify-center rounded-full bg-muted">
              <RotateCcwIcon className="size-5" />
            </button>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            disabled={busy}
            onClick={() => act("start", p.phase, p.minutes)}
            className={cn(
              "rounded-xl py-2 text-xs font-bold transition-transform active:scale-95",
              p.phase === "focus" ? "bg-flame/15 text-flame" : "bg-mint/20 text-success",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
    </section>
  );
}
