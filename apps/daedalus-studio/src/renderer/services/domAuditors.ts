// Real DOM audits - deterministic checks executed against the live document.
// No heuristics hand-waved: every finding includes the selector and the
// measured value that triggered it.

export interface Finding {
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  selector: string;
  value?: string;
  fix?: string;
}

export interface AuditCore {
  auditId: string;
  findings: Finding[];
  passed: number;
  score: number;
}

export interface AuditResult extends AuditCore {
  auditId: string;
  score: number; // 0-100
  findings: Finding[];
  passed: number;
  durationMs: number;
}

function visible(el: Element): boolean {
  const r = el as HTMLElement;
  if (!r.isConnected) return false;
  const style = window.getComputedStyle(r);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  const rect = r.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function shortSelector(el: Element): string {
  if (el.id) return '#' + el.id;
  const cls = (el.className && typeof el.className === 'string') ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
  return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
}

function relLuminance(rgb: [number, number, number]): number {
  const chan = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(rgb[0]) + 0.7152 * chan(rgb[1]) + 0.0722 * chan(rgb[2]);
}

function parseRgb(color: string): [number, number, number] | null {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color);
  return m ? [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)] : null;
}

function contrastRatio(fg: string, bg: string): number | null {
  const a = parseRgb(fg);
  const b = parseRgb(bg);
  if (!a || !b) return null;
  const l1 = relLuminance(a);
  const l2 = relLuminance(b);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return Math.round(ratio * 100) / 100;
}

function effectiveBg(el: Element): string {
  let node: Element | null = el;
  while (node) {
    const bg = window.getComputedStyle(node).backgroundColor;
    if (bg && !bg.startsWith('rgba(0, 0, 0, 0)') && bg !== 'transparent') return bg;
    node = node.parentElement;
  }
  return 'rgb(255, 255, 255)';
}

// ---------------- Accessibility ----------------
export function auditAccessibility(): AuditCore {
  const findings: Finding[] = [];
  let passed = 0;

  const controls = Array.from(document.querySelectorAll('button, [role="button"], a, input, select, textarea')).filter(visible);
  for (const el of controls) {
    const text = (el.textContent || '').trim();
    const label = el.getAttribute('aria-label') || el.getAttribute('title');
    const labelledBy = el.getAttribute('aria-labelledby');
    if (!text && !label && !labelledBy && !(el as HTMLInputElement).placeholder) {
      findings.push({ severity: 'critical', title: 'Control has no accessible name', detail: 'Interactive element exposes no text, aria-label or title to assistive tech.', selector: shortSelector(el), fix: 'Add aria-label or visible text.' });
    } else {
      passed++;
    }
  }

  const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]), select, textarea')).filter(visible);
  for (const el of inputs) {
    const id = (el as HTMLInputElement).id;
    const hasLabel = id && document.querySelector('label[for="' + id + '"]');
    if (!hasLabel && !el.getAttribute('aria-label') && !(el as HTMLInputElement).placeholder) {
      findings.push({ severity: 'warning', title: 'Input without label', detail: 'Form field has no associated label element.', selector: shortSelector(el), fix: 'Add <label for=...> or aria-label.' });
    } else {
      passed++;
    }
  }

  const dots = Array.from(document.querySelectorAll('.status-dot, [class*="status"]')).filter(visible);
  for (const el of dots) {
    const text = (el.textContent || '').trim();
    const siblingHasText = el.nextElementSibling && (el.nextElementSibling.textContent || '').trim().length > 0;
    if (!text && !siblingHasText && !el.getAttribute('aria-label')) {
      findings.push({ severity: 'warning', title: 'Status shown by color only', detail: 'Indicator conveys state through color without text or shape difference.', selector: shortSelector(el), fix: 'Add aria-label or accompanying text.' });
    } else {
      passed++;
    }
  }

  const noLang = !document.documentElement.getAttribute('lang');
  if (noLang) {
    findings.push({ severity: 'info', title: 'Missing document language', detail: '<html> has no lang attribute.', selector: 'html', fix: 'Set lang="en".' });
  } else {
    passed++;
  }

  const critical = findings.filter((f) => f.severity === 'critical').length;
  const warning = findings.filter((f) => f.severity === 'warning').length;
  const total = Math.max(1, critical * 3 + warning + passed);
  const score = Math.max(0, Math.round(100 - (critical * 3 + warning) / total * 100));
  return { auditId: 'accessibility', findings, passed, score };
}

