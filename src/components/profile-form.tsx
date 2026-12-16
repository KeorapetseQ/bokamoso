"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { CameraIcon } from "lucide-react";
import { toast } from "sonner";
import { saveProfile, type ProfileState } from "@/app/profile-actions";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Profile } from "@/lib/database.types";
import { resizeImage } from "@/lib/image";
import { getBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const MINUTE_PRESETS = [15, 30, 45, 60, 90, 120];
const TASK_PRESETS = [1, 2, 3, 5];

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="h-12 w-full rounded-xl text-base font-bold" disabled={pending}>
      {pending ? "Saving…" : label}
    </Button>
  );
}

const noopSubscribe = () => () => {};
const NO_ZONES: string[] = [];
let zoneList: string[] | undefined;
function browserZones() {
  zoneList ??= typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return zoneList;
}
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function ProfileForm({
  profile,
  mode,
  next,
}: {
  profile: Profile;
  mode: "onboarding" | "settings";
  next?: string;
}) {
  const [state, action] = useActionState<ProfileState, FormData>(saveProfile, undefined);
  const [goalType, setGoalType] = useState(profile.goal_type);
  const [goalTarget, setGoalTarget] = useState(profile.goal_target);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? "");
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState(profile.display_name);
  // New accounts default to the device's timezone; later edits keep what was saved.
  // (Read through useSyncExternalStore so server and client renders agree.)
  const detectedZone = useSyncExternalStore(noopSubscribe, browserZone, () => profile.timezone);
  const allZones = useSyncExternalStore(noopSubscribe, browserZones, () => NO_ZONES);
  const [pickedZone, setTimezone] = useState<string | null>(null);
  const timezone = pickedZone ?? (mode === "onboarding" ? detectedZone : profile.timezone);
  const zones = allZones.includes(timezone) ? allZones : [timezone, ...allZones];
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state?.ok) toast.success("Saved! ✨");
  }, [state]);

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const blob = await resizeImage(file, 256, 0.8);
      const supabase = getBrowserClient();
      const path = `${profile.id}/avatar-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      setAvatarUrl(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
    } catch {
      toast.error("Couldn't upload that photo.");
    } finally {
      setUploading(false);
    }
  }

  const presets = goalType === "minutes" ? MINUTE_PRESETS : TASK_PRESETS;

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="mode" value={mode} />
      {next && <input type="hidden" name="next" value={next} />}
      <input type="hidden" name="avatar_url" value={avatarUrl} />
      <input type="hidden" name="goal_type" value={goalType} />
      <input type="hidden" name="goal_target" value={goalTarget} />

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="relative rounded-full focus-visible:ring-3 focus-visible:ring-ring"
          aria-label="Change photo"
        >
          <UserAvatar name={name || "?"} id={profile.id} url={avatarUrl || null} className="size-20 text-2xl" />
          <span className="absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground">
            <CameraIcon className="size-4" />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onAvatar} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="display_name">Name</Label>
          <Input
            id="display_name"
            name="display_name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={50}
            className="h-11 rounded-xl"
          />
          {uploading && <p className="text-xs text-muted-foreground">Uploading photo…</p>}
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 font-bold">Daily goal</legend>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
          {(["minutes", "tasks"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setGoalType(t);
                setGoalTarget(t === "minutes" ? 30 : 3);
              }}
              className={cn(
                "rounded-lg py-2 text-sm font-bold transition-colors",
                goalType === t ? "bg-card shadow-sm" : "text-muted-foreground",
              )}
            >
              {t === "minutes" ? "⏱️ Minutes" : "✅ Tasks"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setGoalTarget(n)}
              className={cn(
                "rounded-full border-2 px-4 py-1.5 text-sm font-bold transition-all",
                goalTarget === n ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground",
              )}
            >
              {n} {goalType === "minutes" ? "min" : n === 1 ? "task" : "tasks"}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          {goalType === "minutes"
            ? "Time from check-ins and live study rooms both count."
            : "Each check-in counts as one task."}
        </p>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="timezone">Timezone</Label>
        <select
          id="timezone"
          name="timezone"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm"
        >
          {zones.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">Your day, and your streak, resets at midnight here.</p>
      </div>

      <div className="space-y-3 rounded-2xl border p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="reminder_enabled" className="font-bold">
              Daily reminder
            </Label>
            <p className="text-sm text-muted-foreground">A nudge if you haven&apos;t checked in yet.</p>
          </div>
          <Switch id="reminder_enabled" name="reminder_enabled" defaultChecked={profile.reminder_enabled} />
        </div>
        <Input
          type="time"
          name="reminder_time"
          defaultValue={profile.reminder_time.slice(0, 5)}
          required
          className="h-11 w-36 rounded-xl"
          aria-label="Reminder time"
        />
      </div>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {state.error}
        </p>
      )}
      <Submit label={mode === "onboarding" ? "Let's go! 🚀" : "Save changes"} />
    </form>
  );
}
