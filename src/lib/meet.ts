/** Where to send someone who needs a fresh Google Meet (creates one when signed in to Google). */
export const NEW_MEET_URL = "https://meet.google.com/new";

/**
 * Turns whatever someone pasted into a clean Google Meet link, or null if it isn't one.
 * Accepts "abc-defg-hij", "meet.google.com/abc-defg-hij" and full links with ?authuser=… etc.
 * The result always matches the database check: https://meet.google.com/<lowercase code>.
 */
export function normalizeMeetUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  // A bare meeting code like "abc-defg-hij".
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(raw)) return `https://meet.google.com/${raw.toLowerCase()}`;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.hostname.toLowerCase() !== "meet.google.com") return null;

  const code = url.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (!/^[a-z0-9-]{3,64}$/.test(code) || code === "new" || code === "landing") return null;
  return `https://meet.google.com/${code}`;
}

/** Someone rejoining within this many minutes doesn't notify the squad again. */
export const MEET_ANNOUNCE_COOLDOWN_MIN = 30;
/** A session seen within this many minutes is still in the room (matches the heartbeat cut-off). */
const ACTIVE_MIN = 3;
/** My own session this new is the one being started right now, whichever request landed first. */
const JUST_STARTED_MS = 20_000;

export interface RoomSessionTimes {
  user_id: string;
  joined_at: string;
  last_seen_at: string;
}

/**
 * Should starting a Google Meet notify the rest of the squad? Yes, unless someone else is
 * already in the room (the call is already going, and whoever started it already notified
 * everyone) or this person started a session in the last 30 minutes (a rejoin, not a new call).
 */
export function shouldAnnounceMeet({ sessions, me, now }: { sessions: RoomSessionTimes[]; me: string; now: Date }): boolean {
  const t = now.getTime();
  for (const s of sessions) {
    const joined = Date.parse(s.joined_at);
    if (s.user_id === me) {
      // My own brand-new session is this very start; an older one means I'm rejoining.
      if (t - joined >= JUST_STARTED_MS && t - joined < MEET_ANNOUNCE_COOLDOWN_MIN * 60_000) return false;
    } else if (t - Date.parse(s.last_seen_at) < ACTIVE_MIN * 60_000) {
      return false;
    }
  }
  return true;
}

/** Realtime broadcast sent to a squad when someone starts its Google Meet. */
export const MEET_CALL_EVENT = "call-started";
export const meetCallsTopic = (squadId: string) => `meet-calls:${squadId}`;
export interface MeetCallAlert {
  squadId: string;
  squadName: string;
  starterId: string;
  starterName: string;
}
