"use client";

import { useOptimistic, useState, useTransition } from "react";
import { MessageCircleIcon, SendIcon, SmilePlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { addComment, deleteComment, toggleReaction } from "@/app/(app)/squads/[id]/actions";
import { UserAvatar } from "@/components/user-avatar";
import type { FeedItem } from "@/lib/data/feed";
import { REACTIONS } from "@/lib/reactions";
import { formatMinutes, timeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";

type Reactions = FeedItem["reactions"];

function applyToggle(list: Reactions, emoji: string, on: boolean): Reactions {
  const existing = list.find((r) => r.emoji === emoji);
  if (on) {
    if (existing) return list.map((r) => (r.emoji === emoji ? { ...r, count: r.count + 1, mine: true } : r));
    return [...list, { emoji, count: 1, mine: true }];
  }
  return list
    .map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false } : r))
    .filter((r) => r.count > 0);
}

export function CheckinCard({ item, viewerId }: { item: FeedItem; viewerId: string }) {
  const [reactions, setReactions] = useState(item.reactions);
  const [optimistic, addOptimistic] = useOptimistic(reactions, (s, a: { emoji: string; on: boolean }) =>
    applyToggle(s, a.emoji, a.on),
  );
  const [, start] = useTransition();
  const [picker, setPicker] = useState(false);
  const [showComments, setShowComments] = useState(item.comments.length > 0 && item.comments.length <= 2);
  const [draft, setDraft] = useState("");
  const [posting, startPost] = useTransition();

  function react(emoji: string) {
    const on = !optimistic.find((r) => r.emoji === emoji)?.mine;
    setPicker(false);
    start(async () => {
      addOptimistic({ emoji, on });
      const res = await toggleReaction(item.id, emoji, on);
      if (res.error) toast.error(res.error);
      else setReactions((s) => applyToggle(s, emoji, on));
    });
  }

  function post(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    startPost(async () => {
      const res = await addComment(item.id, body);
      if (res.error) toast.error(res.error);
      else {
        setDraft("");
        setShowComments(true);
      }
    });
  }

  return (
    <article className="animate-float-up rounded-2xl border bg-card p-4">
      <header className="flex items-center gap-3">
        <UserAvatar id={item.author.id} name={item.author.name} url={item.author.avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">
            {item.author.id === viewerId ? "You" : item.author.name}
            <span className="font-normal text-muted-foreground"> studied </span>
            {item.subject}
          </p>
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            {timeAgo(item.createdAt)}
          </p>
        </div>
        {item.minutes > 0 && (
          <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-black text-accent-foreground">
            ⏱️ {formatMinutes(item.minutes)}
          </span>
        )}
      </header>

      {item.note && <p className="mt-3 text-[15px] whitespace-pre-line">{item.note}</p>}
      {item.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.photoUrl}
          alt={`Proof photo for ${item.subject}`}
          loading="lazy"
          decoding="async"
          className="mt-3 max-h-96 w-full rounded-xl bg-muted object-cover"
        />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {optimistic.map((r) => (
          <button
            key={r.emoji}
            onClick={() => react(r.emoji)}
            aria-pressed={r.mine}
            className={cn(
              "flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm font-bold transition-transform active:scale-90",
              r.mine ? "border-primary/50 bg-primary/10 text-primary" : "border-transparent bg-muted",
            )}
          >
            <span key={`${r.emoji}${r.count}`} className="animate-pop">
              {r.emoji}
            </span>
            {r.count}
          </button>
        ))}
        <div className="relative">
          <button
            onClick={() => setPicker((p) => !p)}
            aria-label="Add reaction"
            aria-expanded={picker}
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <SmilePlusIcon className="size-5" />
          </button>
          {picker && (
            <div className="absolute bottom-full left-0 z-10 mb-1 flex animate-pop gap-1 rounded-full border bg-popover p-1 shadow-lg">
              {REACTIONS.map((e) => (
                <button key={e} onClick={() => react(e)} className="size-9 rounded-full text-xl hover:bg-muted active:scale-90">
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          onClick={() => setShowComments((s) => !s)}
          className="ml-auto flex items-center gap-1 rounded-full px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-muted"
          aria-expanded={showComments}
          aria-label={item.comments.length ? `Comments (${item.comments.length})` : "Comments"}
        >
          <MessageCircleIcon className="size-4" />
          {item.comments.length || ""}
        </button>
      </div>

      {showComments && (
        <div className="mt-3 space-y-2 border-t pt-3">
          {item.comments.map((c) => (
            <div key={c.id} className="group flex gap-2">
              <UserAvatar id={c.author.id} name={c.author.name} url={c.author.avatarUrl} className="size-7 text-[10px]" />
              <div className="min-w-0 flex-1 rounded-xl bg-muted px-3 py-1.5">
                <p className="text-xs font-bold">
                  {c.author.name} <span className="font-normal text-muted-foreground" suppressHydrationWarning>
                    · {timeAgo(c.createdAt)}
                  </span>
                </p>
                <p className="text-sm break-words">{c.body}</p>
              </div>
              {c.author.id === viewerId && (
                <button
                  aria-label="Delete comment"
                  onClick={() => startPost(async () => void (await deleteComment(c.id)))}
                  className="self-center text-muted-foreground opacity-60 hover:opacity-100"
                >
                  <Trash2Icon className="size-4" />
                </button>
              )}
            </div>
          ))}
          <form onSubmit={post} className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={500}
              placeholder="Say something encouraging…"
              className="h-9 min-w-0 flex-1 rounded-full border bg-background px-3 text-sm"
            />
            <button
              type="submit"
              disabled={posting || !draft.trim()}
              aria-label="Post comment"
              className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
            >
              <SendIcon className="size-4" />
            </button>
          </form>
        </div>
      )}
    </article>
  );
}
