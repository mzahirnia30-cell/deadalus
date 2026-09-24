// webText — pure HTML→text extraction and URL guard (no node imports;
// compiles standalone for unit tests). Used by main/webAccess.ts.
'use strict';

const BLOCK_TAGS = /<\/?(p|div|section|article|header|footer|main|aside|nav|h[1-6]|li|tr|table|ul|ol|blockquote|figure|figcaption|pre|br|hr)\b/gi;

/**
 * Blocks loopback/private-network targets (SSRF guard). `allowPrivate` lifts it
 * only when the `computer` switch is ON — that switch IS the consent.
 */
export function urlGuard(rawUrl: string, allowPrivate = false): { ok: true; url: string; hostname: string; protocol: string } | { ok: false; error: string } {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Invalid URL: ' + String(rawUrl).slice(0, 200) };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, error: 'Only http/https URLs are allowed (got ' + u.protocol + ').' };
  }
  if (!allowPrivate) {
    const h = u.hostname.toLowerCase();
    const loopback = h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.local');
    if (loopback) return { ok: false, error: 'Blocked: private/loopback host. Flip the "Computer" switch to allow local targets.' };
    // 10.x, 172.16-31.x, 192.168.x, 169.254.x link-local, and 0.x by dotted-quad check
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (m) {
      const oct = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
      if (oct.some((n) => n > 255)) return { ok: false, error: 'Blocked: invalid IP host.' };
      const privateIp =
        oct[0] === 10 ||
        oct[0] === 127 ||
        oct[0] === 0 ||
        (oct[0] === 172 && oct[1] >= 16 && oct[1] <= 31) ||
        (oct[0] === 192 && oct[1] === 168) ||
        (oct[0] === 169 && oct[1] === 254);
      if (privateIp) return { ok: false, error: 'Blocked: private IP ranges are not reachable. Flip the "Computer" switch to allow local targets.' };
    }
  }
  return { ok: true, url: u.toString(), hostname: u.hostname, protocol: u.protocol };
}

/** Strip scripts/styles/comments, convert block tags to newlines, decode entities. */
export function htmlToText(html: string): string {
  if (!html) return '';
  return decodeEntities(
    String(html)
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(BLOCK_TAGS, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
  ).trim();
}

export function decodeEntities(s: string): string {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, d) => {
      try { return String.fromCodePoint(Number(d)); } catch { return ''; }
    });
}

/** Extract the <title> of an HTML document. */
export function extractTitle(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '');
  return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}

/**
 * ArchDaily project extraction — pulls the visible metadata + article body
 * from a project page. Selectors are deliberately loose (the site is JS-heavy);
 * anything missing is honestly absent from the result, never guessed.
 */
export function extractArchDaily(html: string): {
  title: string;
  architects: string;
  location: string;
  year: string;
  body: string;
  imageUrls: string[];
} {
  const src = String(html || '');
  const title = extractTitle(src).replace(/\s*\|\s*ArchDaily.*$/i, '').trim();
  const meta = (name: string): string => {
    const re = new RegExp('<meta[^>]+(?:name|property)=["\']' + name + '["\'][^>]+content=["\']([^"\']*)["\']', 'i');
    const mm = re.exec(src);
    return mm ? decodeEntities(mm[1]).trim() : '';
  };
  const ogTitle = meta('og:title').replace(/\s*\|\s*ArchDaily.*$/i, '').trim();
  const architects = meta('architects') || meta('article:author') || meta('author');
  const location = meta('location') || meta('article:section');
  const year = meta('article:published_time').slice(0, 4);
  const imageUrls: string[] = [];
  const imgRe = /<img[^>]+src=["\']([^"']+)["\']/gi;
  let im: RegExpExecArray | null;
  while ((im = imgRe.exec(src)) && imageUrls.length < 12) {
    const url = im[1];
    if (/^https?:\/\//.test(url) && !/logo|avatar|sprite|icon/i.test(url)) imageUrls.push(url);
  }
  const body = htmlToText(src).slice(0, 20000);
  return {
    title: title || ogTitle,
    architects,
    location,
    year,
    body,
    imageUrls,
  };
}

/** Parse a DuckDuckGo HTML results page into {title,url,snippet} entries. */
export function parseDuckDuckGo(html: string): Array<{ title: string; url: string; snippet: string }> {
  const src = String(html || '');
  const out: Array<{ title: string; url: string; snippet: string }> = [];
  const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) && out.length < 10) {
    let url = decodeEntities(m[1]);
    // DDG wraps results in a redirect (//duckduckgo.com/l/?uddg=<encoded>)
    const uddg = /[?&]uddg=([^&]+)/.exec(url);
    if (uddg) {
      try { url = decodeURIComponent(uddg[1]); } catch { /* keep raw */ }
    }
    if (url.startsWith('//')) url = 'https:' + url;
    const title = htmlToText(m[2]);
    if (title && /^https?:\/\//.test(url)) out.push({ title, url, snippet: '' });
  }
  // Snippets live in result__snippet blocks, index-aligned with the links above.
  const snipRe = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let i = 0;
  while (i < out.length) {
    const sm = snipRe.exec(src);
    if (!sm) break;
    out[i].snippet = htmlToText(sm[1]);
    i++;
  }
  return out;
}
