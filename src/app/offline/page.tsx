import type { Metadata } from "next";
import { Flame } from "@/components/flame";

export const metadata: Metadata = { title: "Offline" };

/** Static: cached by the service worker and shown when there's no connection. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex max-w-sm flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <Flame lit={false} className="size-20" />
      <h1 className="text-2xl font-black">You&apos;re offline</h1>
      <p className="text-muted-foreground">
        No signal right now. Your streak is safe. Reconnect and check in before midnight.
      </p>
    </main>
  );
}
