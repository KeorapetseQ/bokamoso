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
