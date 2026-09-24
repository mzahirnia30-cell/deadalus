// dedupe — the deduplication engine. Repeated tool outputs and messages are
// the #1 token waster; normalized hashing collapses them. Near-duplicate
// rules (for lessons/facts) avoid growing the DB with paraphrases.
'use strict';

function normalize(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[«»"'\u200c]/g, '')
    .trim();
}

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Stable content hash for a tool result / message / block. */
export function contentHash(s: string): string {
  return fnv1a(normalize(s));
}

/** True if `s` duplicates any of `seen` (exact after normalization). */
export function isDuplicate(s: string, seen: Set<string>): boolean {
  return seen.has(contentHash(s));
}

/** Record a string as seen. */
export function remember(s: string, seen: Set<string>): void {
  seen.add(contentHash(s));
}

/** Jaccard similarity on word sets — cheap near-duplicate score. */
export function similarity(a: string, b: string): number {
  const wa = new Set(normalize(a).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const wb = new Set(normalize(b).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  if (!wa.size || !wb.size) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter++;
  return inter / (wa.size + wb.size - inter);
}

/** Keep only messages that are not duplicates of earlier ones (order-preserving). */
export function dedupeList(items: string[], threshold = 0.92): string[] {
  const out: string[] = [];
  const hashes = new Set<string>();
  for (const it of items) {
    if (isDuplicate(it, hashes)) continue;
    const nearDup = out.some((o) => similarity(o, it) >= threshold);
    if (nearDup) continue;
    remember(it, hashes);
    out.push(it);
  }
  return out;
}
