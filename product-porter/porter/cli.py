"""CLI: python -m porter <command> …"""

from __future__ import annotations

import argparse
import json
import sys

from . import config as config_mod
from . import profiles


def _dump(data) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def _load(args) -> config_mod.Config:
    return config_mod.load_config(getattr(args, "config", None))


def cmd_init(args) -> int:
    path = config_mod.init_config(args.config)
    print(f"config written: {path}")
    print("edit `sites` + `destination`, then run `python -m porter plan <site>`")
    return 0


def cmd_sites(args) -> int:
    cfg = _load(args)
    for name, site in cfg.sites.items():
        print(f"- {name}: {site.base_url} (discovery={site.discovery.mode})")
    dest = cfg.destination.base_url or "(unset)"
    print(f"destination: {dest}  image_mode={cfg.destination.image_mode}")
    return 0


def cmd_plan(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    _dump(agent.plan(args.site))
    return 0


def cmd_discover(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    _dump(agent.discover(args.site, limit=args.limit))
    return 0


def cmd_extract(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    _dump(agent.extract_products(args.site, limit=args.limit,
                                 download_images=not args.no_images))
    return 0


def cmd_dry_run(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    _dump(agent.dry_run(args.site, limit=args.limit))
    return 0


def cmd_import(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    if not args.apply:
        _dump(agent.dry_run(args.site, limit=args.limit))
        print("\n--apply وارد کردن واقعی را انجام می‌دهد (dry-run بالا بدون تماس API است).")
        return 0
    _dump(agent.apply_import(args.site, limit=args.limit))
    return 0


def cmd_sync(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    _dump(agent.sync_prices(args.site, limit=args.limit, apply=args.apply))
    return 0


def cmd_report(args) -> int:
    from .agent import Agent

    cfg = _load(args)
    agent = Agent(cfg)
    kinds = ("discover", "extract", "dry-run", "import", "sync-prices")
    out = {k: agent.store.last_run(k) for k in kinds}
    _dump(out)
    return 0


def cmd_profile(args) -> int:
    cfg = _load(args)
    if args.action == "list":
        for p in sorted(cfg.profiles_dir.glob("*.json")):
            print(f"- {p.stem}")
        return 0
    if args.action == "show":
        _dump(profiles.load_profile(cfg.profiles_dir, args.site))
        return 0
    if args.action == "set":
        prof = profiles.load_profile(cfg.profiles_dir, args.site)
        if args.field not in profiles.FIELDS:
            print(f"unknown field {args.field!r}; valid: {', '.join(profiles.FIELDS)}",
                  file=sys.stderr)
            return 2
        profiles.set_selector(prof, args.field, args.selector, attr=args.attr or "")
        path = profiles.save_profile(cfg.profiles_dir, prof)
        print(f"saved {path}")
        return 0
    return 2


def cmd_price_sync(args) -> int:
    from .httpclient import RequestsFetcher
    from .pricesync import run

    cfg = _load(args)
    fetcher = RequestsFetcher(rate_limit=0.5)
    report = run(cfg, fetcher, apply=args.apply, limit=args.limit,
                 policy=args.policy, sources=args.source,
                 fuzzy=not args.no_fuzzy, max_apply=args.max_apply)
    _dump({k: report[k] for k in ("kind", "policy", "apply", "max_apply",
                                  "market_models", "source_products", "stats",
                                  "errors", "report")})
    if report.get("applied"):
        _dump({"applied": report["applied"]})
    if not args.apply:
        print("")
        print("پیش‌نمایش (dry-run): هیچ تغییری اعمال نشد. برای اعمال: --apply")
    return 0


def cmd_chat(args) -> int:
    from .web import serve

    cfg = _load(args)
    serve(cfg, host=args.host, port=args.port)
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="porter",
        description="product-porter: انتقال محصول از سایت مبدأ به ووکامرس",
    )
    p.add_argument("--config", help="path to config.json", default=None)
    sub = p.add_subparsers(dest="command", required=True)

    def add(name, fn, help_):
        sp = sub.add_parser(name, help=help_)
        sp.set_defaults(fn=fn)
        return sp

    add("init", cmd_init, "config.json الگو بساز")
    add("sites", cmd_sites, "سایت‌های پیکربندی‌شده را نشان بده")
    add("report", cmd_report, "آخرین اجراها را نشان بده")

    sp = add("plan", cmd_plan, "برنامه‌ی اجرایی برای یک سایت")
    sp.add_argument("site")

    sp = add("discover", cmd_discover, "کشف URL محصولات (sitemap/listing)")
    sp.add_argument("site")
    sp.add_argument("--limit", type=int, default=None)

    sp = add("extract", cmd_extract, "استخراج + نرمال‌سازی + دانلود عکس")
    sp.add_argument("site")
    sp.add_argument("--limit", type=int, default=None)
    sp.add_argument("--no-images", action="store_true", help="دانلود عکس را رد کن")

    sp = add("dry-run", cmd_dry_run, "پیش‌نمایش تغییرات بدون تماس API")
    sp.add_argument("site")
    sp.add_argument("--limit", type=int, default=None)

    sp = add("import", cmd_import, "وارد کردن به ووکامرس (پیش‌فرض dry-run)")
    sp.add_argument("site")
    sp.add_argument("--limit", type=int, default=None)
    sp.add_argument("--apply", action="store_true", help="واقعاً در ووکامرس اعمال کن")

    sp = add("sync-prices", cmd_sync, "به‌روزرسانی قیمت/موجودی محصولات واردشده")
    sp.add_argument("site")
    sp.add_argument("--limit", type=int, default=None)
    sp.add_argument("--apply", action="store_true", help="تغییرات را اعمال کن")

    sp = add("profile", cmd_profile, "selectorهای یادگیرنده‌ی هر سایت")
    sp.add_argument("action", choices=["list", "show", "set"])
    sp.add_argument("site")
    sp.add_argument("field", nargs="?", default="")
    sp.add_argument("selector", nargs="?", default="")
    sp.add_argument("--attr", default="", help="attribute خوانده‌شود (مثلاً src)")

    sp = add("price-sync", cmd_price_sync,
             "قیمت‌ها را با بازار مقایسه کن (پیش‌فرض dry-run)")
    sp.add_argument("--apply", action="store_true",
                    help="قیمت‌ها را واقعاً در ووکامرس به‌روزرسانی کن")
    sp.add_argument("--limit", type=int, default=None)
    sp.add_argument("--policy", default=None, choices=["median", "match_min",
                                                       "match_max", "undercut"])
    sp.add_argument("--source", action="append", default=None,
                    help="نام سایت منبع (چندبار قابل تکرار)")
    sp.add_argument("--no-fuzzy", action="store_true",
                    help="تطبیق فازی تیتر را خاموش کن")
    sp.add_argument("--max-apply", type=int, default=None,
                    help="حداکثر تعداد محصولی که در این اجرا واقعاً تغییر می‌کند "
                         "(بقیه در گزارش deferred می‌شوند)")

    sp = add("chat", cmd_chat, "چت‌باکس وب را روی پورت بده")
    sp.add_argument("--host", default="127.0.0.1")
    sp.add_argument("--port", type=int, default=8787)
    return p


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "profile" and args.action == "set" and not (
            args.field and args.selector):
        parser.error("profile set <site> <field> <selector>")
    try:
        return args.fn(args)
    except (FileNotFoundError, KeyError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
