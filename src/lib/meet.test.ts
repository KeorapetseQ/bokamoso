import { describe, expect, it } from "vitest";
import { normalizeMeetUrl, shouldAnnounceMeet } from "./meet";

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

describe("shouldAnnounceMeet", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  const session = (user_id: string, joinedMin: number, seenMin = 0) => ({
    user_id,
    joined_at: ago(joinedMin),
    last_seen_at: ago(seenMin),
  });

  it("announces when the room is empty", () => {
    expect(shouldAnnounceMeet({ sessions: [], me: "a", now })).toBe(true);
  });
  it("ignores the session being started right now (either request order)", () => {
    expect(shouldAnnounceMeet({ sessions: [session("a", 0.1)], me: "a", now })).toBe(true);
  });
  it("stays quiet when someone else is already in the room", () => {
    expect(shouldAnnounceMeet({ sessions: [session("b", 20, 1)], me: "a", now })).toBe(false);
  });
  it("stays quiet when someone else joined only seconds ago", () => {
    expect(shouldAnnounceMeet({ sessions: [session("b", 0.1), session("a", 0.05)], me: "a", now })).toBe(false);
  });
  it("announces when the other person left the room", () => {
    expect(shouldAnnounceMeet({ sessions: [session("b", 25, 10)], me: "a", now })).toBe(true);
  });
  it("stays quiet when I rejoin within 30 minutes", () => {
    expect(shouldAnnounceMeet({ sessions: [session("a", 12, 5)], me: "a", now })).toBe(false);
  });
  it("announces again once my last start is over 30 minutes old", () => {
    expect(shouldAnnounceMeet({ sessions: [session("a", 45, 40)], me: "a", now })).toBe(true);
  });
});
