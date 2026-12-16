/**
 * Streak engine: pure functions with no I/O.
 *
 * Rules
 * - A day counts as "active" with at least one check-in, or with
 *   ROOM_MINUTES_FOR_ACTIVE_DAY minutes in a live room.
 * - Personal days use the person's own calendar (`local_date` in the DB).
 * - Missed past days automatically use a freeze while the streak is alive,
 *   up to FREEZES_PER_MONTH per calendar month. A frozen day keeps the streak
 *   but doesn't add to it.
 * - Today is never "missed": until it ends it is pending.
 * - A squad day grows the squad streak only when every required member was active.
 *   If anyone missed it, the day is held when each missing member froze it, and
 *   the streak breaks otherwise. Each member is judged on their own calendar date,
 *   and the squad only finalises a date once the member furthest behind has
 *   moved past it.
 */
import { addDays, minutesUntilLocalMidnight, monthKey, type ISODate } from "@/lib/dates";

export const FREEZES_PER_MONTH = 2;
export const ROOM_MINUTES_FOR_ACTIVE_DAY = 10;
/** Show the "streak about to break" warning in the last N hours of the day. */
export const AT_RISK_HOURS = 6;

export interface DayActivity {
  date: ISODate;
  checkins: number;
  /** Minutes logged in check-ins. */
  checkinMinutes: number;
  /** Minutes spent in live rooms. */
  roomMinutes: number;
}

export type DailyGoal = { type: "minutes" | "tasks"; target: number };

export function isActiveDay(a: Pick<DayActivity, "checkins" | "roomMinutes"> | undefined): boolean {
  return !!a && (a.checkins > 0 || a.roomMinutes >= ROOM_MINUTES_FOR_ACTIVE_DAY);
}

export function totalMinutes(a: DayActivity | undefined): number {
  return a ? a.checkinMinutes + a.roomMinutes : 0;
}

/** Progress towards the daily goal, 0..1. Room time counts as minutes, check-ins as tasks. */
export function goalProgress(a: DayActivity | undefined, goal: DailyGoal): number {
  const done = goal.type === "minutes" ? totalMinutes(a) : (a?.checkins ?? 0);
  return Math.min(1, done / goal.target);
}

export function isGoalMet(a: DayActivity | undefined, goal: DailyGoal): boolean {
  return goalProgress(a, goal) >= 1;
}

// ---------------------------------------------------------------------------
// Personal streak
// ---------------------------------------------------------------------------

export type DayStatus = "active" | "frozen" | "missed" | "pending" | "none";

export interface PersonalStreak {
  /** Streak length including today if today is already active. */
  current: number;
  longest: number;
  todayActive: boolean;
  freezesUsedThisMonth: number;
  freezesLeft: number;
  /** Every past date on which a freeze was spent. */
  frozenDates: ISODate[];
  /** Status of each of the last `historyDays` days, oldest first, ending today. */
  recent: { date: ISODate; status: DayStatus }[];
}

export function computePersonalStreak(
  activeDates: Iterable<ISODate>,
  today: ISODate,
  { freezesPerMonth = FREEZES_PER_MONTH, historyDays = 14 } = {},
): PersonalStreak {
  const active = new Set<ISODate>();
  for (const d of activeDates) if (d <= today) active.add(d);

  const statuses = new Map<ISODate, DayStatus>();
  const freezesUsed = new Map<string, number>();
  const frozenDates: ISODate[] = [];
  let streak = 0;
  let longest = 0;

  const first = [...active].sort()[0];
  if (first) {
    for (let d = first; d < today; d = addDays(d, 1)) {
      if (active.has(d)) {
        streak += 1;
        statuses.set(d, "active");
      } else {
        const month = monthKey(d);
        const used = freezesUsed.get(month) ?? 0;
        if (streak > 0 && used < freezesPerMonth) {
          freezesUsed.set(month, used + 1);
          frozenDates.push(d);
          statuses.set(d, "frozen");
        } else {
          streak = 0;
          statuses.set(d, "missed");
        }
      }
      longest = Math.max(longest, streak);
    }
  }

  const todayActive = active.has(today);
  if (todayActive) streak += 1;
  statuses.set(today, todayActive ? "active" : "pending");
  longest = Math.max(longest, streak);

  const usedThisMonth = freezesUsed.get(monthKey(today)) ?? 0;
  const recent = [];
  for (let i = historyDays - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    recent.push({ date, status: statuses.get(date) ?? "none" });
  }

  return {
    current: streak,
    longest,
    todayActive,
    freezesUsedThisMonth: usedThisMonth,
    freezesLeft: Math.max(0, freezesPerMonth - usedThisMonth),
    frozenDates,
    recent,
  };
}

