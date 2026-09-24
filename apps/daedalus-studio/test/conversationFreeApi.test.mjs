// conversationFreeApi.test.mjs — the conversation must run on FREE, KEYLESS
// APIs end-to-end (user directive 2026-09-23: "از api براش استفاده کن اونم
// رایگان"). Offline source contracts — no network needed:
//   1. main's rescue list MIRRORS renderer BUILTIN_FREE_MODELS (drift = fail)
//   2. both ai:chat and ai:chat-stream walk the rescue, honestly gated
//   3. TTS survives flaky edge responses: segments + 3 attempts + buffered emit
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

function grab(src, name) {
  const i = src.indexOf(name);
  assert.ok(i >= 0, 'declaration not found: ' + name);
  const a = src.indexOf('[', i);
  const b = src.indexOf(']', a);
  assert.ok(a >= 0 && b > a, 'array literal not found for ' + name);
  return src
    .slice(a + 1, b)
    .split(',')
    .map((s) => s.trim().replace(/^'/, '').replace(/'$/, ''))
    .filter(Boolean);
}

test('keyless rescue list mirrors the renderer builtin (single source of truth)', () => {
  const main = grab(read('src/main/ai.ts'), 'KEYLESS_FREE_MODELS');
  const renderer = grab(read('src/renderer/services/aiService.ts'), 'BUILTIN_FREE_MODELS');
  assert.deepEqual(main, renderer, 'main and renderer free-model lists drifted apart');
  assert.ok(main.length >= 3, 'a one-model list is not a rescue');
});

test('both chat paths walk the rescue, and a real failure is never masked', () => {
  const ai = read('src/main/ai.ts');
  assert.ok((ai.match(/withRescue/g) || []).length >= 3, 'definition + ai:chat + ai:chat-stream');
  assert.ok(ai.includes('KEYLESS_FREE_BASE'), 'free gateway base exists');
  assert.ok(ai.includes("type: 'openai'"), 'rescue retargets anthropic-type keyless configs correctly');
  assert.ok(ai.includes('if (!rescuable) throw err'), 'non-retryable errors surface verbatim');
  assert.ok(ai.includes('PAID_MODEL_AUTH_REQUIRED'), 'the observed 401 is the documented reason');
  assert.ok(ai.includes('keyless free model'), 'stream reports the switch honestly to the user');
});

test('TTS: sentence segments, 3 attempts each, chunks buffered until success', () => {
  const tts = read('python/tts_service.py');
  assert.ok(tts.includes('def _segments('), 'segmenter exists');
  assert.ok(tts.includes('for attempt in range(3)'), 'per-segment retry ladder');
  assert.ok(tts.includes('failed after 3 attempts'), 'honest failure naming the segment');
  assert.ok(tts.includes('buf.append'), 'chunks buffered so a retry cannot double-speak');
  assert.ok(tts.includes('\"type\": \"end\"') || tts.includes('"type": "end"'), 'end marker kept');
});
