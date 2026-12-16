import { io } from "next/cache";

/**
 * The current time for request-time rendering. Awaiting io() tells Next.js the
 * value must not be captured in a prerendered shell (it would go stale).
 */
export async function requestNow(): Promise<Date> {
  await io();
  return new Date();
}
