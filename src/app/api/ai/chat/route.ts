import { createPartFromUri, type Content } from "@google/genai";
import { z } from "zod";
import { GEMINI_MODEL, STUDY_BUDDY_PROMPT, gemini, isGeminiConfigured, verifyFile } from "@/lib/ai/gemini";
import { AI_MAX_FILES_PER_MESSAGE, AI_MAX_HISTORY, AI_MAX_TEXT } from "@/lib/ai/shared";
import { createClient } from "@/lib/supabase/server";

// Long answers about big PDFs can take a while.
export const maxDuration = 60;

const file = z.object({
  uri: z.url().max(500),
  mimeType: z.string().max(100),
  name: z.string().max(200),
  expiresAt: z.number(),
  sig: z.string().max(100),
});
const body = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        text: z.string().max(AI_MAX_TEXT * 4),
        files: z.array(file).max(AI_MAX_FILES_PER_MESSAGE).optional(),
      }),
    )
    .min(1)
    .max(AI_MAX_HISTORY),
});

export async function POST(request: Request) {
  if (!isGeminiConfigured()) return new Response("The AI isn't set up yet.", { status: 503 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) return new Response("Please log in again.", { status: 401 });

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Invalid request.", { status: 400 });
  const { messages } = parsed.data;
  const last = messages.at(-1)!;
  if (last.role !== "user" || last.text.length > AI_MAX_TEXT) return new Response("Message too long.", { status: 400 });

  const now = Date.now();
  const contents: Content[] = [];
  for (const m of messages) {
    const parts: Content["parts"] = [];
    for (const f of m.files ?? []) {
      if (!verifyFile(userId, f.uri, f.expiresAt, f.sig)) return new Response("Invalid file.", { status: 403 });
      if (f.expiresAt > now) parts.push(createPartFromUri(f.uri, f.mimeType));
      else parts.push({ text: `[The file "${f.name}" has expired and is no longer available.]` });
    }
    if (m.text.trim()) parts.push({ text: m.text });
    if (parts.length) contents.push({ role: m.role, parts });
  }

  try {
    const stream = await gemini().models.generateContentStream({
      model: GEMINI_MODEL,
      contents,
      config: { systemInstruction: STUDY_BUDDY_PROMPT, maxOutputTokens: 4096 },
    });

    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of stream) if (chunk.text) controller.enqueue(encoder.encode(chunk.text));
          } catch (e) {
            console.error("gemini stream", e);
            controller.enqueue(encoder.encode("\n\n_(The answer was cut off. Please try again.)_"));
          } finally {
            controller.close();
          }
        },
      }),
      { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } },
    );
  } catch (e) {
    const status = (e as { status?: number }).status;
    console.error("gemini", e);
    if (status === 429) return new Response("Gemini is busy (free-tier limit reached). Try again in a minute.", { status: 429 });
    return new Response("Gemini couldn't answer right now. Please try again.", { status: 502 });
  }
}
