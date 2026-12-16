import { describe, expect, it } from "vitest";
import { dayXp, earnedBadges, levelFromXp, nextBadge, totalXp, weeklyLeaderboard, xpForLevel } from "./index";

const minutesGoal = { type: "minutes" as const, target: 30 };
const day = (date: string, checkins: number, checkinMinutes: number, roomMinutes = 0) => ({
  date,
  checkins,
  checkinMinutes,
  roomMinutes,
});

describe("XP", () => {
  it("gives nothing for an inactive day", () => {
    expect(dayXp(undefined, minutesGoal)).toBe(0);
    expect(dayXp(day("2026-12-16", 0, 0, 5), minutesGoal)).toBe(0);
  });

  it("rewards check-ins, minutes and meeting the goal", () => {
    // 1 check-in (10) + 30 min (6) + goal (20)
    expect(dayXp(day("2026-12-16", 1, 30), minutesGoal)).toBe(36);
    // 1 check-in (10) + 20 min (4), goal missed
    expect(dayXp(day("2026-12-16", 1, 20), minutesGoal)).toBe(14);
  });

  it("caps check-ins and minutes per day", () => {
    expect(dayXp(day("2026-12-16", 50, 1000), minutesGoal)).toBe(50 + 48 + 20);
  });

  it("sums over days", () => {
    expect(totalXp([day("2026-12-15", 1, 30), day("2026-12-16", 1, 20)], minutesGoal)).toBe(50);
  });
});

describe("levels", () => {
  it("has increasing thresholds", () => {
    expect([1, 2, 3, 4].map(xpForLevel)).toEqual([0, 100, 300, 600]);
  });

  it("maps XP to level with progress", () => {
    expect(levelFromXp(0)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNext: 100 });
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    expect(levelFromXp(450)).toMatchObject({ level: 3, xpIntoLevel: 150, xpForNext: 300, progress: 0.5 });
  });
});

describe("badges", () => {
  it("unlocks at 7, 30 and 100 days of longest streak", () => {
    expect(earnedBadges(6)).toEqual([]);
    expect(earnedBadges(7).map((b) => b.days)).toEqual([7]);
    expect(earnedBadges(100).map((b) => b.days)).toEqual([7, 30, 100]);
    expect(nextBadge(12)?.days).toBe(30);
    expect(nextBadge(150)).toBeUndefined();
  });
});

describe("weekly leaderboard", () => {
  const weekStart = "2026-12-14";

  it("ranks by XP within the week only, with shared ranks for ties", () => {
    const rows = weeklyLeaderboard(
      [
        { userId: "a", goal: minutesGoal, days: [day("2026-12-14", 1, 30), day("2026-12-13", 5, 240)] },
        { userId: "b", goal: minutesGoal, days: [day("2026-12-14", 1, 30), day("2026-12-15", 1, 30)] },
        { userId: "c", goal: minutesGoal, days: [day("2026-12-14", 1, 30)] },
        { userId: "d", goal: minutesGoal, days: [] },
      ],
      weekStart,
    );
    expect(rows.map((r) => [r.userId, r.rank, r.xp])).toEqual([
      ["b", 1, 72],
      ["a", 2, 36],
      ["c", 2, 36],
      ["d", 4, 0],
    ]);
    expect(rows[0]).toMatchObject({ minutes: 60, checkins: 2, activeDays: 2, goalDays: 2 });
  });

  it("excludes days after the week ends", () => {
    const rows = weeklyLeaderboard([{ userId: "a", goal: minutesGoal, days: [day("2026-12-21", 1, 30)] }], weekStart);
    expect(rows[0].xp).toBe(0);
  });
});
