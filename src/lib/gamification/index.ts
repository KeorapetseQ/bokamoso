/**
 * XP, levels, badges and the weekly leaderboard. All pure and derived from daily activity.
 */
import { addDays, type ISODate } from "@/lib/dates";
import { isActiveDay, isGoalMet, totalMinutes, type DailyGoal, type DayActivity } from "@/lib/streaks";

export const XP = {
  perCheckin: 10,
  maxCheckinsPerDay: 5,
  /** 1 XP per 5 focused minutes, capped at 4 hours a day. */
  minutesPerPoint: 5,
  maxMinutesPerDay: 240,
  goalBonus: 20,
} as const;

export function dayXp(a: DayActivity | undefined, goal: DailyGoal): number {
  if (!a || !isActiveDay(a)) return 0;
  const fromCheckins = Math.min(a.checkins, XP.maxCheckinsPerDay) * XP.perCheckin;
  const fromMinutes = Math.floor(Math.min(totalMinutes(a), XP.maxMinutesPerDay) / XP.minutesPerPoint);
  return fromCheckins + fromMinutes + (isGoalMet(a, goal) ? XP.goalBonus : 0);
}

export function totalXp(days: Iterable<DayActivity>, goal: DailyGoal): number {
  let xp = 0;
  for (const d of days) xp += dayXp(d, goal);
  return xp;
}

/**
 * Level n starts at 50·n·(n−1) XP: L1 = 0, L2 = 100, L3 = 300, L4 = 600 …
 * Each level asks for 100 XP more than the last, so early levels come fast.
 */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelFromXp(xp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, xpIntoLevel: xp - floor, xpForNext: next - floor, progress: (xp - floor) / (next - floor) };
}

export const BADGES = [
  { id: "streak-7", days: 7, name: "Week Warrior", emoji: "🔥" },
  { id: "streak-30", days: 30, name: "Monthly Master", emoji: "🌟" },
  { id: "streak-100", days: 100, name: "Centurion", emoji: "🏆" },
] as const;

export type Badge = (typeof BADGES)[number];

/** Badges are permanent: they follow the longest streak ever reached. */
export function earnedBadges(longestStreak: number): Badge[] {
  return BADGES.filter((b) => longestStreak >= b.days);
}

export function nextBadge(longestStreak: number): Badge | undefined {
  return BADGES.find((b) => longestStreak < b.days);
}

// ---------------------------------------------------------------------------
// Weekly leaderboard
// ---------------------------------------------------------------------------

export interface MemberWeekInput {
  userId: string;
  goal: DailyGoal;
  days: DayActivity[];
}

export interface LeaderboardRow {
  userId: string;
  rank: number;
  xp: number;
  minutes: number;
  checkins: number;
  activeDays: number;
  goalDays: number;
}

/**
 * Ranks members for the 7 days starting at weekStart (inclusive). Ranked by XP, then
 * minutes. Ties share a rank (1, 1, 3).
 */
export function weeklyLeaderboard(members: MemberWeekInput[], weekStart: ISODate): LeaderboardRow[] {
  const weekEnd = addDays(weekStart, 6);
  const rows = members.map((m) => {
    const days = m.days.filter((d) => d.date >= weekStart && d.date <= weekEnd);
    return {
      userId: m.userId,
      rank: 0,
      xp: totalXp(days, m.goal),
      minutes: days.reduce((s, d) => s + totalMinutes(d), 0),
      checkins: days.reduce((s, d) => s + d.checkins, 0),
      activeDays: days.filter((d) => isActiveDay(d)).length,
      goalDays: days.filter((d) => isGoalMet(d, m.goal)).length,
    };
  });
  rows.sort((a, b) => b.xp - a.xp || b.minutes - a.minutes);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.xp === r.xp && prev.minutes === r.minutes ? prev.rank : i + 1;
  });
  return rows;
}
