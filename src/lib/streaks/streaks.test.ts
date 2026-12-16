import { describe, expect, it } from "vitest";
import { addDays, localDate, type ISODate } from "@/lib/dates";
import {
  computePersonalStreak,
  computeSquadStreak,
  goalProgress,
  isActiveDay,
  streakRisk,
  type SquadMemberDays,
} from "./index";

/** Consecutive dates from start, length n. */
function run(start: ISODate, n: number): ISODate[] {
  return Array.from({ length: n }, (_, i) => addDays(start, i));
}

describe("active days and goals", () => {
  it("counts a check-in or 10+ room minutes as active", () => {
    expect(isActiveDay({ checkins: 1, roomMinutes: 0 })).toBe(true);
    expect(isActiveDay({ checkins: 0, roomMinutes: 10 })).toBe(true);
    expect(isActiveDay({ checkins: 0, roomMinutes: 9 })).toBe(false);
    expect(isActiveDay(undefined)).toBe(false);
  });

  it("counts room time toward a minutes goal but not a tasks goal", () => {
    const day = { date: "2026-12-16", checkins: 1, checkinMinutes: 10, roomMinutes: 20 };
    expect(goalProgress(day, { type: "minutes", target: 30 })).toBe(1);
    expect(goalProgress(day, { type: "tasks", target: 3 })).toBeCloseTo(1 / 3);
    expect(goalProgress(day, { type: "minutes", target: 60 })).toBe(0.5);
  });
});

