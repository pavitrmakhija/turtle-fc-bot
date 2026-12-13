import { Redis } from "ioredis";
import type { EphemeralStore } from "./types.js";

/** In-memory TTL fallback store used when Redis is disabled or unavailable in dev. */
export class MemoryStore implements EphemeralStore {
  private readonly entries = new Map<string, { value: string; expiresAt: number | null }>();

  async get(key: string): Promise<string | null> {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.entries.set(key, { value, expiresAt });
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const current = await this.get(key);
    const next = (current ? Number.parseInt(current, 10) || 0 : 0) + 1;
    const existing = this.entries.get(key);
    const expiresAt = existing?.expiresAt ?? Date.now() + ttlSeconds * 1000;
    this.entries.set(key, { value: String(next), expiresAt });
    return next;
  }

  async del(key: string): Promise<void> {
    this.entries.delete(key);
  }

  async close(): Promise<void> {
    this.entries.clear();
  }
}

/** Redis-backed ephemeral state store for spawn counters, active spawns, and UI state. */
export class RedisStore implements EphemeralStore {
  private readonly redis: Redis;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      lazyConnect: true,
    });
  }

  async connect(): Promise<void> {
    await this.redis.connect();
  }

  async get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.redis.set(key, value, "EX", ttlSeconds);
      return;
    }
    await this.redis.set(key, value);
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const next = await this.redis.incr(key);
    if (next === 1) {
      await this.redis.expire(key, ttlSeconds);
    }
    return next;
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

/** Connects to Redis when configured, falling back to MemoryStore if unreachable. */
export async function createStore(redisUrl?: string): Promise<EphemeralStore> {
  if (!redisUrl) {
    console.warn("[store] REDIS_URL not set; using in-memory store.");
    return new MemoryStore();
  }

  const store = new RedisStore(redisUrl);
  try {
    await store.connect();
    console.log("[store] Connected to Redis.");
    return store;
  } catch (err) {
    console.warn("[store] Redis unavailable, falling back to in-memory store:", (err as Error).message);
    return new MemoryStore();
  }
}
