/**
 * Seeds a demo squad with up to ~10 weeks of history. Safe to re-run: it deletes and
 * recreates the demo users (and, via cascades, everything they own).
 *
 *   npm run seed          (reads .env.local; needs SUPABASE_SECRET_KEY)
 *
 * Log in as demo@example.com / bokamoso-demo
 */
import { createClient } from "@supabase/supabase-js";
import { addDays, localDate } from "../src/lib/dates";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const PASSWORD = "bokamoso-demo";

/** Day offsets relative to each person's today (0 = today, -1 = yesterday). */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const PEOPLE = [
  {
    key: "demo",
    email: "demo@example.com",
    name: "Naledi Dube",
    timezone: "Africa/Johannesburg",
    goal: ["minutes", 45] as const,
    subjects: ["Calculus II", "Organic Chemistry", "Statistics"],
    // An old 16-day run (Week Warrior badge) that broke, then a 20-day streak with one frozen day.
    // The old run ends 47+ days before the frozen day, so they never share a month's freezes,
    // whatever date the seed runs. Today isn't done yet, so the warning and celebration show.
    active: [...range(-70, -55), ...range(-21, -1).filter((d) => d !== -6)],
  },
  {
    key: "lerato",
    email: "lerato@example.com",
    name: "Lerato Mokoena",
    timezone: "Africa/Johannesburg",
    goal: ["minutes", 60] as const,
    subjects: ["Accounting", "Economics", "Business Law"],
    active: range(-40, 0), // 41 days, Monthly Master
  },
  {
    key: "thabo",
    email: "thabo@example.com",
    name: "Thabo Nkosi",
    timezone: "Africa/Lagos",
    goal: ["tasks", 2] as const,
    subjects: ["Data Structures", "React", "Linear Algebra"],
    active: range(-15, 0).filter((d) => d !== -9),
  },
  {
    key: "kagiso",
    email: "kagiso@example.com",
    name: "Kagiso Molefe",
    timezone: "Europe/London",
    goal: ["minutes", 30] as const,
    subjects: ["Anatomy", "Physiology"],
    active: range(-10, -1), // not today: someone to nudge
  },
  {
    key: "amara",
    email: "amara@example.com",
    name: "Amara Okafor",
    timezone: "Africa/Lagos",
    goal: ["minutes", 30] as const,
    subjects: ["French", "World History"],
    joinedDaysAgo: 3,
    active: range(-2, 0),
  },
];

const NOTES = [
  "Finally understood integration by parts 🙌",
  "Did 20 past-paper questions.",
  "Slow start but finished the chapter.",
  "Made flashcards for the whole unit.",
  "Study group helped a lot today!",
  null,
  null,
  null,
];

function pick<T>(list: readonly T[], seed: number): T {
  return list[Math.abs(seed) % list.length];
}

