import json
import threading
import urllib.request

from porter.web import Handler, Jobs, route_command


def test_route_english_and_persian(cfg):
    assert route_command("help", cfg)[0] == "help"
    assert route_command("راهنما", cfg)[0] == "help"
    assert route_command("status", cfg)[0] == "status"
    assert route_command("وضعیت", cfg)[0] == "status"
    assert route_command("report", cfg)[0] == "report"
    assert route_command("hello world", cfg)[0] == "unknown"


def test_route_site_and_limit(cfg):
    assert route_command("discover demo 50", cfg) == ("discover", "demo", 50)
    assert route_command("کاوش demo 10", cfg) == ("discover", "demo", 10)
    assert route_command("extract demo", cfg) == ("extract", "demo", None)
    assert route_command("استخراج demo", cfg) == ("extract", "demo", None)
    assert route_command("dry-run demo", cfg) == ("dry-run", "demo", None)
    assert route_command("پیش‌نمایش demo", cfg) == ("dry-run", "demo", None)
    assert route_command("import demo", cfg) == ("import", "demo", None)
    assert route_command("وارد کن demo", cfg) == ("import", "demo", None)
    assert route_command("قیمت demo", cfg) == ("sync", "demo", None)
    assert route_command("برنامه demo", cfg) == ("plan", "demo", None)


def test_route_unknown_site_recognized_command(cfg):
    cmd, site, _ = route_command("discover nowhere", cfg)
    assert cmd == "discover"
    assert site is None


def test_jobs_lifecycle():
    jobs = Jobs()
    jid = jobs.create("discover", "demo")
    job = jobs.get(jid)
    assert job["status"] == "running"
    jobs.finish(jid, result={"found": 3})
    assert jobs.get(jid)["status"] == "done"
    assert jobs.get(jid)["result"]["found"] == 3
    assert jobs.recent()[0]["id"] == jid

    jid2 = jobs.create("extract", "demo")
    jobs.finish(jid2, error="boom")
    assert jobs.get(jid2)["status"] == "error"


def _request(url, payload=None):
    if payload is None:
        with urllib.request.urlopen(url, timeout=10) as resp:
            return resp.status, resp.read()
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as resp:
        return resp.status, resp.read()


def test_server_state_status_and_page(cfg):
    Handler.cfg = cfg
    Handler.jobs = Jobs()
    from http.server import ThreadingHTTPServer

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"
    try:
        status, body = _request(base + "/")
        assert status == 200
        assert "product-porter" in body.decode("utf-8")

        status, body = _request(base + "/api/state")
        state = json.loads(body)
        assert "demo" in state["sites"]
        assert isinstance(state["counts"], dict)

        status, body = _request(base + "/api/command", {"text": "وضعیت"})
        resp = json.loads(body)
        assert resp["ok"] is True
        assert "وضعیت" in resp["reply"]

        status, body = _request(base + "/api/command", {"text": "برنامه demo"})
        resp = json.loads(body)
        assert resp["ok"] is True
        assert "discover" in resp["reply"]

        # plan is read-only but needs a known site
        status, body = _request(base + "/api/command", {"text": "کاوش"})
        resp = json.loads(body)
        assert "نام سایت" in resp["reply"]

        import urllib.error
        try:
            status, _ = _request(base + "/api/nope")
            assert status == 404
        except urllib.error.HTTPError as exc:
            assert exc.code == 404
    finally:
        httpd.shutdown()
        httpd.server_close()
