"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confetti } from "@/components/celebration";
import { Flame } from "@/components/flame";
import { Button } from "@/components/ui/button";

const CHEERS = [
  "You showed up. That's the whole secret.",
  "Another brick in the wall of your future.",
  "Consistency beats intensity. Nice work!",
  "Your future self says thank you.",
  "The flame burns brighter!",
];

/** Full-screen "streak extended" moment after the first check-in of the day. */
export function CelebrationOverlay({
  streak,
  badge,
}: {
  streak: number;
  badge?: { name: string; emoji: string; days: number };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  if (!open) return null;

  function close() {
    setOpen(false);
    router.replace("/home", { scroll: false });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="celebrate-title"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/95 px-6 text-center backdrop-blur"
    >
      <Confetti pieces={160} />
      <div className="relative animate-pop">
        <div className="absolute inset-0 -z-10 scale-150 rounded-full bg-flame/30 blur-3xl" />
        <Flame className="size-36" />
      </div>
      <p id="celebrate-title" className="mt-4 animate-pop text-7xl font-black text-flame tabular-nums [animation-delay:150ms]">
        {streak}
      </p>
      <p className="text-2xl font-black">day streak!</p>
      {badge ? (
        <div className="mt-6 animate-pop rounded-2xl bg-gradient-to-br from-sun to-flame-2 px-5 py-3 font-black text-black/80 [animation-delay:400ms]">
          {badge.emoji} New badge: {badge.name}
        </div>
      ) : (
        <p className="mt-4 max-w-xs text-muted-foreground">{CHEERS[streak % CHEERS.length]}</p>
      )}
      <Button size="lg" onClick={close} className="mt-10 h-14 w-full max-w-xs rounded-2xl text-lg font-black">
        Keep going
      </Button>
    </div>
  );
}
