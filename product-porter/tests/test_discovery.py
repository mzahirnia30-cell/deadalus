from pathlib import Path

from porter import discovery
from porter.httpclient import FakeFetcher, RobotsCache

FIXTURE = Path(__file__).parent / "fixtures" / "site"


def test_sitemap_discovery_filters_non_products(agent, cfg):
    result = discovery.discover(agent.fetcher_for("demo"), cfg.site("demo"),
                                agent.robots_for("demo"))
    urls = sorted(result.urls)
    assert len(urls) == 3
    assert all("/p-" in u for u in urls)
    assert result.errors == []


def test_sitemap_index_followed(cfg, fetcher):
    site = cfg.site("demo")
    site.discovery.sitemap_url = "/sitemap_index.xml"
    result = discovery.discover(fetcher, site, None)
    assert len(result.urls) == 3


def test_listing_discovery_with_pagination(cfg, fetcher):
    site = cfg.site("demo")
    site.discovery.mode = "listing"
    result = discovery.discover(fetcher, site, None)
    assert len(result.urls) == 3
    assert any("p-selectors.html" in u for u in result.urls)


def test_static_urls_mode(cfg, fetcher):
    site = cfg.site("demo")
    site.discovery.mode = "urls"
    site.discovery.urls = ["/p-jsonld.html", "/p-next.html"]
    result = discovery.discover(fetcher, site, None)
    assert len(result.urls) == 2


def test_limit(cfg, fetcher):
    site = cfg.site("demo")
    result = discovery.discover(fetcher, site, None, limit=2)
    assert len(result.urls) == 2


def test_unknown_mode(cfg, fetcher):
    site = cfg.site("demo")
    site.discovery.mode = "magic"
    result = discovery.discover(fetcher, site, None)
    assert result.errors and "magic" in result.errors[0]


def test_robots_excludes_disallowed_product():
    robots_txt = "User-agent: *\nDisallow: /p-selectors.html\n"
    sitemap = (FIXTURE / "sitemap.xml").read_text(encoding="utf-8")
    fetcher = FakeFetcher({
        "http://fixture.test/robots.txt": (200, robots_txt),
        "http://fixture.test/sitemap.xml": (200, sitemap),
    })
    robots = RobotsCache(fetcher)
    site_urls = []
    for name in ("p-jsonld.html", "p-next.html", "p-selectors.html"):
        site_urls.append(name)

    class FakeSite:
        base_url = "http://fixture.test"

        class discovery:
            mode = "urls"
            include = r"p-.*\.html"
            exclude = ""
            sitemap_url = "/sitemap.xml"
            urls = [f"/{n}" for n in site_urls]
            listing_urls = []
            next_pattern = ""
            link_selector = "a"
            max_pages = 10
            max_urls = 100

    result = discovery.discover(fetcher, FakeSite(), robots)
    assert len(result.urls) == 2
    assert all("p-selectors" not in u for u in result.urls)


def test_missing_sitemap_reports_error(cfg):
    from porter.httpclient import FakeFetcher as FF

    fetcher = FF({})  # everything 404
    result = discovery.discover(fetcher, cfg.site("demo"), None)
    assert result.errors
