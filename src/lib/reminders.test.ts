import { describe, expect, it } from "vitest";
import { isReminderDue, isWeeklyRecapDue } from "./reminders";

const never = () => false;

describe("daily reminder", () => {
  const base = { timezone: "Africa/Johannesburg", reminderTime: "19:00:00", activeToday: never, alreadySent: never };

  it("waits until the reminder time on the user's clock", () => {
    expect(isReminderDue({ ...base, now: new Date("2026-12-16T16:59:00Z") }).due).toBe(false); // 18:59
    expect(isReminderDue({ ...base, now: new Date("2026-12-16T17:00:00Z") })).toEqual({ due: true, today: "2026-12-16" });
  });

  it("still fires if the cron runs late", () => {
    expect(isReminderDue({ ...base, now: new Date("2026-12-16T20:30:00Z") }).due).toBe(true); // 22:30
  });

  it("skips users who already checked in or were already reminded", () => {
    const now = new Date("2026-12-16T18:00:00Z");
    expect(isReminderDue({ ...base, now, activeToday: (d) => d === "2026-12-16" }).due).toBe(false);
    expect(isReminderDue({ ...base, now, alreadySent: (d) => d === "2026-12-16" }).due).toBe(false);
  });

  it("uses the user's own date, not the server's", () => {
    // 2026-12-16 23:30 UTC is already the 17th, 12:30 in Auckland (UTC+13 in summer)
    const r = isReminderDue({ ...base, timezone: "Pacific/Auckland", reminderTime: "08:00", now: new Date("2026-12-16T23:30:00Z") });
    expect(r).toEqual({ due: true, today: "2026-12-17" });
  });

  it("resets at local midnight", () => {
    // 22:30 UTC = 00:30 on the 17th in Johannesburg: yesterday's reminder doesn't count, but 00:30 < 19:00
    const r = isReminderDue({ ...base, now: new Date("2026-12-16T22:30:00Z"), alreadySent: (d) => d === "2026-12-16" });
    expect(r).toEqual({ due: false, today: "2026-12-17" });
  });
});

describe("weekly recap", () => {
  it("is due on Monday from 09:00 local, once", () => {
    const tz = "Africa/Johannesburg";
    // 2026-12-14 is a Monday
    expect(isWeeklyRecapDue({ now: new Date("2026-12-14T06:59:00Z"), timezone: tz, alreadySent: never }).due).toBe(false);
    expect(isWeeklyRecapDue({ now: new Date("2026-12-14T07:00:00Z"), timezone: tz, alreadySent: never })).toEqual({
      due: true,
      monday: "2026-12-14",
      lastWeekStart: "2026-12-07",
    });
    expect(isWeeklyRecapDue({ now: new Date("2026-12-14T08:00:00Z"), timezone: tz, alreadySent: (d) => d === "2026-12-14" }).due).toBe(false);
    expect(isWeeklyRecapDue({ now: new Date("2026-12-15T08:00:00Z"), timezone: tz, alreadySent: never }).due).toBe(false);
  });
});
