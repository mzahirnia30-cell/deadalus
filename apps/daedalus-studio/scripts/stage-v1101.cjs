const fs = require('fs');
const path = require('path');
const { stageRelease } = require('./release-stage.mjs');

const NOTES = `## v1.10.1 — رفع کرش استارتاپ (Maximum call stack size exceeded)

### علت
تابع \`inv()\` در preload به‌جای صدا زدن \`ipcRenderer.invoke\` خودش را صدا می‌زد
(بازگشت بی‌نهایت). اولین IPC (مثل settings:get هنگام لانچ) استک را پر می‌کرد
و رندرر با همان اروری که گزارش شد می‌مرد. چون همه — چت، وویس، تم — از همین
bridge رد می‌شوند، عملاً کل اپ مرده بود.

### فیکس‌ها
- preload: \`return inv(...)\` → \`return ipcRenderer.invoke(...)\` (+ تست رگرسیون
  در securityContract که بازگشت را assert می‌کند)
- chatStore drainPending: حذف \`queue.shift()\` (جهش مستقیم state) و جایگزینی با
  destructure immutable — در شرایط مسابقه پیام گم نمی‌شود
- AgentTeams: \`isRunning\` از خود store گرفته شد (\`runningAgentIds.size > 0\`)
- assetsStore: تایپ \`uploadBuffer\` به interface اضافه شد (typecheck سبز)

### فیچرهای از قبل موجود که حالا فعال‌اند (نیازی به کد جدید ندارند)
- صف پیام حین اجرا (pendingByConv + UI «در صف» با دکمه حذف)
- سؤال گزینه‌ای ایجنت (ask_user + کارت گزینه‌ها + پاسخ آزاد)
- وویس محلی: whisper (STT) + edge-tts (TTS) با fallback صادقانه — مسیرش همان
  bridge بود که حالا زنده است
- امنیت: allowlist، sandbox، CSP، contextIsolation — همه تست‌ها سبز (61+8+PASS)

### تست‌ها
- typecheck: سبز (0 خطا)
- agentSim (شبیه‌ساز): 8/8
- security + voice + sandbox + update + provider-audit: 61/61
- agent-teams harness: ALL AGENT FLOWS PASS
`;

stageRelease({ version: '1.10.1', notes: NOTES }).then(
  (r) => console.log(JSON.stringify(r, null, 2)),
  (e) => { console.error('STAGE FAILED:', e.message); process.exit(1); }
);
