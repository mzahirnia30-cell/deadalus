"""Chat box over the agent: stdlib HTTP server, RTL Persian UI, job polling.

Read-only commands (status/help/plan/report) answer immediately; long-running
commands (discover/extract/dry-run/import/sync) run in a background thread and
are polled through ``/api/job/<id>``.
"""

from __future__ import annotations

import json
import re
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import profiles
from .agent import Agent
from .config import Config


class Jobs:
    def __init__(self):
        self._jobs: dict[str, dict] = {}
        self._lock = threading.Lock()

    def create(self, kind: str, site: str) -> str:
        jid = f"{int(time.time() * 1000)}-{kind}-{len(self._jobs) + 1}"
        with self._lock:
            self._jobs[jid] = {
                "id": jid, "kind": kind, "site": site, "status": "running",
                "started": time.strftime("%H:%M:%S"), "result": None, "error": None,
            }
        return jid

    def finish(self, jid: str, result=None, error: str | None = None) -> None:
        with self._lock:
            job = self._jobs.get(jid)
            if job:
                job["status"] = "error" if error else "done"
                job["result"] = result
                job["error"] = error

    def get(self, jid: str) -> dict | None:
        with self._lock:
            return self._jobs.get(jid)

    def recent(self) -> list[dict]:
        with self._lock:
            return list(self._jobs.values())[-10:][::-1]


def _site_in(text: str, sites: dict) -> str | None:
    for name in sites:
        if re.search(rf"\b{re.escape(name)}\b", text):
            return name
    return None


def _limit_in(text: str) -> int | None:
    m = re.search(r"(\d+)\s*$", text.strip())
    if m:
        n = int(m.group(1))
        if 0 < n < 100000:
            return n
    return None


def route_command(text: str, cfg: Config) -> tuple[str, str | None, int | None]:
    """Return (command, site, limit). command in HELP/STATUS/.../UNKNOWN."""
    t = text.strip().lower()
    site = _site_in(t, cfg.sites)
    limit = _limit_in(t)
    if not t or t in ("help", "?", "راهنما", "کمک"):
        return "help", None, None
    if t in ("status", "وضعیت", "state"):
        return "status", None, None
    if t in ("report", "گزارش", "لاگ"):
        return "report", None, None
    if t.startswith(("plan", "برنامه", "پلن")):
        return "plan", site, None
    if t.startswith(("discover", "کاوش", "کشف", "بگیر", "لینک‌ها")):
        return "discover", site, limit
    if t.startswith(("extract", "استخراج", "بخوان")):
        return "extract", site, limit
    if t.startswith(("dry-run", "dryrun", "پیش‌نمایش", "دیف", "پیش‌نمایش وارد کردن")):
        return "dry-run", site, limit
    if t.startswith(("sync", "همگام", "قیمت")):
        return "sync", site, limit
    if t.startswith(("import", "وارد", "apply", "اجرا کن")):
        return "import", site, limit
    if t.startswith(("profile", "پروفایل", "سلکتور")):
        return "profile", site, None
    return "unknown", site, None


HELP_TEXT = (
    "دستورات:\n"
    "• وضعیت / status — آمار کاتالوگ\n"
    "• برنامه <site> / plan — گام‌های بعدی\n"
    "• کاوش <site> [n] / discover — کشف URL محصولات\n"
    "• استخراج <site> [n] / extract — خواندن فیلدها + دانلود عکس\n"
    "• پیش‌نمایش <site> [n] / dry-run — دیف بدون تماس API\n"
    "• وارد کن <site> [n] / import — اعمال در ووکامرس\n"
    "• قیمت <site> / sync — به‌روزرسانی قیمت‌ها\n"
    "• پروفایل <site> / profile — selectorهای یادگیرنده\n"
    "• گزارش / report — آخرین اجراها"
)


