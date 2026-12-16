import { NextResponse, type NextRequest } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

const body = z.object({ squadId: z.uuid() });

/** Issues a short-lived LiveKit token for the squad's room, only to squad members. */
export async function POST(request: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret || !env.livekitUrl) {
    return NextResponse.json({ error: "Live rooms aren't configured yet (LIVEKIT_* env vars)." }, { status: 503 });
  }

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS only returns the squad to its members.
  const [{ data: squad }, { data: profile }] = await Promise.all([
    supabase.from("squads").select("id").eq("id", parsed.data.squadId).maybeSingle(),
    supabase.from("profiles").select("display_name, avatar_url").eq("id", userId).single(),
  ]);
  if (!squad) return NextResponse.json({ error: "not a member of this squad" }, { status: 403 });

  const token = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name: profile?.display_name || "Squadmate",
    metadata: JSON.stringify({ avatarUrl: profile?.avatar_url ?? null }),
    ttl: "4h",
  });
  token.addGrant({
    room: `squad-${squad.id}`,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json({ token: await token.toJwt(), url: env.livekitUrl });
}
