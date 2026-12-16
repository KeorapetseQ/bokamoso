"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { createSquad, joinSquad, type FormState } from "./actions";

const EMOJIS = ["📚", "🦉", "🚀", "🧠", "💻", "🧪", "🎨", "⚡", "🌱", "🏀", "🎧", "🦁"];

function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="h-12 w-full rounded-xl text-base font-bold" disabled={pending}>
      {pending ? "One moment…" : children}
    </Button>
  );
}

function ErrorText({ state }: { state: FormState }) {
  return state?.error ? (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
      {state.error}
    </p>
  ) : null;
}

export function CreateSquadForm() {
  const [state, action] = useActionState(createSquad, undefined);
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="emoji" value={emoji} />
      <div className="flex justify-center">
        <span className="flex size-24 animate-pop items-center justify-center rounded-3xl bg-secondary text-6xl" key={emoji}>
          {emoji}
        </span>
      </div>
      <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Squad emoji">
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            role="radio"
            aria-checked={emoji === e}
            onClick={() => setEmoji(e)}
            className={cn(
              "flex aspect-square items-center justify-center rounded-xl border-2 text-2xl transition-transform active:scale-90",
              emoji === e ? "border-primary bg-primary/10" : "border-transparent bg-muted",
            )}
          >
            {e}
          </button>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="name">Squad name</Label>
        <Input id="name" name="name" required minLength={2} maxLength={40} placeholder="e.g. Night Owls" className="h-12 rounded-xl" />
      </div>
      <ErrorText state={state} />
      <Submit>Create squad</Submit>
    </form>
  );
}

export function JoinSquadForm({ defaultCode = "" }: { defaultCode?: string }) {
  const [state, action] = useActionState(joinSquad, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="code">Invite code</Label>
        <Input
          id="code"
          name="code"
          defaultValue={defaultCode}
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          placeholder="ABCD2345"
          className="h-14 rounded-xl text-center font-mono text-2xl tracking-[0.3em] uppercase"
        />
      </div>
      <ErrorText state={state} />
      <Submit>Join squad</Submit>
    </form>
  );
}