describe("personal streak", () => {
  const today = "2026-12-16";

  it("is zero with no activity", () => {
    const s = computePersonalStreak([], today);
    expect(s.current).toBe(0);
    expect(s.longest).toBe(0);
    expect(s.freezesLeft).toBe(2);
    expect(s.recent.at(-1)).toEqual({ date: today, status: "pending" });
  });

  it("counts consecutive days including today", () => {
    const s = computePersonalStreak(run("2026-12-12", 5), today);
    expect(s.current).toBe(5);
    expect(s.todayActive).toBe(true);
  });

  it("does not break a streak just because today isn't done yet", () => {
    const s = computePersonalStreak(run("2026-12-11", 5), today); // 11..15
    expect(s.current).toBe(5);
    expect(s.todayActive).toBe(false);
    expect(s.freezesUsedThisMonth).toBe(0);
  });

  it("spends a freeze on a missed day; the frozen day doesn't add", () => {
    const dates = [...run("2026-12-10", 3), ...run("2026-12-14", 3)]; // miss the 13th
    const s = computePersonalStreak(dates, today);
    expect(s.current).toBe(6);
    expect(s.frozenDates).toEqual(["2026-12-13"]);
    expect(s.freezesUsedThisMonth).toBe(1);
    expect(s.freezesLeft).toBe(1);
    expect(s.recent.find((r) => r.date === "2026-12-13")?.status).toBe("frozen");
  });

  it("survives a two-day gap with both freezes", () => {
    const dates = [...run("2026-12-08", 5), ...run("2026-12-15", 2)]; // miss 13th, 14th
    const s = computePersonalStreak(dates, today);
    expect(s.current).toBe(7);
    expect(s.freezesLeft).toBe(0);
  });

  it("breaks on a third miss in the same month", () => {
    const dates = [...run("2026-12-01", 3), ...run("2026-12-05", 3), ...run("2026-12-09", 3), ...run("2026-12-13", 4)];
    // misses on 4th, 8th (frozen), 12th (no freezes left → break)
    const s = computePersonalStreak(dates, today);
    expect(s.frozenDates).toEqual(["2026-12-04", "2026-12-08"]);
    expect(s.recent.find((r) => r.date === "2026-12-12")?.status).toBe("missed");
    expect(s.current).toBe(4);
    expect(s.longest).toBe(9);
  });

  it("breaks when a gap is longer than the freezes left", () => {
    const dates = [...run("2026-12-01", 5), ...run("2026-12-09", 8)]; // miss 6,7,8
    const s = computePersonalStreak(dates, today);
    expect(s.current).toBe(8);
    expect(s.longest).toBe(8);
    expect(s.frozenDates).toEqual(["2026-12-06", "2026-12-07"]);
  });

  it("gives fresh freezes each calendar month", () => {
    // Nov: miss 28 and 29 (both Nov freezes). Dec: miss 2nd (a Dec freeze).
    const dates = [...run("2026-11-20", 8), ...run("2026-11-30", 2), ...run("2026-12-03", 14)];
    const s = computePersonalStreak(dates, today);
    expect(s.frozenDates).toEqual(["2026-11-28", "2026-11-29", "2026-12-02"]);
    expect(s.current).toBe(8 + 2 + 14);
    expect(s.freezesUsedThisMonth).toBe(1);
  });

  it("uses the month of the missed day, across a month boundary", () => {
    // miss Nov 30 and Dec 1: one freeze from each month
    const dates = [...run("2026-11-25", 5), ...run("2026-12-02", 15)];
    const s = computePersonalStreak(dates, today);
    expect(s.frozenDates).toEqual(["2026-11-30", "2026-12-01"]);
    expect(s.freezesUsedThisMonth).toBe(1);
    expect(s.current).toBe(20);
  });

  it("stops spending freezes once the streak has broken", () => {
    const s = computePersonalStreak(["2026-12-01", "2026-12-16"], today);
    // Dec 2 and 3 are frozen, then Dec 4 breaks; the rest of the gap uses nothing
    expect(s.frozenDates).toEqual(["2026-12-02", "2026-12-03"]);
    expect(s.current).toBe(1);
  });

  it("ignores dates in the future and duplicates", () => {
    const s = computePersonalStreak(["2026-12-15", "2026-12-15", "2026-12-16", "2026-12-17"], today);
    expect(s.current).toBe(2);
  });

  it("reports 14 days of history ending today", () => {
    const s = computePersonalStreak(run("2026-12-12", 4), today);
    expect(s.recent).toHaveLength(14);
    expect(s.recent[0].date).toBe("2026-12-03");
    expect(s.recent.at(-1)).toEqual({ date: today, status: "pending" });
  });

  it("works for a user whose 'today' differs from UTC (Kiritimati, UTC+14)", () => {
    const now = new Date("2026-12-16T12:00:00Z"); // already the 17th in Kiritimati
    const tzToday = localDate(now, "Pacific/Kiritimati");
    expect(tzToday).toBe("2026-12-17");
    const s = computePersonalStreak(run("2026-12-13", 4), tzToday); // 13..16
    expect(s.current).toBe(4);
    expect(s.todayActive).toBe(false);
  });
});

describe("streak risk warning", () => {
  const tz = "Africa/Johannesburg"; // UTC+2
  const alive = { current: 5, todayActive: false, freezesLeft: 1 };

  it("is safe once today is done", () => {
    expect(streakRisk({ ...alive, todayActive: true }, new Date("2026-12-16T21:00:00Z"), tz)).toEqual({ level: "safe" });
  });

  it("has nothing to lose with no streak", () => {
    expect(streakRisk({ ...alive, current: 0 }, new Date("2026-12-16T21:00:00Z"), tz).level).toBe("none");
  });

  it("is pending in the morning and at risk in the last 6 hours", () => {
    expect(streakRisk(alive, new Date("2026-12-16T07:00:00Z"), tz).level).toBe("pending"); // 09:00 local
    const r = streakRisk(alive, new Date("2026-12-16T16:00:00Z"), tz); // 18:00 local
    expect(r).toEqual({ level: "at_risk", minutesLeft: 360, freezeWillSave: true });
  });

  it("says whether a freeze will save it", () => {
    const r = streakRisk({ ...alive, freezesLeft: 0 }, new Date("2026-12-16T21:30:00Z"), tz);
    expect(r).toMatchObject({ level: "at_risk", minutesLeft: 30, freezeWillSave: false });
  });

  it("uses the user's own clock: 18:00 UTC is fine in Los Angeles, urgent in Nairobi", () => {
    const now = new Date("2026-12-16T18:00:00Z");
    expect(streakRisk(alive, now, "America/Los_Angeles").level).toBe("pending"); // 10:00
    expect(streakRisk(alive, now, "Africa/Nairobi").level).toBe("at_risk"); // 21:00
  });
});