// ---------------------------------------------------------------------------
// "About to break" warning
// ---------------------------------------------------------------------------

export type StreakRisk =
  | { level: "safe" }
  | { level: "none" } // no streak to lose
  | { level: "pending"; minutesLeft: number; freezeWillSave: boolean }
  | { level: "at_risk"; minutesLeft: number; freezeWillSave: boolean };

export function streakRisk(
  streak: Pick<PersonalStreak, "current" | "todayActive" | "freezesLeft">,
  now: Date,
  timeZone: string,
): StreakRisk {
  if (streak.todayActive) return { level: "safe" };
  if (streak.current === 0) return { level: "none" };
  const minutesLeft = minutesUntilLocalMidnight(now, timeZone);
  const freezeWillSave = streak.freezesLeft > 0;
  return minutesLeft <= AT_RISK_HOURS * 60
    ? { level: "at_risk", minutesLeft, freezeWillSave }
    : { level: "pending", minutesLeft, freezeWillSave };
}

// ---------------------------------------------------------------------------
// Squad streak
// ---------------------------------------------------------------------------

export interface SquadMemberDays {
  userId: string;
  /** The date the member joined, on their own calendar. */
  joinedDate: ISODate;
  /** The member's "today" on their own calendar. */
  today: ISODate;
  activeDates: ReadonlySet<ISODate>;
  frozenDates: ReadonlySet<ISODate>;
}

export type SquadDayStatus = "complete" | "frozen" | "broken" | "pending" | "none";

export interface SquadStreak {
  current: number;
  longest: number;
  /** The date being played now: the earliest "today" among members. */
  today: ISODate;
  todayComplete: boolean;
  /** Members still needed today (required and not yet active). */
  waitingOn: string[];
  recent: { date: ISODate; status: SquadDayStatus }[];
}

function requiredOn(m: SquadMemberDays, d: ISODate): boolean {
  // Joining day only counts if they were active, so joining at 11pm can't break the streak.
  return m.joinedDate < d || (m.joinedDate === d && m.activeDates.has(d));
}

export function computeSquadStreak(
  members: SquadMemberDays[],
  { historyDays = 14, startDate }: { historyDays?: number; startDate?: ISODate } = {},
): SquadStreak {
  if (members.length === 0) {
    return { current: 0, longest: 0, today: "", todayComplete: false, waitingOn: [], recent: [] };
  }
  const today = members.map((m) => m.today).sort()[0];
  const start = startDate ?? members.map((m) => m.joinedDate).sort()[0];

  const statuses = new Map<ISODate, SquadDayStatus>();
  let streak = 0;
  let longest = 0;

  for (let d = start; d < today; d = addDays(d, 1)) {
    const required = members.filter((m) => requiredOn(m, d));
    if (required.length === 0) {
      statuses.set(d, "none");
      continue;
    }
    const missing = required.filter((m) => !m.activeDates.has(d));
    if (missing.length === 0) {
      streak += 1;
      statuses.set(d, "complete");
    } else if (streak > 0 && missing.every((m) => m.frozenDates.has(d))) {
      statuses.set(d, "frozen");
    } else {
      streak = 0;
      statuses.set(d, "broken");
    }
    longest = Math.max(longest, streak);
  }

  // People who joined today aren't required yet (but count once they're active).
  const mustDoToday = members.filter((m) => requiredOn(m, today));
  const waitingOn = mustDoToday.filter((m) => !m.activeDates.has(today)).map((m) => m.userId);
  const todayComplete = mustDoToday.length > 0 && waitingOn.length === 0;
  if (todayComplete) streak += 1;
  statuses.set(today, todayComplete ? "complete" : "pending");
  longest = Math.max(longest, streak);

  const recent = [];
  for (let i = historyDays - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    recent.push({ date, status: statuses.get(date) ?? "none" });
  }

  return { current: streak, longest, today, todayComplete, waitingOn, recent };
}