class Handler(BaseHTTPRequestHandler):
    server_version = "PorterChat/0.1"
    cfg: Config = None  # type: ignore
    jobs: Jobs = None   # type: ignore

    # ------------------------------------------------------------ helpers

    def _json(self, data, status: int = 200) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _html(self, text: str) -> None:
        body = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):  # quieter logs
        pass

    # ------------------------------------------------------------- routes

    def do_GET(self):
        if self.path == "/" or self.path.startswith("/index"):
            self._html(PAGE)
            return
        if self.path == "/api/state":
            self._json(self._state())
            return
        if self.path.startswith("/api/job/"):
            jid = self.path.rsplit("/", 1)[-1]
            job = self.jobs.get(jid)
            self._json(job or {"id": jid, "status": "unknown"}, 200 if job else 404)
            return
        self._json({"error": "not found"}, 404)

    def do_POST(self):
        if self.path != "/api/command":
            self._json({"error": "not found"}, 404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            self._json({"error": "bad json"}, 400)
            return
        text = str(payload.get("text") or "")
        cmd, site, limit = route_command(text, self.cfg)
        try:
            resp = self._dispatch(cmd, site, limit, text)
        except Exception as exc:
            traceback.print_exc()
            self._json({"ok": False, "reply": f"خطا: {exc}"}, 500)
            return
        self._json({"ok": True, "command": cmd, **resp})

    # ----------------------------------------------------------- dispatch

    def _state(self) -> dict:
        agent = Agent(self.cfg)
        return {
            "sites": list(self.cfg.sites),
            "counts": agent.store.counts(),
            "runs": {k: agent.store.last_run(k) for k in
                     ("discover", "extract", "dry-run", "import", "sync-prices")},
            "jobs": self.jobs.recent(),
        }

    def _dispatch(self, cmd: str, site: str | None, limit: int | None,
                  text: str) -> dict:
        if cmd == "help":
            return {"reply": HELP_TEXT}
        if cmd == "unknown":
            return {"reply": f"دستور ناشناخته: {text!r}\n\n{HELP_TEXT}"}
        if cmd in ("status", "report"):
            state = self._state()
            if cmd == "status":
                counts = state["counts"] or {}
                lines = [f"سایت {s}: {c}" for s, c in counts.items()] or ["(کاتالوگ خالی است)"]
                return {"reply": "وضعیت:\n" + "\n".join(lines)}
            lines = []
            for kind, run in state["runs"].items():
                if run:
                    lines.append(f"{kind} @ {run['finished_at']}: "
                                 f"{json.dumps(run['summary'], ensure_ascii=False)[:180]}")
            return {"reply": "آخرین اجراها:\n" + ("\n".join(lines) or "(هنوز اجرایی نیست)")}
        if not site:
            return {"reply": f"نام سایت لازم است. سایت‌ها: {', '.join(self.cfg.sites)}"}
        agent = Agent(self.cfg)
        if cmd == "plan":
            return {"reply": json.dumps(agent.plan(site), ensure_ascii=False, indent=2)}
        if cmd == "profile":
            prof = profiles.load_profile(self.cfg.profiles_dir, site)
            sel = {k: v for k, v in prof["selectors"].items() if v}
            conf = prof.get("confidence", {})
            lines = [f"{k}: {v}  (confidence={conf.get(k)})" for k, v in sel.items()]
            return {"reply": f"پروفایل {site}:\n" + ("\n".join(lines) or "(selector تنظیم نشده)")}

        # long-running -> background job
        jobs = self.jobs
        cfg = self.cfg

        jid = jobs.create(cmd, site)

        def run():
            try:
                ag = Agent(cfg)
                if cmd == "discover":
                    result = ag.discover(site, limit=limit)
                elif cmd == "extract":
                    result = ag.extract_products(site, limit=limit)
                elif cmd == "dry-run":
                    result = ag.dry_run(site, limit=limit)
                elif cmd == "import":
                    result = ag.apply_import(site, limit=limit)
                elif cmd == "sync":
                    result = ag.sync_prices(site, limit=limit, apply=False)
                else:
                    result = {"error": f"unhandled {cmd}"}
                jobs.finish(jid, result=result)
            except Exception as exc:
                traceback.print_exc()
                jobs.finish(jid, error=str(exc))

        threading.Thread(target=run, daemon=True).start()
        names = {"discover": "کاوش", "extract": "استخراج", "dry-run": "پیش‌نمایش",
                 "import": "وارد کردن", "sync": "همگرسازی قیمت"}
        return {"job_id": jid, "reply": f"«{names.get(cmd, cmd)}» برای {site} شروع شد — نتیجه را پول می‌کنم."}


PAGE = """<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>product-porter chat</title>
<style>
  :root { --bg:#0f1115; --card:#171a21; --accent:#4f8cff; --user:#1e2a44; --text:#e7e9ee; --muted:#8b93a7; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:Vazirmatn, Tahoma, "Segoe UI", sans-serif; background:var(--bg); color:var(--text); }
  header { padding:14px 18px; background:var(--card); border-bottom:1px solid #232734;
           display:flex; justify-content:space-between; align-items:center; }
  header b { color:var(--accent); }
  #log { max-width:860px; margin:0 auto; padding:18px; display:flex; flex-direction:column; gap:10px; }
  .msg { padding:10px 14px; border-radius:12px; white-space:pre-wrap; line-height:1.7; font-size:14px; }
  .bot  { background:var(--card); border:1px solid #232734; align-self:stretch; }
  .user { background:var(--user); border:1px solid #2d3c63; align-self:flex-start; max-width:80%; }
  .sys  { background:transparent; color:var(--muted); font-size:12px; text-align:center; }
  .chips { max-width:860px; margin:0 auto; padding:0 18px 6px; display:flex; gap:8px; flex-wrap:wrap; }
  .chip { background:var(--card); border:1px solid #2a2f3d; color:var(--muted);
          border-radius:999px; padding:6px 12px; font-size:12px; cursor:pointer; }
  .chip:hover { border-color:var(--accent); color:var(--text); }
  form { position:sticky; bottom:0; background:var(--bg); max-width:860px; margin:0 auto;
         padding:12px 18px 18px; display:flex; gap:8px; }
  input { flex:1; background:var(--card); border:1px solid #2a2f3d; color:var(--text);
          border-radius:10px; padding:12px 14px; font-size:14px; outline:none; }
  input:focus { border-color:var(--accent); }
  button { background:var(--accent); color:#fff; border:0; border-radius:10px;
           padding:0 18px; font-size:14px; cursor:pointer; }
  .spin { display:inline-block; width:10px; height:10px; border:2px solid var(--accent);
          border-top-color:transparent; border-radius:50%; animation:sp 1s linear infinite; }
  @keyframes sp { to { transform:rotate(360deg); } }
</style>
</head>
<body>
<header><b>product-porter</b><span id="stats" style="color:var(--muted);font-size:12px"></span></header>
<div class="chips" id="chips"></div>
<div id="log"></div>
<form id="f"><input id="cmd" placeholder="دستور را بنویس… (مثلاً: کاوش example 100)" autocomplete="off"><button>ارسال</button></form>
<script>
const log = document.getElementById('log');
const polls = {};
function add(text, cls) {
  const d = document.createElement('div');
  d.className = 'msg ' + (cls || 'bot');
  d.textContent = text;
  log.appendChild(d);
  window.scrollTo(0, document.body.scrollHeight);
  return d;
}
async function state() {
  try {
    const s = await (await fetch('/api/state')).json();
    const parts = [];
    for (const [site, c] of Object.entries(s.counts || {})) {
      parts.push(site + ': ' + Object.entries(c).map(([k,v]) => k+'='+v).join(', '));
    }
    document.getElementById('stats').textContent = parts.join(' | ') || 'کاتالوگ خالی';
  } catch (e) {}
}
function pollJob(jid, bubble) {
  polls[jid] = setInterval(async () => {
    try {
      const j = await (await fetch('/api/job/' + jid)).json();
      if (j.status === 'done') {
        clearInterval(polls[jid]);
        bubble.textContent = '✅ ' + j.kind + ' @ ' + j.site + '\\n' + JSON.stringify(j.result, null, 2);
        state();
      } else if (j.status === 'error') {
        clearInterval(polls[jid]);
        bubble.textContent = '❌ ' + j.error;
        state();
      }
    } catch (e) {}
  }, 1200);
}
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('cmd');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  add(text, 'user');
  const pending = add('در حال اجرا…', 'bot');
  try {
    const r = await (await fetch('/api/command', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({text})
    })).json();
    pending.textContent = r.reply || JSON.stringify(r, null, 2);
    if (r.job_id) { pending.textContent = r.reply + '  '; const s=document.createElement('span'); s.className='spin'; pending.appendChild(s); pollJob(r.job_id, pending); }
  } catch (err) { pending.textContent = '❌ ' + err; }
  state();
});
async function boot() {
  const s = await (await fetch('/api/state')).json();
  const chips = ['وضعیت', 'گزارش', ...s.sites.map(x => 'برنامه ' + x)];
  const box = document.getElementById('chips');
  chips.forEach(c => {
    const b = document.createElement('div');
    b.className = 'chip'; b.textContent = c;
    b.onclick = () => { document.getElementById('cmd').value = c; document.getElementById('cmd').focus(); };
    box.appendChild(b);
  });
  add('سلام! من ایجنت انتقال محصول هستم. از «وضعیت» شروع کن یا نام سایت را با دستور بفرست.', 'bot');
  state();
  setInterval(state, 8000);
}
boot();
</script>
</body>
</html>
"""


def serve(cfg: Config, host: str = "127.0.0.1", port: int = 8787) -> None:
    Handler.cfg = cfg
    Handler.jobs = Jobs()
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"chat box: http://{host}:{port}   (Ctrl+C to stop)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")
    finally:
        httpd.server_close()
