"use client";

import { useEffect, useRef, useState } from "react";
import { SendIcon } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/user-avatar";
import { getBrowserClient, subscribeToRows } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export interface ChatMessage {
  id: string;
  user_id: string;
  body: string;
  created_at: string;
  pending?: boolean;
}

type Member = { id: string; name: string; avatarUrl: string | null };

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatRoom({
  squadId,
  meId,
  members,
  initial,
}: {
  squadId: string;
  meId: string;
  members: Member[];
  initial: ChatMessage[];
}) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [live, setLive] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const people = new Map(members.map((m) => [m.id, m]));

  useEffect(() => {
    return subscribeToRows(
      `chat:${squadId}`,
      "messages",
      `squad_id=eq.${squadId}`,
      (msg) => setMessages((list) => (list.some((m) => m.id === msg.id) ? list : [...list, msg])),
      (status) => {
        setLive(status === "SUBSCRIBED");
        // Catch up on anything sent between the page render and the subscription going live.
        if (status === "SUBSCRIBED") {
          getBrowserClient()
            .from("messages")
            .select("id, user_id, body, created_at")
            .eq("squad_id", squadId)
            .order("created_at", { ascending: false })
            .limit(50)
            .then(({ data }) => {
              if (!data?.length) return;
              setMessages((list) => {
                const known = new Set(list.map((m) => m.id));
                const missed = data.filter((m) => !known.has(m.id));
                if (!missed.length) return list;
                return [...list, ...missed].sort((x, y) => x.created_at.localeCompare(y.created_at));
              });
            });
        }
      },
    );
  }, [squadId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    const id = crypto.randomUUID();
    setDraft("");
    setMessages((list) => [...list, { id, user_id: meId, body, created_at: new Date().toISOString(), pending: true }]);
    // The id is chosen here, so the realtime echo of this insert dedupes against the optimistic copy.
    const { error } = await getBrowserClient().from("messages").insert({ id, squad_id: squadId, body });
    if (error) {
      toast.error("Message not sent. Check your connection.");
      setMessages((list) => list.filter((m) => m.id !== id));
      setDraft(body);
      return;
    }
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, pending: false } : m)));
  }

  return (
    <div className="flex h-[calc(100dvh-15rem)] flex-col">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <span className={cn("size-2 rounded-full", live ? "bg-success" : "bg-muted-foreground/40")} />
        {live ? "Live" : "Connecting…"}
      </div>
      <ol className="flex-1 space-y-1 overflow-y-auto rounded-2xl border bg-card p-3" aria-live="polite">
        {messages.length === 0 && (
          <li className="py-10 text-center text-muted-foreground">Say hi to your squad 👋</li>
        )}
        {messages.map((m, i) => {
          const mine = m.user_id === meId;
          const author = people.get(m.user_id) ?? { id: m.user_id, name: "Former member", avatarUrl: null };
          const firstOfGroup = messages[i - 1]?.user_id !== m.user_id;
          return (
            <li key={m.id} className={cn("flex items-end gap-2", mine && "flex-row-reverse", firstOfGroup && "pt-2")}>
              {!mine && (
                <span className="w-7 shrink-0">
                  {firstOfGroup && <UserAvatar id={author.id} name={author.name} url={author.avatarUrl} className="size-7 text-[10px]" />}
                </span>
              )}
              <div className={cn("max-w-[78%]", mine && "text-right")}>
                {firstOfGroup && !mine && <p className="mb-0.5 ml-1 text-xs font-bold text-muted-foreground">{author.name}</p>}
                <p
                  className={cn(
                    "inline-block rounded-2xl px-3 py-2 text-left text-[15px] break-words whitespace-pre-wrap",
                    mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted",
                    m.pending && "opacity-60",
                  )}
                  title={timeLabel(m.created_at)}
                >
                  {m.body}
                </p>
              </div>
            </li>
          );
        })}
        <div ref={bottom} />
      </ol>
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={1000}
          placeholder="Message your squad…"
          aria-label="Message"
          className="h-12 min-w-0 flex-1 rounded-full border bg-card px-4 text-base"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform active:scale-90 disabled:opacity-50"
        >
          <SendIcon className="size-5" />
        </button>
      </form>
    </div>
  );
}
