"""Project configuration: source sites + WooCommerce destination.

``config.json`` lives at the project root; credentials prefer environment
variables (WC_URL / WC_KEY / WC_SECRET) so secrets stay out of the file.
"""

from __future__ import annotations

import copy
import json
import os
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = PROJECT_ROOT / "config.json"

TEMPLATE = {
    "sites": {
        "example": {
            "base_url": "https://shop.example.com",
            "default_currency": "TOMAN",
            "rate_limit_seconds": 0.5,
            "respect_robots": True,
            "headers": {},
            "discovery": {
                "mode": "sitemap",  # sitemap | listing | urls
                "sitemap_url": "/sitemap.xml",
                "include": r"/product/",   # regex every product URL must match
                "exclude": "",
                "listing_urls": [],
                "next_pattern": "",        # regex with 1 group -> next page href
                "link_selector": "a",      # css selector for links on listing pages
                "max_pages": 20,
                "max_urls": 5000,
                "urls": [],
            },
        }
    },
    "destination": {
        "base_url": "https://my-store.example",  # or env WC_URL
        "image_mode": "remote",  # remote = reference source URL | upload = push to media library
        "product_status": "draft",  # draft | publish
        "batch_size": 20,
        "timeout_seconds": 30,
    },
    "images": {
        "dir": "data/images",
        "max_bytes": 15728640,
    },
    "store_path": "data/porter.db",
    "reports_dir": "reports",
    "profiles_dir": "profiles",
    "llm": {
        "enabled": False,
        "base_url": "",   # or env PORTER_LLM_BASE_URL (OpenAI-compatible)
        "model": "",      # or env PORTER_LLM_MODEL
        "api_key": "",    # or env PORTER_LLM_API_KEY
    },
}


@dataclass
class DiscoveryCfg:
    mode: str = "sitemap"
    sitemap_url: str = "/sitemap.xml"
    include: str = ""
    exclude: str = ""
    listing_urls: list[str] = field(default_factory=list)
    next_pattern: str = ""
    link_selector: str = "a"
    max_pages: int = 20
    max_urls: int = 5000
    urls: list[str] = field(default_factory=list)


@dataclass
class SiteCfg:
    name: str
    base_url: str
    discovery: DiscoveryCfg = field(default_factory=DiscoveryCfg)
    default_currency: str = ""
    price_divisor: float = 1.0   # e.g. 10 to turn IRR source prices into Toman
    rate_limit_seconds: float = 0.5
    respect_robots: bool = True
    headers: dict = field(default_factory=dict)


@dataclass
class DestinationCfg:
    base_url: str = ""
    key: str = ""          # WC consumer key (prefer env WC_KEY)
    secret: str = ""       # WC consumer secret (prefer env WC_SECRET)
    image_mode: str = "remote"
    product_status: str = "draft"
    batch_size: int = 20
    timeout_seconds: int = 30


@dataclass
class LLMCfg:
    enabled: bool = False
    base_url: str = ""
    model: str = ""
    api_key: str = ""


@dataclass
class PriceSyncCfg:
    sources: list[str] = field(default_factory=list)
    policy: str = "median"
    undercut_percent: float = 1.0
    min_change_percent: float = 0.5
    max_change_percent: float = 30.0
    round_to: int = 1000
    fuzzy_threshold: float = 0.6


@dataclass
class Config:
    path: Path
    root: Path
    sites: dict[str, SiteCfg] = field(default_factory=dict)
    destination: DestinationCfg = field(default_factory=DestinationCfg)
    llm: LLMCfg = field(default_factory=LLMCfg)
    price_sync: PriceSyncCfg = field(default_factory=PriceSyncCfg)
    images_dir: Path = PROJECT_ROOT / "data" / "images"
    images_max_bytes: int = 15 * 1024 * 1024
    store_path: Path = PROJECT_ROOT / "data" / "porter.db"
    reports_dir: Path = PROJECT_ROOT / "reports"
    profiles_dir: Path = PROJECT_ROOT / "profiles"
    raw: dict = field(default_factory=dict)

    def site(self, name: str) -> SiteCfg:
        if name not in self.sites:
            known = ", ".join(sorted(self.sites)) or "(none)"
            raise KeyError(f"unknown site {name!r}; configured sites: {known}")
        return self.sites[name]


def _resolve(root: Path, value: str, default: Path) -> Path:
    if not value:
        return default
    p = Path(value)
    return p if p.is_absolute() else (root / p)


