import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { ISODate } from "@/lib/dates";
import type { DayActivity } from "@/lib/streaks";

type Client = SupabaseClient<Database>;

/** How far back streaks are computed. Streaks longer than this cap at the window. */
export const HISTORY_DAYS = 400;
const PAGE = 1000; // PostgREST's default max rows

/** Daily activity per user since a date, paging past the API row limit. RLS limits it to visible users. */
export async function fetchActivity(
  supabase: Client,
  userIds: string[],
  since: ISODate,
): Promise<Map<string, DayActivity[]>> {
  const byUser = new Map<string, DayActivity[]>(userIds.map((id) => [id, []]));
  if (userIds.length === 0) return byUser;

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("daily_activity")
      .select("user_id, local_date, checkins, checkin_minutes, room_minutes")
      .in("user_id", userIds)
      .gte("local_date", since)
      .order("user_id")
      .order("local_date")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data) {
      byUser.get(r.user_id)?.push({
        date: r.local_date,
        checkins: r.checkins,
        checkinMinutes: r.checkin_minutes,
        roomMinutes: r.room_minutes,
      });
    }
    if (data.length < PAGE) break;
  }
  return byUser;
}