describe("squad streak", () => {
  function member(id: string, active: ISODate[], opts: Partial<SquadMemberDays> = {}): SquadMemberDays {
    return {
      userId: id,
      joinedDate: "2026-12-01",
      today: "2026-12-16",
      activeDates: new Set(active),
      frozenDates: new Set(),
      ...opts,
    };
  }

  it("grows only on days when everyone is active", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-10", 7)),
      member("b", run("2026-12-12", 5)),
    ]);
    expect(s.current).toBe(5); // 12..16
    expect(s.todayComplete).toBe(true);
    expect(s.waitingOn).toEqual([]);
  });

  it("is pending (not broken) while someone hasn't checked in today", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-10", 7)),
      member("b", run("2026-12-10", 6)), // not today
    ]);
    expect(s.current).toBe(6);
    expect(s.todayComplete).toBe(false);
    expect(s.waitingOn).toEqual(["b"]);
  });

  it("breaks when a member misses a day without a freeze", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-10", 7)),
      member("b", [...run("2026-12-10", 3), ...run("2026-12-14", 3)]), // misses 13th
    ]);
    expect(s.recent.find((r) => r.date === "2026-12-13")?.status).toBe("broken");
    expect(s.current).toBe(3);
    expect(s.longest).toBe(3);
  });

  it("holds when the missing member used a freeze that day", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-10", 7)),
      member("b", [...run("2026-12-10", 3), ...run("2026-12-14", 3)], { frozenDates: new Set(["2026-12-13"]) }),
    ]);
    expect(s.recent.find((r) => r.date === "2026-12-13")?.status).toBe("frozen");
    expect(s.current).toBe(6);
  });

  it("does not require members before they joined", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-05", 12)),
      member("b", run("2026-12-12", 5), { joinedDate: "2026-12-12" }),
    ]);
    expect(s.current).toBe(12);
  });

  it("doesn't let a late-night joiner break the streak on their joining day", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-05", 12)),
      member("b", run("2026-12-14", 3), { joinedDate: "2026-12-13" }), // joined 13th, inactive that day
    ]);
    expect(s.recent.find((r) => r.date === "2026-12-13")?.status).toBe("complete");
    expect(s.current).toBe(12);
  });

  it("doesn't wait on someone who joined today", () => {
    const s = computeSquadStreak([
      member("a", run("2026-12-10", 7)),
      member("new", [], { joinedDate: "2026-12-16" }),
    ]);
    expect(s.todayComplete).toBe(true);
    expect(s.waitingOn).toEqual([]);
  });

  it("only finalises a date once the member furthest behind has moved past it", () => {
    // At 2026-12-16T12:00Z it's already the 17th in Kiritimati but still the 16th in Pago Pago.
    const now = new Date("2026-12-16T12:00:00Z");
    const ahead = member("kiri", run("2026-12-10", 8), { today: localDate(now, "Pacific/Kiritimati") }); // includes 17th
    const behind = member("pago", run("2026-12-10", 6), { today: localDate(now, "Pacific/Pago_Pago") }); // up to 15th
    const s = computeSquadStreak([ahead, behind]);
    expect(s.today).toBe("2026-12-16"); // the laggard's day
    expect(s.current).toBe(6); // 10..15, 16 still pending for pago
    expect(s.todayComplete).toBe(false);
    expect(s.waitingOn).toEqual(["pago"]);
  });

  it("works for a solo squad", () => {
    expect(computeSquadStreak([member("a", run("2026-12-14", 3))]).current).toBe(3);
  });

  it("handles an empty squad", () => {
    expect(computeSquadStreak([]).current).toBe(0);
  });
});