// ---------------- Color contrast ----------------
export function auditColors(): AuditCore {
  const findings: Finding[] = [];
  let passed = 0;
  const seen = new Set<string>();

  const textEls = Array.from(document.querySelectorAll('body *')).filter((el) => visible(el) && (el.textContent || '').trim().length > 0 && el.children.length === 0).slice(0, 400);
  for (const el of textEls) {
    const style = window.getComputedStyle(el);
    const ratio = contrastRatio(style.color, effectiveBg(el));
    if (ratio === null) continue;
    const fontSize = parseFloat(style.fontSize);
    const isLarge = fontSize >= 24 || (fontSize >= 18.66 && parseInt(style.fontWeight, 10) >= 700);
    const min = isLarge ? 3 : 4.5;
    const key = style.color + '|' + effectiveBg(el);
    if (ratio < min && !seen.has(key)) {
      seen.add(key);
      findings.push({ severity: ratio < 3 ? 'critical' : 'warning', title: 'Low contrast text (' + ratio + ':1)', detail: 'Needs ' + min + ':1 minimum' + (isLarge ? ' (large text)' : '') + '.', selector: shortSelector(el), value: style.color + ' on ' + effectiveBg(el), fix: 'Darken text or lighten background to reach ' + min + ':1.' });
    } else if (ratio >= min) {
      passed++;
    }
  }

  const critical = findings.filter((f) => f.severity === 'critical').length;
  const warning = findings.filter((f) => f.severity === 'warning').length;
  const checked = passed + findings.length;
  const score = checked === 0 ? 100 : Math.max(0, Math.round(100 - (critical * 12 + warning * 6) / Math.max(1, checked / 10)));
  return { auditId: 'colors', findings, passed, score };
}

// ---------------- Typography ----------------
export function auditTypography(): AuditCore {
  const findings: Finding[] = [];
  let passed = 0;
  const sizes = new Map<string, number>();

  const textEls = Array.from(document.querySelectorAll('body *')).filter((el) => visible(el) && (el.textContent || '').trim().length > 0 && el.children.length === 0).slice(0, 400);
  for (const el of textEls) {
    const style = window.getComputedStyle(el);
    const fs = parseFloat(style.fontSize);
    const lh = parseFloat(style.lineHeight);
    const ratio = isNaN(lh) ? 0 : lh / fs;

    const key = fs.toFixed(1);
    sizes.set(key, (sizes.get(key) || 0) + 1);

    if (fs < 12) {
      findings.push({ severity: 'warning', title: 'Text below 12px', detail: 'Rendered at ' + fs.toFixed(1) + 'px - hard to read.', selector: shortSelector(el), value: fs.toFixed(1) + 'px', fix: 'Use at least 12px.' });
    }
    if (ratio > 0 && ratio < 1.4 && (el.textContent || '').trim().length > 40) {
      findings.push({ severity: 'warning', title: 'Tight line-height (' + ratio.toFixed(2) + ')', detail: 'Long body text should have line-height >= 1.4.', selector: shortSelector(el), value: ratio.toFixed(2), fix: 'Increase line-height.' });
    } else {
      passed++;
    }
  }

  const sizeList = Array.from(sizes.entries()).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]));
  if (sizeList.length > 8) {
    findings.push({ severity: 'info', title: 'Fragmented type scale (' + sizeList.length + ' sizes)', detail: 'Histogram: ' + sizeList.map(([k, n]) => k + 'px x' + n).join(', '), selector: 'body', fix: 'Consolidate onto a smaller token scale.' });
  }

  const score = Math.max(0, 100 - findings.filter((f) => f.severity === 'warning').length * 8 - findings.filter((f) => f.severity === 'info').length * 3);
  return { auditId: 'typography', findings, passed, score };
}

// ---------------- Layout ----------------
export function auditLayout(): AuditCore {
  const findings: Finding[] = [];
  let passed = 0;
  const vw = document.documentElement.clientWidth;

  const all = Array.from(document.querySelectorAll('body *')).filter(visible).slice(0, 600);
  for (const el of all) {
    const rect = el.getBoundingClientRect();
    if (rect.width > vw + 2) {
      findings.push({ severity: 'critical', title: 'Horizontal overflow', detail: 'Element is ' + Math.round(rect.width) + 'px wide; viewport is ' + vw + 'px.', selector: shortSelector(el), value: Math.round(rect.width) + 'px', fix: 'Constrain width or allow wrap.' });
    } else {
      passed++;
    }
  }

  const narrow = all.filter((el) => el.children.length === 0 && (el.textContent || '').trim().length >= 30).slice(0, 10);
  for (const el of narrow) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 200 && rect.width > 0) {
      findings.push({ severity: 'info', title: 'Cramped text container', detail: 'Long text in a ' + Math.round(rect.width) + 'px container reads poorly.', selector: shortSelector(el), value: Math.round(rect.width) + 'px', fix: 'Widen container or shorten copy.' });
    } else {
      passed++;
    }
  }

  const score = Math.max(0, 100 - findings.filter((f) => f.severity === 'critical').length * 25 - findings.filter((f) => f.severity === 'info').length * 4);
  return { auditId: 'layout', findings, passed, score };
}

