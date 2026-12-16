import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Squad } from "@/lib/database.types";

export type MemberRow = { role: "owner" | "member"; joined_at: string; profile: Profile };

/** Squads the user belongs to, with members. RLS scopes everything to their squads. */
export const getMySquads = cache(async (userId: string) => {
  const supabase = await createClient();
  const { data: memberships, error } = await supabase
    .from("squad_members")
    .select("squad_id, joined_at, squads(*)")
    .eq("user_id", userId)
    .order("joined_at");
  if (error) throw error;

  const squadIds = memberships.map((m) => m.squad_id);
  if (squadIds.length === 0) return [];

  const { data: members, error: mErr } = await supabase
    .from("squad_members")
    .select("squad_id, role, joined_at, profile:profiles(*)")
    .in("squad_id", squadIds);
  if (mErr) throw mErr;

  return memberships
    .filter((m) => m.squads)
    .map((m) => ({
      squad: m.squads as Squad,
      members: members.filter((x) => x.squad_id === m.squad_id && x.profile) as unknown as MemberRow[],
    }));
});

/** One squad with members, or null if it doesn't exist or the user isn't in it. */
export const getSquad = cache(async (squadId: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(squadId)) return null;
  const supabase = await createClient();
  const [{ data: squad }, { data: members }] = await Promise.all([
    supabase.from("squads").select("*").eq("id", squadId).maybeSingle(),
    supabase
      .from("squad_members")
      .select("role, joined_at, profile:profiles(*)")
      .eq("squad_id", squadId)
      .order("joined_at"),
  ]);
  if (!squad) return null;
  return { squad, members: (members ?? []).filter((m) => m.profile) as unknown as MemberRow[] };
});
