// webAccess — real internet access for the chat agent (gated by the `web`
// permission, re-read per call). Search via DuckDuckGo HTML (no API key),
// readable page fetch, binary download into a granted folder, and the
// ArchDaily project extractor. SSRF guard in webText.urlGuard; private
// targets additionally allowed only when `computer` is ON.
'use strict';
import { ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { loadSettings } from './settingsFile';
import { checkPathSandbox, sandboxErrorMessage } from './sandbox';
import { readPermissions, readGrantedFolders } from './systemAccess';
import { urlGuard, htmlToText, extractTitle, extractArchDaily, parseDuckDuckGo } from './webText';

const FETCH_TIMEOUT_MS = 15000;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_RETURN = 20000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 DAEDALUS-Studio/1.2';

function webAllowed(): { ok: true } | { ok: false; reason: string } {
  return readPermissions().web ? { ok: true } : { ok: false, reason: 'permission-off:web' };
}

function allowPrivateTargets(): boolean {
  return readPermissions().computer;
}

async function guardedFetch(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { 'User-Agent': UA, 'Accept-Language': 'en,fa;q=0.8', ...(init?.headers || {}) },
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readCapped(res: Response, cap: number): Promise<{ buf: Buffer; truncated: boolean }> {
  const reader = res.body?.getReader();
  if (!reader) return { buf: Buffer.alloc(0), truncated: false };
  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    total += value.byteLength;
    if (total >= cap) { truncated = true; void reader.cancel().catch(() => undefined); break; }
  }
  try { reader.releaseLock(); } catch { /* closed */ }
  return { buf: Buffer.concat(chunks).subarray(0, cap), truncated };
}

export function registerWebAccessHandlers(): void {
  // ---- web:search ----------------------------------------------------------------
  ipcMain.handle('web:search', async (_, query: string) => {
    const g = webAllowed();
    if (!g.ok) return { ok: false, reason: g.reason };
    const q = String(query || '').trim();
    if (!q) return { ok: false, reason: 'Empty search query.' };
    try {
      const res = await guardedFetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { method: 'GET' });
      if (!res.ok) return { ok: false, reason: 'Search engine returned HTTP ' + res.status };
      const { buf } = await readCapped(res, MAX_TEXT_BYTES);
      const results = parseDuckDuckGo(buf.toString('utf-8'));
      return { ok: true, results };
    } catch (err) {
      return { ok: false, reason: 'Search failed: ' + (err instanceof Error ? err.message : String(err)) };
    }
  });

  // ---- web:fetch (readable text of a page) -----------------------------------------
  ipcMain.handle('web:fetch', async (_, rawUrl: string) => {
    const g = webAllowed();
    if (!g.ok) return { ok: false, reason: g.reason };
    const guard = urlGuard(String(rawUrl || ''), allowPrivateTargets());
    if (!guard.ok) return { ok: false, reason: guard.error };
    try {
      const res = await guardedFetch(guard.url, { method: 'GET', headers: { Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8' } });
      if (!res.ok) return { ok: false, reason: 'HTTP ' + res.status + ' for ' + guard.url };
      const { buf, truncated } = await readCapped(res, MAX_TEXT_BYTES);
      const ctype = res.headers.get('content-type') || '';
      const isHtml = /text\/html|application\/xhtml/i.test(ctype) || /^\s*</.test(buf.toString('utf-8', 0, 64));
      const text = isHtml ? htmlToText(buf.toString('utf-8')) : buf.toString('utf-8');
      return {
        ok: true,
        url: guard.url,
        title: isHtml ? extractTitle(buf.toString('utf-8')) : '',
        contentType: ctype,
        bytes: buf.length,
        truncated,
        text: text.slice(0, MAX_TEXT_RETURN),
      };
    } catch (err) {
      return { ok: false, reason: 'Fetch failed: ' + (err instanceof Error ? err.message : String(err)) };
    }
  });

  // ---- web:download (binary into a granted folder) ----------------------------------
  ipcMain.handle('web:download', async (_, rawUrl: string, destPath: string) => {
    const g = webAllowed();
    if (!g.ok) return { ok: false, reason: g.reason };
    const guard = urlGuard(String(rawUrl || ''), allowPrivateTargets());
    if (!guard.ok) return { ok: false, reason: guard.error };
    const check = checkPathSandbox(String(destPath || ''), readGrantedFolders(), {
      allowAll: readPermissions().computer,
      foldersPermission: readPermissions().folders,
    });
    if (!check.ok) return { ok: false, reason: sandboxErrorMessage(check.reason) };
    try {
      if (fs.existsSync(destPath)) return { ok: false, reason: 'Refusing to overwrite existing file: ' + destPath };
      const res = await guardedFetch(guard.url, { method: 'GET' });
      if (!res.ok) return { ok: false, reason: 'HTTP ' + res.status + ' for ' + guard.url };
      const { buf, truncated } = await readCapped(res, MAX_DOWNLOAD_BYTES);
      if (truncated) return { ok: false, reason: 'File exceeds the 25 MB download cap.' };
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, buf);
      return { ok: true, path: destPath, bytes: buf.length, contentType: res.headers.get('content-type') || '' };
    } catch (err) {
      return { ok: false, reason: 'Download failed: ' + (err instanceof Error ? err.message : String(err)) };
    }
  });

  // ---- web:archdaily (structured project extraction) --------------------------------
  ipcMain.handle('web:archdaily', async (_, rawUrl: string) => {
    const g = webAllowed();
    if (!g.ok) return { ok: false, reason: g.reason };
    const guard = urlGuard(String(rawUrl || ''), allowPrivateTargets());
    if (!guard.ok) return { ok: false, reason: guard.error };
    try {
      const res = await guardedFetch(guard.url, { method: 'GET', headers: { Accept: 'text/html' } });
      if (!res.ok) return { ok: false, reason: 'HTTP ' + res.status + ' for ' + guard.url };
      const { buf, truncated } = await readCapped(res, MAX_TEXT_BYTES);
      const html = buf.toString('utf-8');
      const data = extractArchDaily(html);
      return { ok: true, url: guard.url, truncated, ...data, textBody: data.body };
    } catch (err) {
      return { ok: false, reason: 'ArchDaily fetch failed: ' + (err instanceof Error ? err.message : String(err)) };
    }
  });
}
