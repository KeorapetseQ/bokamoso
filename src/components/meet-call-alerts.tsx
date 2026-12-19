"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { toast } from "sonner";
import { MEET_CALL_EVENT, type MeetCallAlert, meetCallsTopic } from "@/lib/meet";
import { getBrowserClient } from "@/lib/supabase/client";

/**
 * Listens on every signed-in page for squadmates starting the squad's Google Meet and shows a
 * banner with a Join button. Works without notification permission; push covers closed apps.
 */
export function MeetCallAlerts() {
  const router = useRouter();

  useEffect(() => {
    const supabase = getBrowserClient();
    let channels: RealtimeChannel[] = [];
    let cancelled = false;

    (async () => {
      const { data } = await supabase.auth.getSession();
      const me = data.session?.user.id;
      if (!me || cancelled) return;
      const { data: rows } = await supabase.from("squad_members").select("squad_id").eq("user_id", me);
      if (cancelled) return;

      channels = (rows ?? []).map((r) =>
        supabase
          .channel(meetCallsTopic(r.squad_id))
          .on("broadcast", { event: MEET_CALL_EVENT }, ({ payload }) => {
            const call = payload as MeetCallAlert;
            if (call.starterId === me) return;
            const room = `/squads/${call.squadId}/room`;
            // Already in that room: refresh so "… is studying right now" updates too.
            if (window.location.pathname === room) router.refresh();
            toast(`🎥 ${call.starterName} started a study call`, {
              id: `meet-${call.squadId}`,
              description: `${call.squadName} is on Google Meet now.`,
              duration: 120_000,
              action: { label: "Join", onClick: () => router.push(room) },
            });
          })
          .subscribe(),
      );
    })();

    return () => {
      cancelled = true;
      channels.forEach((c) => supabase.removeChannel(c));
    };
  }, [router]);

  return null;
}
