// End-to-end check of Bokamoso in a real browser against a running app (npm run dev) and the
// Supabase project in .env.local. Creates two throwaway users (e2e-…@example.com) and deletes
// them afterwards. Uses an installed Edge or Chrome: set E2E_BROWSER=chrome to switch.
//
//   npm run dev            # in one terminal
//   npm run e2e            # in another
import { chromium } from "playwright-core";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const OUT = join(tmpdir(), "bokamoso-e2e");
mkdirSync(OUT, { recursive: true });
const PROOF = join(OUT, "proof.jpg");
await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 240, g: 120, b: 40 } } }).jpeg().toFile(PROOF);

const NOTES = join(OUT, "biology-notes.txt");
writeFileSync(NOTES, "Biology notes, week 3.\nMitochondria are the powerhouse of the cell.\nThe secret revision word is ZEBRA-42.\n");

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const stamp = Date.now();
const A = { email: `e2e-a-${stamp}@example.com`, name: "Ayanda Test", password: "e2e-password-123" };
const B = { email: `e2e-b-${stamp}@example.com`, name: "Bongani Test", password: "e2e-password-123" };

const results = [];
let failed = 0;
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    let n = 0;
    for (const w of [globalThis.__a, globalThis.__b]) {
      if (!w) continue;
      const file = join(OUT, `fail-${results.length}-${n++}.png`);
      await w.page.screenshot({ path: file, fullPage: true }).catch(() => {});
      results.push(`      ${n === 1 ? "A" : "B"} at ${w.page.url()} → ${file}`);
    }
    results.push(`  ✗ ${name}: ${String(e.message).split("\n")[0].slice(0, 300)}`);
  }
  console.log(results.at(-1));
}

const browser = await chromium.launch({ channel: process.env.E2E_BROWSER ?? "msedge", headless: true });
const pageErrors = [];
async function newUser() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Africa/Johannesburg" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (e) => pageErrors.push(`${page.url()} :: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource.*(404|401)|Download the React DevTools/i.test(m.text()))
      pageErrors.push(`${page.url()} :: console: ${m.text().slice(0, 200)}`);
  });
  return { ctx, page };
}
const expectText = async (page, text, timeout = 30_000) => page.getByText(text).first().waitFor({ timeout });

const a = await newUser();
const b = await newUser();
globalThis.__a = a; globalThis.__b = b;
let squadUrl = "";
let inviteCode = "";