async function must<T>(p: PromiseLike<{ data: T; error: unknown }>, what: string): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${JSON.stringify(error)}`);
  // Plain inserts return null data (their result is unused); selects return rows.
  return data as NonNullable<T>;
}

async function main() {
  const now = new Date();
  console.log("Removing old demo users…");
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  const emails = new Set(PEOPLE.map((p) => p.email));
  for (const u of list?.users ?? []) {
    if (u.email && emails.has(u.email)) await db.auth.admin.deleteUser(u.id);
  }

  console.log("Creating users…");
  const ids: Record<string, string> = {};
  for (const p of PEOPLE) {
    const { data, error } = await db.auth.admin.createUser({
      email: p.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: p.name },
    });
    if (error || !data.user) throw new Error(`createUser ${p.email}: ${error?.message}`);
    ids[p.key] = data.user.id;
    await must(
      db
        .from("profiles")
        .update({
          display_name: p.name,
          timezone: p.timezone,
          goal_type: p.goal[0],
          goal_target: p.goal[1],
          reminder_enabled: true,
          reminder_time: "19:00",
          onboarded: true,
        })
        .eq("id", data.user.id),
      "profile",
    );
  }

  console.log("Creating squad…");
  const squad = await must(
    db
      .from("squads")
      .insert({ name: "Night Owls", emoji: "🦉", timezone: "Africa/Johannesburg", created_by: ids.demo, invite_code: "STUDY247" })
      .select("id, invite_code")
      .single(),
    "squad",
  );
  await must(
    db.from("squad_members").insert(
      PEOPLE.map((p) => ({
        squad_id: squad.id,
        user_id: ids[p.key],
        role: p.key === "demo" ? "owner" : "member",
        joined_at: new Date(now.getTime() - ((p.joinedDaysAgo ?? 75) * 86_400_000)).toISOString(),
      })),
    ),
    "members",
  );

  console.log("Writing check-in history…");
  const checkins: Record<string, unknown>[] = [];
  const sessions: Record<string, unknown>[] = [];
  PEOPLE.forEach((p, pi) => {
    const today = localDate(now, p.timezone);
    for (const offset of p.active) {
      const date = addDays(today, offset);
      const seed = pi * 97 + offset * 13;
      // Mid-afternoon UTC lands on the same calendar date in all demo timezones.
      const at = offset === 0 ? new Date(now.getTime() - 30 * 60_000) : new Date(`${date}T14:${String(10 + (Math.abs(seed) % 40)).padStart(2, "0")}:00Z`);
      const perDay = p.goal[0] === "tasks" ? 2 : 1;
      for (let k = 0; k < perDay; k++) {
        checkins.push({
          user_id: ids[p.key],
          subject: pick(p.subjects, seed + k),
          minutes: 20 + (Math.abs(seed * 7 + k * 11) % 7) * 10,
          note: pick(NOTES, seed + k),
          local_date: date,
          created_at: new Date(at.getTime() + k * 90 * 60_000).toISOString(),
        });
      }
      // Lerato and Thabo also study in the live room most weekdays.
      if ((p.key === "lerato" || p.key === "thabo") && Math.abs(seed) % 3 !== 0) {
        const joined = new Date(`${date}T17:00:00Z`);
        if (joined < now) {
          sessions.push({
            squad_id: squad.id,
            user_id: ids[p.key],
            local_date: date,
            joined_at: joined.toISOString(),
            last_seen_at: new Date(joined.getTime() + (25 + (Math.abs(seed) % 4) * 15) * 60_000).toISOString(),
          });
        }
      }
    }
  });
  const inserted = await must(db.from("checkins").insert(checkins).select("id, user_id, created_at"), "checkins");
  await must(db.from("room_sessions").insert(sessions), "room sessions");

  console.log("Adding reactions, comments, chat and nudges…");
  const recent = inserted
    .filter((c) => new Date(c.created_at).getTime() > now.getTime() - 4 * 86_400_000)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const others = (id: string) => PEOPLE.map((p) => ids[p.key]).filter((x) => x !== id);
  const emojis = ["🔥", "👏", "💪", "🎉", "❤️", "🧠"];
  const reactions = recent.flatMap((c, i) =>
    others(c.user_id)
      .slice(0, 1 + (i % 3))
      .map((u, j) => ({ checkin_id: c.id, user_id: u, emoji: emojis[(i + j) % emojis.length] })),
  );
  await must(db.from("checkin_reactions").insert(reactions), "reactions");

  const comments = [
    "You're on fire this week! 🔥",
    "Same chapter tomorrow? Let's do it together.",
    "Proud of you 👏",
    "How did you find the practice questions?",
  ];
  await must(
    db.from("checkin_comments").insert(
      recent.slice(0, 4).map((c, i) => ({ checkin_id: c.id, user_id: others(c.user_id)[i % 4], body: comments[i] })),
    ),
    "comments",
  );

  const chat = [
    ["lerato", "Morning owls 🦉 who's joining the 25-min sprint at 7?"],
    ["thabo", "Me! Bringing my linear algebra pain."],
    ["demo", "I'll hop in after class. Save me a seat 😅"],
    ["kagiso", "Anatomy exam on Friday 😬 any tips for memorising muscles?"],
    ["lerato", "Flashcards + saying them out loud. Works every time."],
    ["amara", "Hi everyone! Thanks for the invite, excited to be here 🙌"],
    ["demo", "Welcome Amara! We keep each other honest here, so check in every day 🔥"],
    ["thabo", "Squad streak is looking good. Let's not break it this week!"],
  ];
  await must(
    db.from("messages").insert(
      chat.map(([who, body], i) => ({
        squad_id: squad.id,
        user_id: ids[who],
        body,
        created_at: new Date(now.getTime() - (chat.length - i) * 3 * 3600_000).toISOString(),
      })),
    ),
    "chat",
  );

  await must(
    db.from("nudges").insert([
      { squad_id: squad.id, from_user: ids.lerato, to_user: ids.demo },
      { squad_id: squad.id, from_user: ids.thabo, to_user: ids.kagiso },
    ]),
    "nudges",
  );

  console.log(`
✅ Demo ready
   Squad:  Night Owls 🦉  (invite code ${squad.invite_code})
   Log in: demo@example.com / ${PASSWORD}
   Others: ${PEOPLE.slice(1).map((p) => p.email).join(", ")} (same password)
`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
