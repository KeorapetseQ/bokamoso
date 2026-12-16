import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface FeedItem {
  id: string;
  subject: string;
  minutes: number;
  note: string | null;
  photoUrl: string | null;
  createdAt: string;
  author: { id: string; name: string; avatarUrl: string | null };
  reactions: { emoji: string; count: number; mine: boolean }[];
  comments: { id: string; body: string; createdAt: string; author: { id: string; name: string; avatarUrl: string | null } }[];
}

/** Latest check-ins from these users, with reactions, comments and short-lived photo URLs. */
export async function getFeed(userIds: string[], viewerId: string, limit = 25): Promise<FeedItem[]> {
  if (userIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("checkins")
    .select(
      `id, subject, minutes, note, photo_path, created_at,
       author:profiles!checkins_user_id_fkey(id, display_name, avatar_url),
       checkin_reactions(emoji, user_id),
       checkin_comments(id, body, created_at, author:profiles(id, display_name, avatar_url))`,
    )
    .in("user_id", userIds)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;

  const paths = data.map((c) => c.photo_path).filter((p): p is string => !!p);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await supabase.storage.from("proofs").createSignedUrls(paths, 60 * 60);
    urls?.forEach((u) => u.path && u.signedUrl && signed.set(u.path, u.signedUrl));
  }

  type P = { id: string; display_name: string; avatar_url: string | null };
  const person = (p: P) => ({ id: p.id, name: p.display_name, avatarUrl: p.avatar_url });

  return data.map((c) => {
    const counts = new Map<string, { count: number; mine: boolean }>();
    for (const r of c.checkin_reactions) {
      const e = counts.get(r.emoji) ?? { count: 0, mine: false };
      e.count++;
      e.mine ||= r.user_id === viewerId;
      counts.set(r.emoji, e);
    }
    return {
      id: c.id,
      subject: c.subject,
      minutes: c.minutes,
      note: c.note,
      photoUrl: c.photo_path ? (signed.get(c.photo_path) ?? null) : null,
      createdAt: c.created_at,
      author: person(c.author as unknown as P),
      reactions: [...counts].map(([emoji, v]) => ({ emoji, ...v })),
      comments: c.checkin_comments
        .map((m) => ({ id: m.id, body: m.body, createdAt: m.created_at, author: person(m.author as unknown as P) }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    };
  });
}