try {
  await step("landing page loads", async () => {
    await a.page.goto(BASE);
    await expectText(a.page, /Bokamoso/);
  });

  await step("signed-out user is sent to login", async () => {
    await a.page.goto(`${BASE}/home`);
    await a.page.waitForURL(/\/login/);
  });

  await step("Google button goes to Google's sign-in page", async () => {
    await a.page.goto(`${BASE}/login`);
    await a.page.waitForLoadState("networkidle");
    await a.page.getByRole("button", { name: /Google/ }).click();
    await a.page.waitForURL(/accounts\.google\.com/);
  });

  await step("wrong password shows an error", async () => {
    await a.page.goto(`${BASE}/login`);
    await a.page.getByLabel("Email").fill("demo@example.com");
    await a.page.getByLabel("Password").fill("wrong-password");
    await a.page.getByRole("button", { name: "Log in" }).click();
    await expectText(a.page, /don't match/);
  });

  for (const [u, who] of [[A, a], [B, b]]) {
    await step(`${u.name}: sign up → onboarding → squads`, async () => {
      await who.page.goto(`${BASE}/signup`);
      await who.page.getByLabel("Your name").fill(u.name);
      await who.page.getByLabel("Email").fill(u.email);
      await who.page.getByLabel("Password").fill(u.password);
      await who.page.getByRole("button", { name: "Create account" }).click();
      await who.page.waitForURL(/\/onboarding/);
      await who.page.getByRole("button", { name: /Let's go/ }).click();
      await who.page.waitForURL(/\/squads/);
      await expectText(who.page, /Welcome, /);
    });
  }

  await step("A creates a squad", async () => {
    await a.page.goto(`${BASE}/squads/new`);
    await a.page.getByLabel("Squad name").fill("E2E Squad");
    await a.page.getByRole("button", { name: "Create squad" }).click();
    await a.page.waitForURL(/\/squads\/[0-9a-f-]{36}/);
    squadUrl = a.page.url().replace(/\/(chat|room|week)$/, "").split("?")[0];
    const { data } = await admin.from("squads").select("invite_code").eq("id", squadUrl.split("/").pop()).single();
    inviteCode = data.invite_code;
    await expectText(a.page, `${inviteCode.slice(0, 4)}-${inviteCode.slice(4)}`);
  });

  await step("B joins with the invite link", async () => {
    await b.page.goto(`${BASE}/join/${inviteCode}`);
    await expectText(b.page, "E2E Squad");
    await b.page.getByRole("button", { name: "Join squad" }).click();
    await b.page.waitForURL(/\/squads\/[0-9a-f-]{36}/);
    await expectText(b.page, /2 members/);
  });

  await step("A checks in with a photo → celebration, streak 1", async () => {
    await a.page.goto(`${BASE}/checkin`);
    await a.page.waitForLoadState("networkidle");
    await a.page.getByPlaceholder("e.g. Organic chemistry, chapter 4").fill("E2E Calculus");
    await a.page.getByPlaceholder("What clicked today? What was hard?").fill("Limits finally make sense");
    await a.page.locator('input[type="file"]').setInputFiles(PROOF);
    await a.page.locator('img[src^="blob:"]').waitFor();
    await a.page.getByRole("button", { name: /Check in 🔥/ }).waitFor();
    await a.page.waitForFunction(() => !document.body.innerText.includes("Compressing & uploading"), null, { timeout: 30_000 });
    await a.page.getByRole("button", { name: /Check in 🔥/ }).click();
    await a.page.waitForURL(/\/home/);
    await expectText(a.page, /1 ?-?\s*day streak/);
    const { data } = await admin.from("checkins").select("photo_path").eq("subject", "E2E Calculus").single();
    if (!data?.photo_path) throw new Error("photo not saved on the check-in");
  });

  await step("B sees A's check-in with photo, reacts and comments", async () => {
    await b.page.goto(squadUrl);
    await expectText(b.page, "E2E Calculus");
    const img = b.page.locator('img[src*="/storage/v1/object/sign/proofs/"]').first();
    await img.waitFor();
    const ok = await img.evaluate((el) => el.complete && el.naturalWidth > 0);
    if (!ok) throw new Error("proof photo did not load");
    await b.page.getByRole("button", { name: "Add reaction" }).first().click();
    await b.page.getByRole("button", { name: "🔥" }).first().click();
    const comment = b.page.getByPlaceholder("Say something encouraging…");
    if (!(await comment.isVisible())) await b.page.getByRole("button", { name: /^Comments/ }).first().click();
    await comment.fill("Proud of you!");
    await b.page.getByRole("button", { name: "Post comment" }).click();
    await expectText(b.page, "Proud of you!");
    const { count } = await admin.from("checkin_reactions").select("*", { count: "exact", head: true }).eq("user_id", (await admin.from("profiles").select("id").eq("display_name", B.name).single()).data.id);
    if (count !== 1) throw new Error(`expected 1 reaction, got ${count}`);
  });

  await step("A nudges B (who hasn't checked in)", async () => {
    await a.page.goto(squadUrl);
    await a.page.getByRole("button", { name: /nudge/i }).first().click();
    await expectText(a.page, /nudged|sent/i);
  });

  await step("chat: A's message reaches B in real time", async () => {
    await b.page.goto(`${squadUrl}/chat`);
    await a.page.goto(`${squadUrl}/chat`);
    await b.page.waitForTimeout(2500); // let B's realtime subscription connect
    await a.page.getByPlaceholder("Message your squad…").fill("Hello from E2E 👋");
    await a.page.getByRole("button", { name: "Send" }).click();
    await expectText(b.page, "Hello from E2E 👋", 20_000);
  });

  await step("room: bad Meet link rejected, good link saved for squad", async () => {
    await a.page.goto(`${squadUrl}/room`);
    const input = a.page.getByLabel("Google Meet link");
    await input.fill("https://zoom.us/j/123");
    await a.page.getByRole("button", { name: "Save link" }).click();
    await expectText(a.page, /doesn't look like a Google Meet link/);
    await input.fill("meet.google.com/abc-defg-hij?authuser=0");
    await a.page.getByRole("button", { name: "Save link" }).click();
    await a.page.getByRole("link", { name: /Join on Google Meet/ }).waitFor();
    const href = await a.page.getByRole("link", { name: /Join on Google Meet/ }).getAttribute("href");
    if (href !== "https://meet.google.com/abc-defg-hij") throw new Error(`link was ${href}`);
    await expectText(a.page, "Meeting code");
    await a.page.getByText("abc-defg-hij", { exact: true }).waitFor();
    await b.page.goto(`${squadUrl}/room`);
    await b.page.getByRole("link", { name: /Join on Google Meet/ }).waitFor();
  });

  // The server action's reply to announceMeetStart, e.g. {"notified":true}.
  const meetAnnouncement = (page) =>
    page
      .waitForResponse(async (r) => r.request().method() === "POST" && !!r.request().headers()["next-action"] && (await r.text()).includes('"notified"'))
      .then(async (r) => (await r.text()).includes('"notified":true'));

  await step("room: Join opens Meet in a new tab, counts time and notifies the squad", async () => {
    // B is elsewhere in the app; the call alert must reach them on any page.
    // Wait until B's call listener has joined the squad's realtime channel.
    const listening = new Promise((resolve) =>
      b.page.on("websocket", (ws) =>
        ws.on("framereceived", (f) => {
          const t = String(f.payload);
          if (t.includes("realtime:meet-calls:") && t.includes("phx_reply") && t.includes('"ok"')) resolve();
        }),
      ),
    );
    await b.page.goto(`${BASE}/squads`);
    await Promise.race([listening, b.page.waitForTimeout(15_000)]);
    const [popup, notified] = await Promise.all([
      a.page.context().waitForEvent("page"),
      meetAnnouncement(a.page),
      a.page.getByRole("link", { name: /Join on Google Meet/ }).click(),
    ]);
    if (!notified) throw new Error("starting the call did not notify the squad");
    if (!popup.url().includes("meet.google.com") && !(await popup.waitForURL(/google\.com/, { timeout: 15_000 }).then(() => true).catch(() => false)))
      throw new Error(`popup went to ${popup.url()}`);
    await popup.close();
    await expectText(a.page, /Counting your study time/);
    await a.page.waitForTimeout(3000);
    const aId = (await admin.from("profiles").select("id").eq("display_name", A.name).single()).data.id;
    const { data } = await admin.from("room_sessions").select("id").eq("user_id", aId);
    if (!data?.length) throw new Error("no room session recorded");
  });

  await step("room: B gets an in-app alert and can join from it", async () => {
    await expectText(b.page, /Ayanda Test started a study call/);
    await b.page.getByRole("button", { name: "Join" }).click();
    await b.page.waitForURL(/\/room$/);
  });

  await step("room: B sees A studying now", async () => {
    await b.page.reload();
    await expectText(b.page, /Ayanda is studying right now/);
  });

  await step("room: B joining a call that's already going doesn't notify again", async () => {
    const [popup, notified] = await Promise.all([
      b.page.context().waitForEvent("page"),
      meetAnnouncement(b.page),
      b.page.getByRole("link", { name: /Join on Google Meet/ }).click(),
    ]);
    await popup.close();
    if (notified) throw new Error("joining an ongoing call notified the squad again");
  });

  await step("pomodoro: A starts focus, B sees it running live", async () => {
    await a.page.getByRole("button", { name: "Focus 25" }).click();
    await b.page.getByRole("button", { name: "Pause" }).waitFor({ timeout: 20_000 });
    const digits = await b.page.getByText(/^2[45]:\d\d$/).first().textContent();
    if (!digits) throw new Error("B does not see the countdown");
  });

  await step("room: Stop ends the study session", async () => {
    await a.page.getByRole("button", { name: /Stop/ }).click();
    await a.page.getByRole("link", { name: /Join on Google Meet/ }).waitFor();
  });

  await step("week recap page shows both members", async () => {
    await a.page.goto(`${squadUrl}/week`);
    await expectText(a.page, "Ayanda");
    await expectText(a.page, "Bongani");
  });

  await step("profile: change daily goal and save", async () => {
    await b.page.goto(`${BASE}/profile`);
    await b.page.getByLabel("Name").fill("Bongani Renamed");
    await b.page.getByRole("button", { name: "Save changes" }).click();
    await b.page.waitForTimeout(2500);
    const { data } = await admin.from("profiles").select("display_name").eq("display_name", "Bongani Renamed").maybeSingle();
    if (!data) throw new Error("profile change not saved");
  });

  await step("badges page loads", async () => {
    await a.page.goto(`${BASE}/badges`);
    await expectText(a.page, /Week Warrior/);
  });

  await step("Ask AI: tab opens the study buddy", async () => {
    await a.page.getByRole("link", { name: "Ask AI" }).click();
    await a.page.waitForURL(/\/ai$/);
    await expectText(a.page, "Study buddy");
  });

  // Only when the app under test has a GEMINI_API_KEY (otherwise the page says it isn't set up).
  const aiReady = async () => (await a.page.getByLabel("Message").count()) > 0;

  await step("Ask AI: Gemini answers a question", async () => {
    if (!(await aiReady())) return console.log("    (skipped: no GEMINI_API_KEY on this deployment)");
    await a.page.getByLabel("Message").fill("Reply with exactly one word: PONG");
    await a.page.getByRole("button", { name: "Send" }).click();
    await a.page.locator('[data-role="model"]').filter({ hasText: /PONG/i }).first().waitFor({ timeout: 60_000 });
  });

  await step("Ask AI: upload a file and ask about it", async () => {
    if (!(await aiReady())) return console.log("    (skipped: no GEMINI_API_KEY on this deployment)");
    await a.page.getByLabel("Attach files").setInputFiles(NOTES);
    await a.page.getByRole("button", { name: "Remove biology-notes.txt" }).waitFor();
    // Wait for the upload to reach Gemini (the spinner goes away and Send enables).
    await a.page.locator("form .animate-spin").waitFor({ state: "detached", timeout: 60_000 });
    await a.page.getByLabel("Message").fill("What is the secret revision word in my notes? Reply with just the word.");
    await a.page.getByRole("button", { name: "Send" }).click();
    await a.page.locator('[data-role="model"]').filter({ hasText: /ZEBRA-42/ }).first().waitFor({ timeout: 90_000 });
    // The staging copy is deleted once Gemini has the file.
    const aId = (await admin.from("profiles").select("id").eq("display_name", A.name).single()).data.id;
    const { data: left } = await admin.storage.from("ai-uploads").list(aId);
    if (left?.length) throw new Error(`${left.length} staged upload(s) were not deleted`);
  });

  await step("Ask AI: chat is kept on the device after reload", async () => {
    if (!(await aiReady())) return console.log("    (skipped: no GEMINI_API_KEY on this deployment)");
    await a.page.reload();
    await expectText(a.page, /ZEBRA-42/);
  });

  await step("log out, then log back in", async () => {
    await a.page.goto(`${BASE}/profile`);
    await a.page.getByRole("button", { name: /log out|sign out/i }).click();
    await a.page.waitForURL((u) => !u.pathname.startsWith("/profile"));
    await a.page.goto(`${BASE}/login`);
    await a.page.getByLabel("Email").fill(A.email);
    await a.page.getByLabel("Password").fill(A.password);
    await a.page.getByRole("button", { name: "Log in" }).click();
    await a.page.waitForURL(/\/home/);
  });

  await step("B leaves the squad", async () => {
    await b.page.goto(squadUrl);
    await b.page.getByRole("button", { name: "Leave squad" }).click();
    await b.page.getByRole("dialog").getByRole("button", { name: "Leave squad" }).click();
    await b.page.waitForURL((u) => u.pathname === "/squads" || u.pathname === "/home");
  });

  await step("demo user: every page loads", async () => {
    const d = await newUser();
    await d.page.goto(`${BASE}/login`);
    await d.page.getByLabel("Email").fill("demo@example.com");
    await d.page.getByLabel("Password").fill("bokamoso-demo");
    await d.page.getByRole("button", { name: "Log in" }).click();
    await d.page.waitForURL(/\/home/);
    const { data: sq } = await admin.from("squads").select("id").eq("invite_code", "STUDY247").single();
    for (const p of ["/home", "/checkin", "/squads", `/squads/${sq.id}`, `/squads/${sq.id}/chat`, `/squads/${sq.id}/room`, `/squads/${sq.id}/week`, "/badges", "/profile"]) {
      const res = await d.page.goto(BASE + p);
      if (res.status() !== 200) throw new Error(`${p} → ${res.status()}`);
      await d.page.waitForLoadState("networkidle").catch(() => {});
      if (await d.page.getByText(/Something went wrong|Application error/).count()) throw new Error(`${p} shows an error`);
    }
    await d.ctx.close();
  });

  await step("cron endpoint: rejects without secret, runs with it", async () => {
    const no = await fetch(`${BASE}/api/cron`);
    if (no.status !== 401) throw new Error(`without secret: ${no.status}`);
    const yes = await fetch(`${BASE}/api/cron`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    if (yes.status !== 200) throw new Error(`with secret: ${yes.status} ${await yes.text()}`);
  });

  await step("PWA: manifest, service worker and offline page", async () => {
    for (const p of ["/manifest.webmanifest", "/sw.js", "/offline", "/icons/icon-192.png"]) {
      const r = await fetch(BASE + p);
      if (r.status !== 200) throw new Error(`${p} → ${r.status}`);
    }
  });
} finally {
  await browser.close();
  // Clean up the throwaway users (cascades to their squads, check-ins, etc.).
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of list?.users ?? []) if (u.email?.startsWith("e2e-")) await admin.auth.admin.deleteUser(u.id);
  const { data: left } = await admin.from("squads").select("id").eq("name", "E2E Squad");
  for (const s of left ?? []) await admin.from("squads").delete().eq("id", s.id);
}

console.log(`\n${results.length - failed}/${results.length} steps passed`);
if (pageErrors.length) console.log("\nBrowser errors:\n" + [...new Set(pageErrors)].slice(0, 20).join("\n"));
process.exit(failed ? 1 : 0);
