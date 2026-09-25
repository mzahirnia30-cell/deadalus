// googleVoice.test.mjs — the Google voice engine's contract (v1.13).
//
// The shipped module is driven directly (dist/main/googleVoice.js) with a stubbed
// fetch, so what is asserted is the real request shape and the real reporting.
// The ways this feature could lie, and every one is pinned below:
//   1. claiming a transcript when Google answered with an empty candidate,
//   2. paraphrasing an HTTP failure (429 quota / 403 not-enabled) into a vague
//      "voice failed", which hides the one thing the user needs to read,
//   3. spending a request with a key that cannot work (malformed paste),
//   4. reporting a TTS success when the answer carried text and no audio,
//   5. claiming model eligibility without Google's own model list saying so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import * as fs from 'node:fs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const MODULE = path.join(root, 'dist', 'main', 'googleVoice.js');
if (!fs.existsSync(MODULE)) throw new Error('dist/main/googleVoice.js missing — run `npm run build:main` first');
const gv = require(MODULE);

const KEY = 'AIzaSyA' + 'x'.repeat(30);

/** A fetch stub that records the call and answers with the given body/status. */
function stubFetch(status, body, sink) {
  return async (u, init) => {
    sink.url = u;
    sink.init = init || {};
    return { ok: status >= 200 && status < 300, status, text: async () => body };
  };
}
function okStt(text) {
  return JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
}
function errBody(message, status) {
  return JSON.stringify({ error: { code: 0, message, status } });
}
const AUDIO_B64 = Buffer.from('RIFF....WAVEfake').toString('base64');

test('a Google AI Studio key is recognised by shape, and nothing else is', () => {
  assert.equal(gv.looksLikeGoogleKey(KEY), true);
  assert.equal(gv.looksLikeGoogleKey('  ' + KEY + '  '), true);
  assert.equal(gv.looksLikeGoogleKey('sk-proj-abcdefghijklmnopqrstuvwxyz'), false);
  assert.equal(gv.looksLikeGoogleKey('AIza-too-short'), false);
  assert.equal(gv.looksLikeGoogleKey(''), false);
  assert.equal(gv.looksLikeGoogleKey(null), false);
});

test('STT posts the audio to the dedicated transcribe model and returns its text', async () => {
  const sink = {};
  const out = await gv.googleTranscribe({
    apiKey: KEY, base64: 'QUJD', mime: 'audio/webm', language: 'fa',
    fetchImpl: stubFetch(200, okStt('  سلام دنیا  '), sink),
  });
  assert.equal(out.ok, true);
  assert.equal(out.text, 'سلام دنیا');
  assert.equal(out.model, 'gemini-3.5-transcribe');
  assert.equal(out.status, 200);
  assert.match(sink.url, /\/models\/gemini-3\.5-transcribe:generateContent\?key=/);
  assert.equal(sink.init.method, 'POST');
  const body = JSON.parse(sink.init.body);
  const parts = body.contents[0].parts;
  assert.equal(parts[1].inlineData.mimeType, 'audio/webm');
  assert.equal(parts[1].inlineData.data, 'QUJD');
  assert.match(parts[0].text, /[Tt]ranscribe/);
  assert.match(parts[0].text, /fa/, 'the language hint travels with the request');
});

test('a 429 from Google is shown with its real status and its own words', async () => {
  const message = 'Quota exceeded for quota metric generate_content_free_tier_requests';
  const out = await gv.googleTranscribe({
    apiKey: KEY, base64: 'QUJD',
    fetchImpl: stubFetch(429, errBody(message, 'RESOURCE_EXHAUSTED'), {}),
  });
  assert.equal(out.ok, false);
  assert.equal(out.status, 429);
  assert.match(out.error, /HTTP 429/);
  assert.ok(out.error.includes(message), "Google's message is quoted verbatim: " + out.error);
});

test('a 403 (model not enabled for this key) is not disguised either', async () => {
  const out = await gv.googleTts({
    apiKey: KEY, text: 'سلام',
    fetchImpl: stubFetch(403, errBody('API key not valid. Please pass a valid API key.', 'PERMISSION_DENIED'), {}),
  });
  assert.equal(out.ok, false);
  assert.equal(out.status, 403);
  assert.match(out.error, /HTTP 403/);
  assert.match(out.error, /API key not valid/);
});

