"use client";

import { useState, useSyncExternalStore } from "react";
import { BellRingIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";

const DISMISS_KEY = "bokamoso:push-prompt-dismissed";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type Support = "hidden" | "ask" | "ios-install";

function readSupport(dismissKey: string): Support {
  if (!env.vapidPublicKey || localStorage.getItem(dismissKey)) return "hidden";
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios && !standalone) return "ios-install"; // iOS only allows push for installed web apps
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "hidden";
  return Notification.permission === "default" ? "ask" : "hidden";
}

const noop = () => () => {};

/** Invites the user to allow notifications, for reminders, nudges and squad calls. */
export function PushPrompt({
  title = "Never lose a streak by accident",
  body = "Get your daily reminder and nudges from squadmates.",
  dismissKey = DISMISS_KEY,
}: {
  title?: string;
  body?: string;
  /** Where "dismissed" is remembered, so different prompts can be dismissed separately. */
  dismissKey?: string;
} = {}) {
  const initial = useSyncExternalStore(noop, () => readSupport(dismissKey), () => "hidden" as Support);
  const [override, setOverride] = useState<Support | null>(null);
  const [busy, setBusy] = useState(false);
  const support = override ?? initial;
  if (support === "hidden") return null;

  function dismiss() {
    localStorage.setItem(dismissKey, "1");
    setOverride("hidden");
  }

  async function enable() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast("No problem. You can turn notifications on later in your browser settings.");
        return dismiss();
      }
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(env.vapidPublicKey),
        }));
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) throw new Error(await res.text());
      toast.success("Notifications on! 🔔");
      setOverride("hidden");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't turn on notifications on this device.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="relative flex animate-float-up items-start gap-3 rounded-2xl border bg-card p-4">
      <BellRingIcon className="mt-0.5 size-6 shrink-0 text-primary" />
      <div className="flex-1">
        <p className="font-black">{title}</p>
        {support === "ask" ? (
          <>
            <p className="text-sm text-muted-foreground">{body}</p>
            <Button size="sm" className="mt-2 rounded-full font-bold" onClick={enable} disabled={busy}>
              {busy ? "Turning on…" : "Turn on notifications"}
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            On iPhone, tap <b>Share → Add to Home Screen</b>, open Bokamoso from there, and you can turn on notifications.
          </p>
        )}
      </div>
      <button onClick={dismiss} aria-label="Dismiss" className="text-muted-foreground">
        <XIcon className="size-4" />
      </button>
    </section>
  );
}
