import { beforeAll, describe, expect, it, vi } from "vitest";
import { aiMimeType } from "./shared";

vi.mock("server-only", () => ({}));

describe("aiMimeType", () => {
  it.each([
    ["Chapter 3.pdf", "", "application/pdf"],
    ["notes.MD", "", "text/markdown"],
    ["board.jpg", "image/jpeg", "image/jpeg"],
    ["IMG_1234.HEIC", "", "image/heic"],
    ["lecture.m4a", "audio/x-m4a", "audio/mp4"],
    ["mystery", "image/png", "image/png"],
  ])("%s → %s", (name, type, expected) => {
    expect(aiMimeType(name, type)).toBe(expected);
  });

  it.each([
    ["essay.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["virus.exe", "application/x-msdownload"],
    ["archive.zip", "application/zip"],
    ["noextension", ""],
  ])("rejects %s", (name, type) => {
    expect(aiMimeType(name, type)).toBeNull();
  });
});

describe("file signatures", () => {
  let signFile: typeof import("./gemini").signFile;
  let verifyFile: typeof import("./gemini").verifyFile;
  beforeAll(async () => {
    process.env.GEMINI_API_KEY = "test-key";
    ({ signFile, verifyFile } = await import("./gemini"));
  });

  const uri = "https://generativelanguage.googleapis.com/v1beta/files/abc123";

  it("accepts a file signed for the same user", () => {
    expect(verifyFile("user-a", uri, 1000, signFile("user-a", uri, 1000))).toBe(true);
  });
  it("rejects another user's file", () => {
    expect(verifyFile("user-b", uri, 1000, signFile("user-a", uri, 1000))).toBe(false);
  });
  it("rejects a tampered expiry or URI", () => {
    const sig = signFile("user-a", uri, 1000);
    expect(verifyFile("user-a", uri, 9999, sig)).toBe(false);
    expect(verifyFile("user-a", `${uri}x`, 1000, sig)).toBe(false);
  });
  it("rejects garbage signatures", () => {
    expect(verifyFile("user-a", uri, 1000, "nope")).toBe(false);
  });
});
