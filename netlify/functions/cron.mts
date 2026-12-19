// Netlify scheduled function: calls the app's reminder / weekly-recap job every 10 minutes.
// CRON_SECRET comes from Netlify's environment settings; URL is set by Netlify to the site's main address.
export default async function cron(): Promise<Response> {
  const site = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!site || !secret) {
    console.error("cron: URL or CRON_SECRET is not set");
    return new Response("not configured", { status: 500 });
  }

  const res = await fetch(`${site}/api/cron`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const body = await res.text();
  console.log(`cron: /api/cron → ${res.status} ${body.slice(0, 300)}`);
  return new Response(null, { status: res.ok ? 200 : 502 });
}

export const config = { schedule: "*/10 * * * *" };
