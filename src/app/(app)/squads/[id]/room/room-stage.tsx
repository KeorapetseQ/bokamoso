"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { BellRingIcon, CheckIcon, CopyIcon, ExternalLinkIcon, PencilIcon, PlusIcon, SquareIcon, VideoIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PushPrompt } from "@/components/push-prompt";
import type { Tables } from "@/lib/database.types";
import { NEW_MEET_URL } from "@/lib/meet";
import { getBrowserClient } from "@/lib/supabase/client";
import { announceMeetStart, setMeetUrl } from "../actions";
import { Pomodoro } from "./pomodoro";

const HEARTBEAT_MS = 60_000;

/**
 * Logs time in the room: starts a session when studying begins and extends it every minute
 * while this tab stays open. If a beat is refused (the tab slept > 3 min), a fresh session
 * starts, so gaps never count.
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
    // Record the last partial minute when the page is hidden (e.g. switching to the Meet tab) or closed.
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

function MeetLinkForm({
  squadId,
  current,
  onSaved,
  onCancel,
}: {
  squadId: string;
  current: string | null;
  onSaved: (url: string | null) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(current ?? "");
  const [pending, startTransition] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await setMeetUrl(squadId, value);
      if (res.error) return void toast.error(res.error);
      toast.success(res.url ? "Meet link saved for the whole squad 🎉" : "Meet link removed");
      onSaved(res.url ?? null);
    });
  }

  return (
    <form onSubmit={save} className="mt-4 space-y-3 rounded-2xl bg-white/15 p-4">
      <p className="text-sm font-bold">{current ? "Change the squad's Google Meet link" : "Set up your squad's Google Meet"}</p>
      <ol className="space-y-2 text-sm text-white/90">
        <li>
          1.{" "}
          <a href={NEW_MEET_URL} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">
            Create a new meeting
          </a>{" "}
          in Google Meet and copy its link.
        </li>
        <li>2. Paste it here. Everyone in the squad will use the same link.</li>
      </ol>
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="meet.google.com/abc-defg-hij"
        aria-label="Google Meet link"
        inputMode="url"
        autoComplete="off"
        className="h-11 rounded-xl border-white/40 bg-white font-mono text-base text-slate-900 placeholder:text-slate-400 dark:bg-white dark:text-slate-900"
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} variant="secondary" className="flex-1 rounded-full font-black">
          {pending ? "Saving…" : "Save link"}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} className="rounded-full text-white hover:bg-white/15 hover:text-white">
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function RoomStage({
  squadId,
  meetUrl: initialMeetUrl,
  timer,
  studyingNow,
}: {
  squadId: string;
  meetUrl: string | null;
  timer: Tables<"room_timers"> | null;
  studyingNow: { id: string; name: string }[];
}) {
  const [meetUrl, setMeetUrlState] = useState(initialMeetUrl);
  const [editing, setEditing] = useState(false);
  const [studying, setStudying] = useState(false);

  useRoomTime(squadId, studying);

  const others = studyingNow.map((p) => p.name.split(" ")[0]);
  const meetCode = meetUrl?.replace("https://meet.google.com/", "");
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    if (!meetUrl) return;
    try {
      await navigator.clipboard.writeText(meetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Long-press the code to copy it instead.");
    }
  }

  function startCall() {
    setStudying(true);
    // Fire and forget: the squad gets a push notification unless the call is already going.
    announceMeetStart(squadId).catch(() => {});
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-gradient-to-br from-grape to-sky p-5 text-white">
        <h2 className="flex items-center gap-2 text-xl font-black">
          <VideoIcon className="size-5" /> Study room
        </h2>
        <p className="mt-1 text-sm text-white/85">
          {others.length > 0
            ? `${others.join(", ")} ${others.length === 1 ? "is" : "are"} studying right now`
            : "Nobody's here yet. Start a session and your squad will see you're in."}
        </p>

        {!meetUrl || editing ? (
          <MeetLinkForm
            squadId={squadId}
            current={meetUrl}
            onSaved={(url) => {
              setMeetUrlState(url);
              setEditing(false);
            }}
            onCancel={meetUrl ? () => setEditing(false) : undefined}
          />
        ) : studying ? (
          <div className="mt-4 space-y-3">
            <p className="rounded-2xl bg-success/80 px-3 py-2 text-sm font-bold">
              ⏱️ Counting your study time. Keep this tab open while you&apos;re in the call.
            </p>
            <div className="flex gap-2">
              <Button asChild size="lg" variant="secondary" className="h-12 flex-1 rounded-full text-base font-black">
                <a href={meetUrl} target="_blank" rel="noopener noreferrer">
                  Back to Google Meet <ExternalLinkIcon />
                </a>
              </Button>
              <Button
                onClick={() => setStudying(false)}
                size="lg"
                variant="ghost"
                className="h-12 rounded-full bg-black/25 font-bold text-white hover:bg-black/35 hover:text-white"
              >
                <SquareIcon /> Stop
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <Button asChild size="lg" variant="secondary" className="h-12 w-full rounded-full text-base font-black">
              <a href={meetUrl} target="_blank" rel="noopener noreferrer" onClick={startCall}>
                Join on Google Meet <ExternalLinkIcon />
              </a>
            </Button>
            <button onClick={() => setStudying(true)} className="w-full text-center text-sm font-bold text-white/90 underline underline-offset-2">
              <PlusIcon className="mr-1 inline size-4" />
              Study here without a call
            </button>
            <p className="flex items-center justify-center gap-1 text-xs text-white/80">
              <BellRingIcon className="size-3.5" /> Your squad is alerted when you start the call.
            </p>
          </div>
        )}

        {meetUrl && !editing && (
          <div className="mt-3 rounded-2xl bg-black/20 px-3 py-2.5">
            <p className="text-xs font-bold text-white/80">Meeting code</p>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-lg font-black tracking-wide" title={meetUrl}>
                {meetCode}
              </span>
              <button
                onClick={copyLink}
                aria-label="Copy Meet link"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-bold hover:bg-white/30"
              >
                {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />} {copied ? "Copied" : "Copy"}
              </button>
              <button
                onClick={() => setEditing(true)}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-bold underline underline-offset-2"
              >
                <PencilIcon className="size-3" /> Change
              </button>
            </div>
          </div>
        )}
        <p className="mt-2 text-xs text-white/75">
          The call happens in Google Meet. Your time counts toward your daily goal and streak (10+ minutes) while this tab
          stays open. Free Google accounts end group calls after 60 minutes, so just rejoin the same link.
        </p>
      </section>
      <PushPrompt
        title="Know when your squad starts a call"
        body="Get a notification when someone starts the squad's Google Meet, even with Bokamoso closed. Reminders and nudges come too."
        dismissKey="bokamoso:push-prompt-room"
      />
      <Pomodoro squadId={squadId} initial={timer} />
    </div>
  );
}
