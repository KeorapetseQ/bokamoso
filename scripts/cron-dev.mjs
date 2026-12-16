// Local stand-in for a scheduler: calls the cron endpoint every 5 minutes.
//   npm run cron:dev   (with `npm run dev` running in another terminal)
const url = `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/api/cron`;
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("Set CRON_SECRET in .env.local first.");
  process.exit(1);
}

async function tick() {
  try {
    const res = await fetch(url, { headers: { authorization: `Bearer ${secret}` } });
    console.log(new Date().toLocaleTimeString(), res.status, await res.text());
  } catch (e) {
    console.error(new Date().toLocaleTimeString(), "cron call failed:", e.message);
  }
}

await tick();
setInterval(tick, 5 * 60 * 1000);
