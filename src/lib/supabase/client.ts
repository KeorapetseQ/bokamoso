"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { env } from "@/lib/env";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Browser Supabase client (singleton), used for realtime, uploads and room heartbeats. */
export function getBrowserClient() {
  client ??= createBrowserClient<Database>(env.supabaseUrl, env.supabaseKey);
  return client;
}

type Table = keyof Database["public"]["Tables"];

/**
 * Listens for inserted/updated rows of one table (filtered, e.g. "squad_id=eq.<id>").
 *
 * The session is read from cookies asynchronously, so a channel that joins straight away
 * goes in as "anon" and Realtime rejects the filter (anon can't read the table). Loading the
 * session and handing its token to Realtime first makes the join run as the signed-in user,
 * with their row-level security. Later token refreshes are forwarded by supabase-js itself.
 *
 * Returns an unsubscribe function, safe to call before the join has happened.
 */
export function subscribeToRows<T extends Table>(
  topic: string,
  table: T,
  filter: string,
  onRow: (row: Database["public"]["Tables"][T]["Row"]) => void,
  onStatus?: (status: string) => void,
): () => void {
  const supabase = getBrowserClient();
  let channel: RealtimeChannel | null = null;
  let cancelled = false;

  (async () => {
    const { data } = await supabase.auth.getSession();
    if (cancelled) return;
    await supabase.realtime.setAuth(data.session?.access_token ?? null);
    if (cancelled) return;
    channel = supabase
      .channel(topic)
      .on("postgres_changes", { event: "*", schema: "public", table, filter }, (payload) => {
        if (payload.eventType !== "DELETE") onRow(payload.new as Database["public"]["Tables"][T]["Row"]);
      })
      .subscribe((status) => onStatus?.(status));
  })();

  return () => {
    cancelled = true;
    if (channel) supabase.removeChannel(channel);
  };
}
