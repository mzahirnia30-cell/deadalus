// permissions — the agent's power switches. Persisted in settings.json under
// agentPermissions; every tool in the loop checks them via helpers here.
// The switches are the UI's source of truth AND the gates the agent sees.
'use strict';

export type PermissionKey =
  | 'autopilot' | 'folders' | 'web' | 'computer' | 'revit' | 'memory' | 'rawThinking' | 'mcpServers'
  | 'images' | 'truth';

export interface PermissionMeta {
  key: PermissionKey;
  labelFa: string;
  labelEn: string;
  descFa: string;
  descEn: string;
  danger?: boolean;
  default: boolean;
}

export const PERMISSION_META: PermissionMeta[] = [
  { key: 'autopilot', labelFa: 'پیشران قطعی', labelEn: 'Design autopilot', default: false,
    descFa: 'خاموش (پیش‌فرض): مدل زبانی رهبری می‌کند و موتور قطعی فقط یک ابزار است. روشن: درخواست‌های طراحی مستقیم به موتور قطعی می‌روند.', descEn: 'OFF (default): the LLM drives and the deterministic engine is just a tool. ON: design briefs skip the LLM and run the deterministic engine directly.' },
  { key: 'folders', labelFa: 'پوشه‌ها', labelEn: 'Project folders', default: true,
    descFa: 'خواندن و نوشتن فقط داخل پوشه‌هایی که با 📁 اضافه کرده‌ای.', descEn: 'Read/write only inside folders you granted with 📁.' },
  { key: 'web', labelFa: 'اینترنت', labelEn: 'Web access', default: true,
    descFa: 'جستجو و خواندن صفحات وب، دانلود فایل، استخراج پروژه ArchDaily.', descEn: 'Search, read pages, download files, extract ArchDaily projects.' },
  { key: 'computer', labelFa: 'دسترسی کامل رایانه', labelEn: 'Computer access', default: false, danger: true,
    descFa: 'اجرای دستورات ترمینال و دسترسی به کل فایل‌سیستم — سوئیچ = رضایت تو؛ همه‌چیز در پنل فرایند ثبت می‌شود.', descEn: 'Run terminal commands and reach the whole filesystem — the switch IS your consent; everything is logged in the run panel.' },
  { key: 'revit', labelFa: 'اجرای Revit', labelEn: 'Revit execution', default: true,
    descFa: 'ساخت واقعی مدل در Revit از طریق پل WebSocket.', descEn: 'Actually build models in Revit through the WebSocket bridge.' },
  { key: 'memory', labelFa: 'حافظه خودکار', labelEn: 'Auto memory', default: true,
    descFa: 'ایجنت بتواند نکات مهم را خودش در حافظه ذخیره کند.', descEn: 'The agent may save important notes to memory by itself.' },
  { key: 'rawThinking', labelFa: 'داده کامل فرایند', labelEn: 'Raw thinking data', default: false,
    descFa: 'نمایش کامل و بدون برش خروجی ابزارها و JSON ارسالی مدل.', descEn: 'Show untruncated tool outputs and the exact tool JSON the model emitted.' },
  { key: 'mcpServers', labelFa: 'سرورهای MCP', labelEn: 'MCP servers', default: true,
    descFa: 'اجازهٔ فراخوانی ابزارهای همهٔ سرورهای MCP فعال (شامل سرورهایی که خودت اضافه می‌کنی).', descEn: 'Allow calling tools from every enabled MCP server — including custom ones you add.' },
  { key: 'truth', labelFa: 'حقیقت‌گویی (Veritas)', labelEn: 'Truth mode (Veritas)', default: true,
    descFa: 'روشن: همهٔ ایجنت‌ها موظف‌اند هر ادعا را با شاهد بگویند و اپ ادعاهای بدون شاهد را مهر می‌زند. خاموش: رفتار آزاد.', descEn: 'ON: every agent must back claims with evidence and the app stamps unsupported claims. OFF: free-form behaviour.' },
  { key: 'images', labelFa: 'تولید تصویر', labelEn: 'Image generation', default: true,
    descFa: 'ساخت رندر و تصویر مفهوم با مدل‌های تصویری پرووایدر (Nano Banana Pro و گپت‌ایمیج). تصویر فقط وقتی موفق است که بایت واقعی برگردد؛ در غیر این صورت پیام دقیق پرووایدر نشان داده می‌شود.', descEn: 'Create concept renders with the provider\u2019s image models (Nano Banana Pro, GPT-image). A call succeeds only when real bytes come back; otherwise the provider\u2019s exact message is shown.' },
];

export type PermissionState = Record<PermissionKey, boolean>;

const DEFAULTS: PermissionState = PERMISSION_META.reduce((acc, m) => {
  acc[m.key] = m.default;
  return acc;
}, {} as PermissionState);

function bridge(): { getSettings?: () => Promise<Record<string, unknown>>; saveSettings?: (s: unknown) => Promise<unknown> } | null {
  const api: unknown = typeof window !== 'undefined' ? (window as unknown as { electronAPI?: unknown }).electronAPI : undefined;
  if (api && typeof api === 'object') return api as typeof bridge extends () => infer R ? R : never;
  return null;
}

export function sanitizePermissions(raw: unknown): PermissionState {
  const out = { ...DEFAULTS };
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    for (const m of PERMISSION_META) {
      if (typeof rec[m.key] === 'boolean') out[m.key] = rec[m.key] as boolean;
    }
  }
  return out;
}

export async function loadPermissions(): Promise<PermissionState> {
  const api = bridge();
  if (!api?.getSettings) return { ...DEFAULTS };
  try {
    const raw = await api.getSettings();
    return sanitizePermissions(raw.agentPermissions);
  } catch {
    return { ...DEFAULTS };
  }
}

export async function savePermission(key: PermissionKey, value: boolean): Promise<PermissionState> {
  const api = bridge();
  if (!api?.getSettings || !api?.saveSettings) throw new Error('Desktop bridge unavailable — permissions need the desktop app.');
  const raw = await api.getSettings();
  const current = sanitizePermissions(raw.agentPermissions);
  const next: PermissionState = { ...current, [key]: value };
  await api.saveSettings({ ...raw, agentPermissions: next });
  return next;
}

export function denialMessage(key: PermissionKey): string {
  const meta = PERMISSION_META.find((m) => m.key === key);
  return `Permission OFF: ${meta ? meta.labelEn : key}. Flip the "${meta ? meta.labelEn : key}" power switch in the 🛡 Permissions drawer.`;
}
