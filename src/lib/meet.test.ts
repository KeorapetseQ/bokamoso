import { describe, expect, it } from "vitest";
import { normalizeMeetUrl } from "./meet";

describe("normalizeMeetUrl", () => {
  it.each([
    ["https://meet.google.com/abc-defg-hij", "https://meet.google.com/abc-defg-hij"],
    ["meet.google.com/abc-defg-hij", "https://meet.google.com/abc-defg-hij"],
    ["  https://meet.google.com/ABC-DEFG-HIJ?authuser=0&hs=122  ", "https://meet.google.com/abc-defg-hij"],
    ["http://meet.google.com/abc-defg-hij/", "https://meet.google.com/abc-defg-hij"],
    ["abc-defg-hij", "https://meet.google.com/abc-defg-hij"],
    ["https://meet.google.com/night-owls-study", "https://meet.google.com/night-owls-study"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeMeetUrl(input)).toBe(expected);
  });

  it.each([
    "",
    "   ",
    "https://zoom.us/j/123456",
    "https://meet.google.com.evil.example/abc-defg-hij",
    "https://evil.example/meet.google.com/abc-defg-hij",
    "https://meet.google.com/",
    "https://meet.google.com/new",
    "https://meet.google.com/abc/def",
    "javascript:alert(1)",
    "not a link",
  ])("rejects %j", (input) => {
    expect(normalizeMeetUrl(input)).toBeNull();
  });
});
