"use client";

import { useState, useTransition } from "react";
import { CheckIcon, CopyIcon, RefreshCwIcon, Share2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { regenerateInvite } from "../actions";

export function InviteCard({
  squadId,
  squadName,
  code,
  isOwner,
  highlight,
}: {
  squadId: string;
  squadName: string;
  code: string;
  isOwner: boolean;
  highlight?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`;

  const link = () => `${window.location.origin}/join/${code}`;

  async function share() {
    const text = `Join my study squad "${squadName}" on Bokamoso and let's keep our streak alive 🔥`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join my squad", text, url: link() });
        return;
      } catch {
        /* cancelled: fall back to copy */
      }
    }
    await copy();
  }

  async function copy() {
    await navigator.clipboard.writeText(link());
    setCopied(true);
    toast.success("Invite link copied");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section
      className={
        highlight
          ? "animate-pop rounded-3xl bg-gradient-to-br from-grape to-sky p-5 text-white shadow-lg"
          : "rounded-2xl border bg-card p-4"
      }
    >
      <h2 className="font-black">{highlight ? "🎉 Squad created! Now invite your crew" : "Invite friends"}</h2>
      <p className={highlight ? "mt-1 text-sm text-white/85" : "mt-1 text-sm text-muted-foreground"}>
        Share the link or the code. Up to 20 members.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <code
          className={
            "flex-1 rounded-xl px-3 py-2.5 text-center font-mono text-xl font-bold tracking-[0.2em] " +
            (highlight ? "bg-white/20" : "bg-muted")
          }
        >
          {pretty}
        </code>
        <Button size="icon-lg" variant={highlight ? "secondary" : "outline"} onClick={copy} aria-label="Copy invite link">
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </div>
      <div className="mt-3 flex gap-2">
        <Button onClick={share} className="h-11 flex-1 rounded-xl font-bold" variant={highlight ? "secondary" : "default"}>
          <Share2Icon /> Share invite link
        </Button>
        {isOwner && (
          <Button
            variant="ghost"
            className={highlight ? "h-11 text-white hover:bg-white/15 hover:text-white" : "h-11"}
            disabled={pending}
            aria-label="Make a new code (the old one stops working)"
            title="Make a new code (the old one stops working)"
            onClick={() =>
              start(async () => {
                const res = await regenerateInvite(squadId);
                if (res?.error) toast.error(res.error);
                else toast.success("New code created. The old one no longer works.");
              })
            }
          >
            <RefreshCwIcon className={pending ? "animate-spin" : ""} />
          </Button>
        )}
      </div>
    </section>
  );
}
