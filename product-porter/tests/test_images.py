from porter.httpclient import FakeFetcher
from porter.images import ImageStore


def make_store(tmp_path, routes):
    return ImageStore(tmp_path / "imgs", FakeFetcher(routes))


def test_download_and_dedupe(tmp_path):
    routes = {
        "http://s.test/a.jpg": (200, b"SAME-BYTES"),
        "http://s.test/b.jpg": (200, b"SAME-BYTES"),
        "http://s.test/c.jpg": (200, b"OTHER-BYTES"),
    }
    store = make_store(tmp_path, routes)
    a = store.ensure("http://s.test/a.jpg")
    b = store.ensure("http://s.test/b.jpg")
    c = store.ensure("http://s.test/c.jpg")
    assert a and b and c
    assert a.sha1 == b.sha1
    assert a.path == b.path          # identical bytes -> one file
    assert c.path != a.path
    assert store.downloaded == 2
    assert store.deduped == 1


def test_same_url_cached_in_memory(tmp_path):
    routes = {"http://s.test/a.jpg": (200, b"BYTES")}
    store = make_store(tmp_path, routes)
    first = store.ensure("http://s.test/a.jpg")
    second = store.ensure("http://s.test/a.jpg")
    assert first is second


def test_404_counted_as_failed(tmp_path):
    store = make_store(tmp_path, {})
    assert store.ensure("http://s.test/missing.jpg") is None
    assert store.failed == 1


def test_html_body_for_non_image_url_rejected(tmp_path):
    routes = {"http://s.test/page": (200, b"<html>not an image</html>")}
    store = make_store(tmp_path, routes)
    assert store.ensure("http://s.test/page") is None
    assert store.failed == 1


def test_image_url_with_wrong_content_type_still_accepted(tmp_path):
    # some CDNs serve images as application/octet-stream or even text/html
    routes = {"http://s.test/x.jpg": (200, b"JPEGBYTES")}
    store = make_store(tmp_path, routes)
    ref = store.ensure("http://s.test/x.jpg")
    assert ref is not None and ref.size == 9


def test_cross_run_dedupe_via_disk_index(tmp_path):
    routes = {
        "http://s.test/a.jpg": (200, b"INDEXED-BYTES"),
        "http://s.test/other-a.jpg": (200, b"INDEXED-BYTES"),
    }
    first = make_store(tmp_path, routes)
    ref1 = first.ensure("http://s.test/a.jpg")
    assert ref1 and not ref1.deduped

    # new store instance (fresh process) indexes existing files by hash
    second = make_store(tmp_path, routes)
    ref2 = second.ensure("http://s.test/other-a.jpg")
    assert ref2 and ref2.deduped
    assert ref2.path == ref1.path
