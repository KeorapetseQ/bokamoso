/** Rules shared by the AI page (browser) and its server code. */

export const AI_MAX_FILE_MB = 20;
export const AI_MAX_FILES_PER_MESSAGE = 5;
/** Older turns are dropped from what's sent to Gemini (they stay on screen). */
export const AI_MAX_HISTORY = 20;
export const AI_MAX_TEXT = 8000;
/** Gemini deletes uploaded files after 48 hours; stop sending them a little before that. */
export const AI_FILE_TTL_MS = 47 * 60 * 60 * 1000;

/** File types Gemini can read, by extension (browsers often leave text types blank). */
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  html: "text/html",
  htm: "text/html",
  json: "application/json",
  py: "text/x-python",
  js: "text/javascript",
  ts: "text/plain",
  java: "text/plain",
  c: "text/plain",
  cpp: "text/plain",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
};

export const AI_ACCEPT = Object.keys(TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

/** The MIME type to send for a file, or null if Gemini can't read it. */
export function aiMimeType(fileName: string, browserType?: string): string | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (TYPES[ext]) return TYPES[ext];
  if (browserType && Object.values(TYPES).includes(browserType)) return browserType;
  return null;
}

/** A file that has reached Gemini. `sig` proves the server issued it to this user. */
export interface AiFileRef {
  uri: string;
  mimeType: string;
  name: string;
  /** Epoch ms after which Gemini will have deleted it. */
  expiresAt: number;
  sig: string;
}

export interface AiMessage {
  id: string;
  role: "user" | "model";
  text: string;
  files?: AiFileRef[];
}
