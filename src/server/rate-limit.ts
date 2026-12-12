import "server-only";
import { isIP } from "node:net";
import { ApiFailure } from "./http";

const WINDOW_MS = 60_000;
const MAX_BUCKETS = 1024;
export function createChatLimiter() {
  const buckets = new Map<string, { count: number; expires: number }>();
  return (request: Request, now = Date.now()) => {
    // Enable only behind a proxy overwriting X-Real-IP, with Node inaccessible directly.
    const candidate = request.headers.get("x-real-ip") ?? "";
    const key = process.env.TRUST_PROXY === "true" && isIP(candidate) ? candidate : "shared";
    for (const [id, bucket] of buckets) if (bucket.expires <= now) buckets.delete(id);
    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= MAX_BUCKETS) throw new ApiFailure(429, "RATE_LIMITED", "Лимит запросов. Повторите через минуту.");
      bucket = { count: 0, expires: now + WINDOW_MS };
      buckets.set(key, bucket);
    }
    if (++bucket.count > 20) throw new ApiFailure(429, "RATE_LIMITED", "Лимит запросов. Повторите через минуту.");
  };
}
export const limitChat = createChatLimiter();
