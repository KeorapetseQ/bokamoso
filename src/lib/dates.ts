/**
 * Calendar-date helpers. A "date" here is an ISO calendar day string (YYYY-MM-DD)
 * with no time or zone attached; arithmetic is done in UTC so DST never shifts it.
 */
export type ISODate = string;

const DAY_MS = 86_400_000;

function parse(d: ISODate): number {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

function format(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  return format(parse(d) + n * DAY_MS);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parse(b) - parse(a)) / DAY_MS);
}

export function monthKey(d: ISODate): string {
  return d.slice(0, 7);
}

/** Monday of the ISO week containing d. */
export function startOfWeek(d: ISODate): ISODate {
  const dow = new Date(parse(d)).getUTCDay(); // 0 = Sunday
  return addDays(d, -((dow + 6) % 7));
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string) {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

/** Wall-clock date and time of an instant in a timezone. */
export function zonedParts(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(
    partsFormatter(timeZone)
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}` as ISODate,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

/** The calendar date an instant falls on in a timezone. */
export function localDate(instant: Date, timeZone: string): ISODate {
  return zonedParts(instant, timeZone).date;
}

/** Minutes left until local midnight. DST-transition days are off by up to an hour, which is fine for warnings. */
export function minutesUntilLocalMidnight(instant: Date, timeZone: string): number {
  const { hour, minute } = zonedParts(instant, timeZone);
  return 24 * 60 - (hour * 60 + minute);
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
