/** Must match the check constraint on checkin_reactions.emoji. */
export const REACTIONS = ["🔥", "👏", "💪", "🎉", "❤️", "🧠"] as const;
export type Reaction = (typeof REACTIONS)[number];
