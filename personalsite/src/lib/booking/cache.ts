import "server-only";
import { Redis } from "@upstash/redis";

// A small key-value cache: Upstash Redis when UPSTASH_REDIS_REST_URL and
// UPSTASH_REDIS_REST_TOKEN are set (shared by every serverless instance),
// otherwise memory in this process.

type Entry = { value: unknown; expires: number };
const memory = new Map<string, Entry>();

let redis: Redis | null | undefined;
function getRedis() {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const r = getRedis();
  if (r) {
    try {
      return (await r.get<T>(key)) ?? null;
    } catch (e) {
      console.warn("[meet] cache read failed", e);
      return null;
    }
  }
  const hit = memory.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    memory.delete(key);
    return null;
  }
  return hit.value as T;
}

export async function cacheSet(key: string, value: unknown, seconds: number) {
  const r = getRedis();
  if (r) {
    try {
      await r.set(key, value, { ex: Math.max(1, Math.round(seconds)) });
    } catch (e) {
      console.warn("[meet] cache write failed", e);
    }
    return;
  }
  memory.set(key, { value, expires: Date.now() + seconds * 1000 });
  if (memory.size > 500) {
    const now = Date.now();
    for (const [k, v] of memory) if (v.expires < now) memory.delete(k);
  }
}

/** Fixed-window counter. Returns false once `limit` is passed in the window. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const bucket = `meet:rl:${key}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;
  const r = getRedis();
  if (r) {
    try {
      const n = await r.incr(bucket);
      if (n === 1) await r.expire(bucket, windowSeconds);
      return n <= limit;
    } catch {
      return true;
    }
  }
  const hit = memory.get(bucket);
  const n = ((hit && hit.expires > Date.now() ? (hit.value as number) : 0) ?? 0) + 1;
  memory.set(bucket, { value: n, expires: Date.now() + windowSeconds * 1000 });
  return n <= limit;
}
