"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ImagePlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { resizeImage } from "@/lib/image";
import { getBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { createCheckin, type CheckinState } from "./actions";

const MINUTES = [15, 25, 30, 45, 60, 90, 120];

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      size="lg"
      disabled={pending || disabled}
      className="h-14 w-full rounded-2xl bg-gradient-to-r from-flame to-flame-2 text-lg font-black text-white shadow-lg shadow-flame/30"
    >
      {pending ? "Saving…" : "Check in 🔥"}
    </Button>
  );
}

export function CheckinForm({ userId, recentSubjects }: { userId: string; recentSubjects: string[] }) {
  const [state, action] = useActionState<CheckinState, FormData>(createCheckin, undefined);
  const [subject, setSubject] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [photo, setPhoto] = useState<{ path: string; preview: string; kb: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const blob = await resizeImage(file, 1280, 0.7);
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await getBrowserClient().storage.from("proofs").upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      setPhoto({ path, preview: URL.createObjectURL(blob), kb: Math.round(blob.size / 1024) });
    } catch {
      toast.error("Couldn't upload that photo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="photo_path" value={photo?.path ?? ""} />
      <input type="hidden" name="minutes" value={minutes} />

      <div className="space-y-2">
        <Label htmlFor="subject" className="text-base font-bold">
          What did you study?
        </Label>
        <Input
          id="subject"
          name="subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
          maxLength={80}
          placeholder="e.g. Organic chemistry, chapter 4"
          className="h-12 rounded-xl text-base"
        />
        {recentSubjects.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {recentSubjects.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSubject(s)}
                className="rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-secondary-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-base font-bold">How long?</legend>
        <div className="flex flex-wrap gap-2">
          {MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMinutes(m)}
              className={cn(
                "rounded-full border-2 px-4 py-2 text-sm font-bold transition-all active:scale-95",
                minutes === m ? "border-primary bg-primary text-primary-foreground" : "border-border",
              )}
            >
              {m < 60 ? `${m}m` : `${m / 60}h`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={720}
            value={minutes}
            onChange={(e) => setMinutes(Math.max(0, Math.min(720, Number(e.target.value) || 0)))}
            className="h-11 w-24 rounded-xl text-center text-base font-bold"
            aria-label="Minutes"
          />
          <span className="text-sm text-muted-foreground">minutes</span>
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="note" className="text-base font-bold">
          Note <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="note"
          name="note"
          maxLength={500}
          rows={3}
          placeholder="What clicked today? What was hard?"
          className="rounded-xl text-base"
        />
      </div>

      <div className="space-y-2">
        <p className="text-base font-bold">
          Proof photo <span className="font-normal text-muted-foreground">(optional)</span>
        </p>
        {photo ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.preview} alt="Your proof photo" className="max-h-64 w-full rounded-xl object-cover" />
            <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">
              {photo.kb} KB
            </span>
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label="Remove photo"
              className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-black/60 text-white"
            >
              <XIcon className="size-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-muted-foreground hover:bg-muted"
          >
            <ImagePlusIcon className="size-6" />
            <span className="text-sm font-semibold">{uploading ? "Compressing & uploading…" : "Add notes, whiteboard, screen…"}</span>
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
      </div>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {state.error}
        </p>
      )}
      <Submit disabled={uploading} />
    </form>
  );
}