def load_env_file(path: Path) -> dict[str, str]:
    """Minimal ``.env`` reader (no dependency).

    ``KEY=VALUE`` per line, ``#`` comments and surrounding quotes stripped.
    Values are copied into ``os.environ`` **only when that variable is unset and
    the value is non-empty**, so a real environment variable always wins and a
    blank placeholder never shadows ``config.json``. Returns everything found.
    """
    found: dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return found
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip("'\"")
        if not key:
            continue
        found[key] = value
        if value and not os.environ.get(key):
            os.environ[key] = value
    return found


def load_config(path: str | Path | None = None) -> Config:
    cfg_path = Path(path) if path else CONFIG_PATH
    if not cfg_path.exists():
        raise FileNotFoundError(
            f"config not found: {cfg_path} — run `python -m porter init` first"
        )
    root = cfg_path.resolve().parent
    load_env_file(root / ".env")     # secrets stay out of config.json
    raw = json.loads(cfg_path.read_text(encoding="utf-8"))

    sites: dict[str, SiteCfg] = {}
    for name, s in (raw.get("sites") or {}).items():
        d = s.get("discovery") or {}
        sites[name] = SiteCfg(
            name=name,
            base_url=(s.get("base_url") or "").rstrip("/"),
            discovery=DiscoveryCfg(
                mode=d.get("mode", "sitemap"),
                sitemap_url=d.get("sitemap_url", "/sitemap.xml"),
                include=d.get("include", ""),
                exclude=d.get("exclude", ""),
                listing_urls=list(d.get("listing_urls") or []),
                next_pattern=d.get("next_pattern", ""),
                link_selector=d.get("link_selector", "a"),
                max_pages=int(d.get("max_pages", 20)),
                max_urls=int(d.get("max_urls", 5000)),
                urls=list(d.get("urls") or []),
            ),
            default_currency=s.get("default_currency", ""),
            price_divisor=float(s.get("price_divisor", 1.0)),
            rate_limit_seconds=float(s.get("rate_limit_seconds", 0.5)),
            respect_robots=bool(s.get("respect_robots", True)),
            headers=dict(s.get("headers") or {}),
        )

    d = raw.get("destination") or {}
    destination = DestinationCfg(
        base_url=os.environ.get("WC_URL") or d.get("base_url", ""),
        key=d.get("key", ""),
        secret=d.get("secret", ""),
        image_mode=d.get("image_mode", "remote"),
        product_status=d.get("product_status", "draft"),
        batch_size=int(d.get("batch_size", 20)),
        timeout_seconds=int(d.get("timeout_seconds", 30)),
    )

    l = raw.get("llm") or {}
    llm = LLMCfg(
        enabled=bool(l.get("enabled", False)),
        base_url=os.environ.get("PORTER_LLM_BASE_URL") or l.get("base_url", ""),
        model=os.environ.get("PORTER_LLM_MODEL") or l.get("model", ""),
        api_key=os.environ.get("PORTER_LLM_API_KEY") or l.get("api_key", ""),
    )

    ps = raw.get("price_sync") or {}
    price_sync = PriceSyncCfg(
        sources=list(ps.get("sources") or []),
        policy=ps.get("policy", "median"),
        undercut_percent=float(ps.get("undercut_percent", 1.0)),
        min_change_percent=float(ps.get("min_change_percent", 0.5)),
        max_change_percent=float(ps.get("max_change_percent", 30.0)),
        round_to=int(ps.get("round_to", 1000)),
        fuzzy_threshold=float(ps.get("fuzzy_threshold", 0.6)),
    )

    images = raw.get("images") or {}
    return Config(
        path=cfg_path,
        root=root,
        sites=sites,
        destination=destination,
        llm=llm,
        price_sync=price_sync,
        images_dir=_resolve(root, images.get("dir", ""), root / "data" / "images"),
        images_max_bytes=int(images.get("max_bytes", 15 * 1024 * 1024)),
        store_path=_resolve(root, raw.get("store_path", ""), root / "data" / "porter.db"),
        reports_dir=_resolve(root, raw.get("reports_dir", ""), root / "reports"),
        profiles_dir=_resolve(root, raw.get("profiles_dir", ""), root / "profiles"),
        raw=raw,
    )


def wc_credentials(cfg: Config) -> tuple[str, str, str]:
    """(base_url, consumer_key, consumer_secret) — env wins over file."""
    base = os.environ.get("WC_URL") or cfg.destination.base_url
    key = os.environ.get("WC_KEY") or cfg.destination.key
    secret = os.environ.get("WC_SECRET") or cfg.destination.secret
    return base.rstrip("/"), key, secret


def init_config(path: str | Path | None = None) -> Path:
    cfg_path = Path(path) if path else CONFIG_PATH
    if cfg_path.exists():
        return cfg_path
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    cfg_path.write_text(
        json.dumps(copy.deepcopy(TEMPLATE), ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return cfg_path
