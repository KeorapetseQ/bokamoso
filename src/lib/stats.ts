/**
 * Turns raw activity into everything the UI shows: streaks, risk, goal, XP, badges.
 * Pure (time is passed in), so pages and tests can share it.
 */
import { addDays, localDate, type ISODate } from "@/lib/dates";
import { earnedBadges, levelFromXp, nextBadge, totalXp } from "@/lib/gamification";
import {
  computePersonalStreak,
  computeSquadStreak,
  goalProgress,
  isActiveDay,
  isGoalMet,
  streakRisk,
  totalMinutes,
  type DailyGoal,
  type DayActivity,
  type SquadMemberDays,
} from "@/lib/streaks";

export interface ProfileLike {
  id: string;
  timezone: string;
  goal_type: "minutes" | "tasks";
  goal_target: number;
}

export function goalOf(p: ProfileLike): DailyGoal {
  return { type: p.goal_type, target: p.goal_target };
}

export function personalStats(profile: ProfileLike, days: DayActivity[], now: Date) {
  const today = localDate(now, profile.timezone);
  const goal = goalOf(profile);
  const activeDates = days.filter((d) => isActiveDay(d)).map((d) => d.date);
  const streak = computePersonalStreak(activeDates, today);
  const todayActivity = days.find((d) => d.date === today);
  const xp = totalXp(days, goal);
  return {
    today,
    goal,
    streak,
    risk: streakRisk(streak, now, profile.timezone),
    todayActivity,
    todayMinutes: totalMinutes(todayActivity),
    todayCheckins: todayActivity?.checkins ?? 0,
    goalProgress: goalProgress(todayActivity, goal),
    goalMet: isGoalMet(todayActivity, goal),
    xp,
    level: levelFromXp(xp),
    badges: earnedBadges(streak.longest),
    nextBadge: nextBadge(streak.longest),
  };
}

export type PersonalStats = ReturnType<typeof personalStats>;

export interface MemberInput<P extends ProfileLike = ProfileLike> {
  profile: P;
  joinedAt: string;
}

export function squadStats<P extends ProfileLike>(
  members: MemberInput<P>[],
  activity: Map<string, DayActivity[]>,
  now: Date,
) {
  const perMember = members.map((m) => {
    const days = activity.get(m.profile.id) ?? [];
    const stats = personalStats(m.profile, days, now);
    const input: SquadMemberDays = {
      userId: m.profile.id,
      joinedDate: localDate(new Date(m.joinedAt), m.profile.timezone),
      today: stats.today,
      activeDates: new Set(days.filter((d) => isActiveDay(d)).map((d) => d.date)),
      frozenDates: new Set(stats.streak.frozenDates),
    };
    return { profile: m.profile, stats, input };
  });

  const squad = computeSquadStreak(perMember.map((m) => m.input));
  return {
    streak: squad,
    members: perMember.map(({ profile, stats }) => ({
      profile,
      today: stats.today,
      todayActive: stats.streak.todayActive,
      todayMinutes: stats.todayMinutes,
      goalProgress: stats.goalProgress,
      streak: stats.streak.current,
      level: stats.level.level,
    })),
    activeCount: perMember.filter((m) => m.stats.streak.todayActive).length,
  };
}

export function historySince(now: Date, days: number): ISODate {
  // Widest possible "today" is UTC+14, so anchor on UTC and pad one extra day.
  return addDays(localDate(now, "UTC"), -days - 1);
}
