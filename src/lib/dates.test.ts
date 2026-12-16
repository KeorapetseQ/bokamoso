import { describe, expect, it } from "vitest";
import { addDays, daysBetween, localDate, minutesUntilLocalMidnight, startOfWeek } from "./dates";

describe("date arithmetic", () => {
  it("crosses month, year and leap-day boundaries", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("is unaffected by DST changes", () => {
    // US DST started 2026-03-08, EU on 2026-03-29
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
  });

  it("finds the Monday of the week", () => {
    expect(startOfWeek("2026-12-16")).toBe("2026-12-14"); // Wednesday
    expect(startOfWeek("2026-12-14")).toBe("2026-12-14"); // Monday
    expect(startOfWeek("2026-12-20")).toBe("2026-12-14"); // Sunday
  });
});

describe("localDate across timezones", () => {
  const instant = new Date("2026-12-16T10:30:00Z");

  it("places one instant on different calendar days", () => {
    expect(localDate(instant, "UTC")).toBe("2026-12-16");
    expect(localDate(instant, "Pacific/Kiritimati")).toBe("2026-12-17"); // UTC+14
    expect(localDate(instant, "Pacific/Pago_Pago")).toBe("2026-12-15"); // UTC−11
  });

  it("handles the minutes just before and after local midnight", () => {
    // Johannesburg is UTC+2: 21:59Z = 23:59 local, 22:00Z = 00:00 next day
    expect(localDate(new Date("2026-12-16T21:59:00Z"), "Africa/Johannesburg")).toBe("2026-12-16");
    expect(localDate(new Date("2026-12-16T22:00:00Z"), "Africa/Johannesburg")).toBe("2026-12-17");
  });

  it("handles half- and quarter-hour offsets", () => {
    // India UTC+5:30, Nepal UTC+5:45
    expect(localDate(new Date("2026-12-16T18:29:00Z"), "Asia/Kolkata")).toBe("2026-12-16");
    expect(localDate(new Date("2026-12-16T18:30:00Z"), "Asia/Kolkata")).toBe("2026-12-17");
    expect(localDate(new Date("2026-12-16T18:14:00Z"), "Asia/Kathmandu")).toBe("2026-12-16");
    expect(localDate(new Date("2026-12-16T18:15:00Z"), "Asia/Kathmandu")).toBe("2026-12-17");
  });

  it("handles DST in New York", () => {
    // Winter EST (UTC−5) vs summer EDT (UTC−4)
    expect(localDate(new Date("2026-01-15T04:30:00Z"), "America/New_York")).toBe("2026-01-14");
    expect(localDate(new Date("2026-07-15T04:30:00Z"), "America/New_York")).toBe("2026-07-15");
  });

  it("counts minutes to local midnight", () => {
    expect(minutesUntilLocalMidnight(new Date("2026-12-16T20:00:00Z"), "Africa/Johannesburg")).toBe(120);
    expect(minutesUntilLocalMidnight(new Date("2026-12-16T00:00:00Z"), "UTC")).toBe(1440);
  });
});
