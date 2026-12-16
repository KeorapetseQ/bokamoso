import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export interface PushPayload {
  title: string;
  body: string;
  /** Where tapping the notification goes. */
  url?: string;
  /** Notifications with the same tag replace each other instead of stacking. */
  tag?: string;
}

let configured: boolean | undefined;
function configure() {
  if (configured !== undefined) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  configured = Boolean(pub && priv);
  if (configured) setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:hello@example.com", pub!, priv!);
  return configured;
}

/**
 * Sends a notification to every device a user has subscribed. Expired subscriptions
 * (404/410) are cleaned up. Returns how many devices were reached. Never throws.
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<number> {
  if (!configure()) return 0;
  try {
    const admin = createAdminClient();
    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
    if (!subs?.length) return 0;

    const body = JSON.stringify(payload);
    const results = await Promise.allSettled(
      subs.map((s) =>
        sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: 60 * 60 * 6,
          urgency: "normal",
        }),
      ),
    );

    const dead = subs.filter((_, i) => {
      const r = results[i];
      return r.status === "rejected" && [404, 410].includes((r.reason as { statusCode?: number })?.statusCode ?? 0);
    });
    if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead.map((s) => s.id));

    return results.filter((r) => r.status === "fulfilled").length;
  } catch (e) {
    console.error("push failed", e);
    return 0;
  }
}
