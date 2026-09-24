// contextCache — LRU + TTL cache for expensive context (tool payloads,
// fetched pages). Capped in bytes and entries; a hit avoids a re-fetch and a
// re-bill. Pure in-memory per session.
'use strict';

interface Entry { value: string; ts: number; bytes: number }

const MAX_ENTRIES = 200;
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const DEFAULT_TTL_MS = 30 * 60 * 1000;

export class ContextCache {
  private map = new Map<string, Entry>();
  private bytes = 0;

  get(key: string, ttlMs = DEFAULT_TTL_MS): string | null {
    const e = this.map.get(key);
    if (!e) return null;
    if (Date.now() - e.ts > ttlMs) { this.drop(key); return null; }
    // LRU touch
    this.map.delete(key);
    this.map.set(key, e);
    return e.value;
  }

  set(key: string, value: string): void {
    this.drop(key);
    const bytes = value.length * 2;
    if (bytes > MAX_BYTES / 2) return; // single value too big — skip caching
    this.map.set(key, { value, ts: Date.now(), bytes });
    this.bytes += bytes;
    while (this.map.size > MAX_ENTRIES || this.bytes > MAX_BYTES) {
      const oldest = this.map.keys().next().value as string | undefined;
      if (!oldest) break;
      this.drop(oldest);
    }
  }

  private drop(key: string): void {
    const e = this.map.get(key);
    if (e) { this.bytes -= e.bytes; this.map.delete(key); }
  }

  get size(): number { return this.map.size; }
  clear(): void { this.map.clear(); this.bytes = 0; }
}

export const contextCache = new ContextCache();