// ---------------- UI polish ----------------
export function auditUIPolish(): AuditCore {
  const findings: Finding[] = [];
  let passed = 0;

  const clickables = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="checkbox"], select')).filter(visible);
  for (const el of clickables) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 28 && rect.height < 28) {
      findings.push({ severity: 'warning', title: 'Hit area too small', detail: 'Clickable element is ' + Math.round(rect.width) + 'x' + Math.round(rect.height) + 'px.', selector: shortSelector(el), value: Math.round(rect.width) + 'x' + Math.round(rect.height), fix: 'Expand padding to reach a 28px minimum.' });
    } else {
      passed++;
    }
  }

  const rounded = Array.from(document.querySelectorAll('[class*="rounded"]')).filter(visible).slice(0, 120);
  for (const el of rounded) {
    const r = window.getComputedStyle(el).borderRadius;
    const px = parseFloat(r);
    if (px > 0 && px < 4) {
      findings.push({ severity: 'info', title: 'Near-flat radius', detail: 'border-radius of ' + r + ' reads as an accident rather than intent.', selector: shortSelector(el), value: r, fix: 'Use 0 or the 8px token.' });
      break;
    }
  }

  const score = Math.max(0, 100 - findings.filter((f) => f.severity === 'warning').length * 10 - findings.filter((f) => f.severity === 'info').length * 4);
  return { auditId: 'ui-polish', findings, passed, score };
}

// ---------------- Writing ----------------
export function auditWriting(): AuditCore {
  const findings: Finding[] = [];
  let passed = 0;

  const buttons = Array.from(document.querySelectorAll('button')).filter(visible);
  const caps = new Set<string>();
  for (const b of buttons) {
    const t = (b.textContent || '').trim();
    if (!t) continue;
    const words = t.split(/\s+/).filter(Boolean);
    const isTitle = words.every((w) => w[0] === w[0].toUpperCase());
    caps.add(isTitle ? 'title' : 'sentence');
  }
  if (caps.size > 1) {
    findings.push({ severity: 'info', title: 'Mixed button capitalization', detail: 'Some buttons use Title Case, others sentence case.', selector: 'main', fix: 'Pick one convention for all buttons.' });
  } else {
    passed++;
  }

  const errors = Array.from(document.querySelectorAll('[class*="error"], [role="alert"]')).filter(visible);
  for (const el of errors) {
    const t = (el.textContent || '').trim();
    if (t && t.length < 12) {
      findings.push({ severity: 'warning', title: 'Vague error message', detail: '"' + t + '" does not tell the user what to do next.', selector: shortSelector(el), fix: 'State what failed and the next action.' });
    } else {
      passed++;
    }
  }

  const placeholders = Array.from(document.querySelectorAll('input[placeholder]')).filter(visible);
  for (const el of placeholders) {
    const ph = (el as HTMLInputElement).placeholder.trim();
    const label = document.querySelector('label[for="' + (el as HTMLInputElement).id + '"]');
    if (label && (label.textContent || '').trim() === ph) {
      findings.push({ severity: 'info', title: 'Placeholder repeats label', detail: 'Placeholder adds nothing over the visible label.', selector: shortSelector(el), fix: 'Show an example value instead.' });
    } else {
      passed++;
    }
  }

  const score = Math.max(0, 100 - findings.filter((f) => f.severity === 'warning').length * 10 - findings.filter((f) => f.severity === 'info').length * 5);
  return { auditId: 'writing', findings, passed, score };
}

export type AuditId = 'accessibility' | 'colors' | 'typography' | 'layout' | 'ui-polish' | 'writing' | 'interface';

export function runAudit(id: AuditId): AuditResult {
  const started = performance.now();
  const runners: Record<string, () => AuditCore> = {
    accessibility: auditAccessibility,
    colors: auditColors,
    typography: auditTypography,
    layout: auditLayout,
    'ui-polish': auditUIPolish,
    writing: auditWriting,
  };

  if (id === 'interface') {
    const parts = Object.entries(runners).map(([k, fn]) => ({ id: k, ...fn() }));
    const findings = parts.flatMap((p) => p.findings.map((f) => ({ ...f, title: '[' + p.id + '] ' + f.title })));
    const order: Record<string, number> = { critical: 0, warning: 1, info: 2 };
    findings.sort((a, b) => order[a.severity] - order[b.severity]);
    const score = Math.round(parts.reduce((s, p) => s + p.score, 0) / parts.length);
    return { auditId: 'interface', score, findings, passed: parts.reduce((s, p) => s + p.passed, 0), durationMs: Math.round(performance.now() - started) };
  }

  const r = runners[id]();
  return { ...r, durationMs: Math.round(performance.now() - started) };
}
