"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { nudgeMember } from "./actions";

export function NudgeButton({
  squadId,
  userId,
  name,
  alreadyNudged,
}: {
  squadId: string;
  userId: string;
  name: string;
  alreadyNudged: boolean;
}) {
  const [sent, setSent] = useState(alreadyNudged);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={sent || pending}
      onClick={() =>
        start(async () => {
          const res = await nudgeMember(squadId, userId);
          if (res.error) toast.error(res.error);
          else {
            setSent(true);
            toast.success(`Nudged ${name} 👉`);
          }
        })
      }
      className={cn(
        "rounded-full px-2.5 py-1 text-xs font-bold transition-transform active:scale-90",
        sent ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary hover:bg-primary/25",
      )}
    >
      {sent ? "Nudged" : pending ? "…" : "👉 Nudge"}
    </button>
  );
}
