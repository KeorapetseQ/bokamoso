"use server";

import { randomUUID } from "node:crypto";
import { FileState } from "@google/genai";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { AI_FILE_TTL_MS, AI_MAX_FILE_MB, type AiFileRef, aiMimeType } from "@/lib/ai/shared";
import { gemini, isGeminiConfigured, signFile } from "@/lib/ai/gemini";
import { createAdminClient } from "@/lib/supabase/admin";

/** Private staging bucket: files pass through it on their way to Gemini, then are deleted. */
const BUCKET = "ai-uploads";

let bucketReady: Promise<void> | undefined;
function ensureBucket() {
  bucketReady ??= (async () => {
    const admin = createAdminClient();
    const { data } = await admin.storage.getBucket(BUCKET);
    if (data) return;
    const { error } = await admin.storage.createBucket(BUCKET, {
      public: false,
      fileSizeLimit: `${AI_MAX_FILE_MB}MB`,
    });
    if (error && !/already exists/i.test(error.message)) {
      bucketReady = undefined;
      throw error;
    }
  })();
  return bucketReady;
}

const fileInfo = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.string().max(100),
  size: z.number().int().positive().max(AI_MAX_FILE_MB * 1024 * 1024),
});

type UploadTicket = { error: string } | { path: string; token: string; mimeType: string };

/** Step 1: a one-time URL the browser uploads straight to (bypassing the 4.5 MB server limit). */
export async function createAiUpload(input: z.input<typeof fileInfo>): Promise<UploadTicket> {
  if (!isGeminiConfigured()) return { error: "The AI isn't set up yet." };
  const me = await getProfile();
  if (!me) return { error: "Please log in again." };
  const parsed = fileInfo.safeParse(input);
  if (!parsed.success) return { error: `Files must be under ${AI_MAX_FILE_MB} MB.` };
  const mimeType = aiMimeType(parsed.data.name, parsed.data.type);
  if (!mimeType) return { error: "That file type isn't supported. Try a PDF, image, text or audio file." };

  try {
    await ensureBucket();
    const path = `${me.id}/${randomUUID()}`;
    const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw error;
    return { path: data.path, token: data.token, mimeType };
  } catch (e) {
    console.error("ai upload ticket", e);
    return { error: "Couldn't start the upload. Please try again." };
  }
}

/** Step 2: move the uploaded file to Gemini, wait until it's readable, then delete our copy. */
export async function attachAiUpload(input: { path: string; name: string; mimeType: string }): Promise<{ error: string } | { file: AiFileRef }> {
  const me = await getProfile();
  if (!me) return { error: "Please log in again." };
  // Only files in the caller's own folder, uploaded through step 1.
  if (!new RegExp(`^${me.id}/[0-9a-f-]{36}$`).test(input.path)) return { error: "Invalid upload." };
  const mimeType = aiMimeType(input.name, input.mimeType);
  if (!mimeType) return { error: "That file type isn't supported." };

  const storage = createAdminClient().storage.from(BUCKET);
  try {
    const { data: blob, error } = await storage.download(input.path);
    if (error || !blob) return { error: "The upload didn't arrive. Please try again." };

    const ai = gemini();
    let file = await ai.files.upload({ file: blob, config: { mimeType, displayName: input.name.slice(0, 120) } });
    // PDFs, audio and large images are processed first; wait up to ~40 s.
    for (let i = 0; file.state === FileState.PROCESSING && i < 20; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      file = await ai.files.get({ name: file.name! });
    }
    if (file.state !== FileState.ACTIVE || !file.uri) return { error: "Gemini couldn't read that file." };

    const expiresAt = Date.now() + AI_FILE_TTL_MS;
    return {
      file: { uri: file.uri, mimeType, name: input.name.slice(0, 120), expiresAt, sig: signFile(me.id, file.uri, expiresAt) },
    };
  } catch (e) {
    console.error("ai attach", e);
    return { error: "Couldn't send that file to Gemini. Please try again." };
  } finally {
    await storage.remove([input.path]);
  }
}
