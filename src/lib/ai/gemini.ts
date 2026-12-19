import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { GoogleGenAI } from "@google/genai";

/** Override with GEMINI_MODEL if Google renames or retires this one. */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

export const isGeminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);

let client: GoogleGenAI | undefined;
export function gemini(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  return (client ??= new GoogleGenAI({ apiKey }));
}

/**
 * Signs a Gemini file for one user. All users share one API key, so without this anyone
 * could send another user's file URI; the chat route only accepts files signed for the caller.
 */
export function signFile(userId: string, uri: string, expiresAt: number): string {
  return createHmac("sha256", process.env.GEMINI_API_KEY ?? "")
    .update(`${userId}|${uri}|${expiresAt}`)
    .digest("base64url");
}

export function verifyFile(userId: string, uri: string, expiresAt: number, sig: string): boolean {
  const expected = Buffer.from(signFile(userId, uri, expiresAt));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const STUDY_BUDDY_PROMPT = `You are Bokamoso's study buddy, inside an app where students study in squads and keep daily streaks.
Help the student learn, not just finish: explain clearly, use short steps and examples, and check understanding.
When they share notes, slides, past papers or photos, work from that material and say which part you used.
When asked to quiz them, ask one question at a time and wait for their answer before giving feedback.
Keep answers focused and mobile-friendly: short paragraphs, lists where they help, and Markdown for formatting and math.
Be warm and encouraging. If something is ambiguous or you aren't sure, say so instead of guessing.`;
