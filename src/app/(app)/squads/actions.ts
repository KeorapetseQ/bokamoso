"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUserId } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string } | undefined;

const createSchema = z.object({
  name: z.string().trim().min(2, "Give your squad a name (2+ characters)").max(40),
  emoji: z.string().trim().min(1).max(16).default("📚"),
});

export async function createSquad(_: FormState, formData: FormData): Promise<FormState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_squad", { p_name: parsed.data.name, p_emoji: parsed.data.emoji });
  if (error || !id) return { error: "Couldn't create the squad. Please try again." };
  redirect(`/squads/${id}?created=1`);
}

export async function joinSquad(_: FormState, formData: FormData): Promise<FormState> {
  if (!(await getUserId())) redirect("/login");
  const code = String(formData.get("code") ?? "").replace(/[^a-z0-9]/gi, "");
  if (code.length !== 8) return { error: "Invite codes have 8 letters and numbers." };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("join_squad", { p_code: code });
  if (error) {
    if (error.message.includes("squad_full")) return { error: "That squad is full (20 members max)." };
    if (error.message.includes("invalid_code")) return { error: "We couldn't find a squad with that code." };
    return { error: "Couldn't join right now. Please try again." };
  }
  redirect(`/squads/${id}?joined=1`);
}

export async function leaveSquad(squadId: string) {
  const supabase = await createClient();
  await supabase.rpc("leave_squad", { p_squad: squadId });
  redirect("/squads");
}

export async function regenerateInvite(squadId: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("regenerate_invite_code", { p_squad: squadId });
  if (error) return { error: "Only the squad owner can do that." };
  refresh();
  return {};
}
