/** When to send scheduled notifications. Pure; time is passed in. */
import { addDays, startOfWeek, zonedParts, type ISODate } from "@/lib/dates";

export const WEEKLY_RECAP_HOUR = 9; // Monday 09:00 local

function minutesOfDay(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/**
 * A daily reminder is due once the user's local clock has passed their reminder time,
 * if they haven't been active today and haven't been reminded today. Because the cron
 * runs every few minutes, "passed" rather than "equals" makes it robust to late runs.
 */
export function isReminderDue(opts: {
  now: Date;
  timezone: string;
  reminderTime: string; // "HH:MM" or "HH:MM:SS"
  activeToday: (today: ISODate) => boolean;
  alreadySent: (today: ISODate) => boolean;
}): { due: boolean; today: ISODate } {
  const { date: today, hour, minute } = zonedParts(opts.now, opts.timezone);
  const due =
    hour * 60 + minute >= minutesOfDay(opts.reminderTime) && !opts.activeToday(today) && !opts.alreadySent(today);
  return { due, today };
}

/** The weekly recap goes out on Monday from 09:00 local, once per week (keyed by that Monday). */
export function isWeeklyRecapDue(opts: {
  now: Date;
  timezone: string;
  alreadySent: (monday: ISODate) => boolean;
}): { due: boolean; monday: ISODate; lastWeekStart: ISODate } {
  const { date, hour } = zonedParts(opts.now, opts.timezone);
  const monday = startOfWeek(date);
  const due = date === monday && hour >= WEEKLY_RECAP_HOUR && !opts.alreadySent(monday);
  return { due, monday, lastWeekStart: addDays(monday, -7) };
}