test('nothing is requested with a bad key or empty audio, and no empty transcript is claimed', async () => {
  let called = 0;
  const never = async () => { called += 1; return { ok: true, status: 200, text: async () => okStt('x') }; };
  const badKey = await gv.googleTranscribe({ apiKey: 'sk-nope', base64: 'QUJD', fetchImpl: never });
  assert.equal(badKey.ok, false);
  assert.match(badKey.error, /AIza/);
  const empty = await gv.googleTranscribe({ apiKey: KEY, base64: '', fetchImpl: never });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /empty audio/);
  assert.equal(called, 0, 'no request is spent when the call cannot succeed');

  const silent = await gv.googleTranscribe({
    apiKey: KEY, base64: 'QUJD',
    fetchImpl: stubFetch(200, JSON.stringify({ candidates: [{ content: { parts: [{ text: '   ' }] } }] }), {}),
  });
  assert.equal(silent.ok, false, 'an empty candidate is an error, never an empty transcript');
  assert.match(silent.error, /no transcript/);
});


test('TTS asks for AUDIO with a prebuilt voice and returns the WAV bytes', async () => {
  const sink = {};
  const out = await gv.googleTts({
    apiKey: KEY, text: 'سلام، من ددالوس هستم',
    fetchImpl: stubFetch(200, JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: AUDIO_B64 } }] } }],
    }), sink),
  });
  assert.equal(out.ok, true);
  assert.equal(out.audioB64, AUDIO_B64);
  assert.equal(out.mime, 'audio/wav');
  assert.equal(out.model, 'gemini-3.8-flash-tts');
  assert.equal(out.voice, 'Kore');
  assert.match(sink.url, /\/models\/gemini-3\.8-flash-tts:generateContent\?key=/);
  const body = JSON.parse(sink.init.body);
  assert.deepEqual(body.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.equal(body.contents[0].parts[0].text, 'سلام، من ددالوس هستم');
});

test('a TTS answer with text but no audio is a failure, not a silent success', async () => {
  const out = await gv.googleTts({
    apiKey: KEY, text: 'سلام',
    fetchImpl: stubFetch(200, okStt('I cannot speak that.'), {}),
  });
  assert.equal(out.ok, false);
  assert.match(out.error, /no audio/);
});

test('eligibility is read from Google\u2019s own model list, never assumed', async () => {
  const sink = {};
  const list = JSON.stringify({
    models: [
      { name: 'models/gemini-3.5-transcribe' },
      { name: 'models/gemini-3.8-flash-tts' },
      { name: 'models/gemini-2.5-flash' },
    ],
  });
  const out = await gv.googleVoiceStatus({ apiKey: KEY, fetchImpl: stubFetch(200, list, sink) });
  assert.equal(out.ok, true);
  assert.equal(out.configured, true);
  assert.equal(out.stt.available, true);
  assert.equal(out.tts[0].available, true, 'the tts model in the list is available');
  assert.equal(out.tts[1].available, false, 'a model missing from the list is honestly unavailable');
  assert.equal(out.models, 3);
  assert.match(sink.url, /\/models\?pageSize=200&key=/);
  assert.equal(sink.init.method, 'GET', 'the free list call is a GET — no generation is spent');

  let calls = 0;
  const noKey = await gv.googleVoiceStatus({ apiKey: '', fetchImpl: async () => { calls += 1; return { ok: true, status: 200, text: async () => list }; } });
  assert.equal(noKey.ok, false);
  assert.equal(noKey.keyShape, false);
  assert.match(noKey.error, /AIza/);
  assert.equal(calls, 0, 'a malformed/missing key never reaches the network');
});

test('the helpers refuse to invent content: non-JSON bodies, text-only TTS, parsing', () => {
  assert.equal(gv.extractText('not json at all'), '');
  assert.equal(gv.extractAudio(okStt('only text')), null);
  assert.deepEqual(gv.extractAudio(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { data: 'AAA', mimeType: 'audio/wav' } }] } }],
  })), { data: 'AAA', mime: 'audio/wav' });
  assert.deepEqual(gv.parseModelNames('<!doctype html>'), []);
  assert.deepEqual(gv.parseModelNames(JSON.stringify({ models: [{ name: 'models/a' }, { name: 'b' }] })), ['a', 'b']);
  const e = gv.googleErrorText(500, 'gateway exploded');
  assert.match(e, /HTTP 500/);
  assert.match(e, /gateway exploded/);
  assert.match(gv.googleErrorText(429, errBody('slow down', 'RESOURCE_EXHAUSTED')), /slow down/);
});
