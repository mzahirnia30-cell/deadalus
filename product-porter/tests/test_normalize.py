from porter.model import Product
from porter.normalize import (
    detect_currency,
    html_to_text,
    norm_availability,
    normalize,
    split_categories,
    to_number,
)


def test_to_number_plain():
    assert to_number("1,299.00") == 1299.0
    assert to_number(450) == 450.0
    assert to_number(None) is None
    assert to_number("") is None


def test_to_number_persian_digits_and_separators():
    assert to_number("۴۵۰٬۰۰۰ تومان") == 450000.0
    assert to_number("۱٬۲۹۹٬۰۰۰") == 1299000.0


def test_detect_currency():
    assert detect_currency("450,000 تومان") == "TOMAN"
    assert detect_currency("$12.99") == "USD"
    assert detect_currency("€9") == "EUR"
    assert detect_currency("hello", default="TOMAN") == "TOMAN"
    assert detect_currency("hello") == ""


def test_html_to_text():
    assert html_to_text("<p>Hello <b>world</b></p>") == "Hello world"
    assert html_to_text("plain text") == "plain text"
    assert "script" not in html_to_text("<div>a<script>alert(1)</script>b</div>")


def test_split_categories():
    assert split_categories("کفش » مردانه") == ["کفش", "مردانه"]
    assert split_categories("a / b / c") == ["a", "b", "c"]
    assert split_categories(["x", "y » z"]) == ["x", "y", "z"]
    assert split_categories("") == []


def test_availability_vocabulary():
    assert norm_availability("https://schema.org/InStock") == "instock"
    assert norm_availability("https://schema.org/OutOfStock") == "outofstock"
    assert norm_availability("موجود در انبار") == "instock"
    assert norm_availability("ناموجود") == "outofstock"
    assert norm_availability("unavailable") == "outofstock"
    assert norm_availability("") == ""


def test_normalize_full():
    raw = {
        "title": "  کفش   ورزشی  ",
        "price": "۴۵۰,۰۰۰ تومان",
        "sale_price": "۵۲۰,۰۰۰",
        "images": ["img/a.jpg", "img/a.jpg", {"url": "img/b.jpg"}],
        "description": "<p>توضیح <b>کوتاه</b></p>",
        "categories": "کفش » مردانه",
        "brand": "نایک",
        "availability": "InStock",
        "rating": "4.5",
        "review_count": "12",
        "sku": "NK-001",
    }
    p = normalize(raw, "demo", "http://s.test", "http://s.test/p/1", "TOMAN")
    assert p.title == "کفش ورزشی"
    assert p.price == 520000.0        # sale >= price -> swapped
    assert p.sale_price == 450000.0
    assert p.currency == "TOMAN"
    assert p.images == ["http://s.test/img/a.jpg", "http://s.test/img/b.jpg"]
    assert p.description == "توضیح کوتاه"
    assert p.categories == ["کفش", "مردانه"]
    assert p.availability == "instock"
    assert p.rating == 4.5
    assert p.review_count == 12
    assert p.missing_fields() == []


def test_missing_fields():
    p = Product(source_site="x", source_url="http://a")
    missing = p.missing_fields()
    assert "title" in missing and "price" in missing and "images" in missing


def test_content_hash_changes_with_price():
    a = Product(source_site="x", source_url="http://a", title="t", price=10)
    b = Product(source_site="x", source_url="http://a", title="t", price=11)
    assert a.content_hash() != b.content_hash()


def test_wc_sku_deterministic():
    p = Product(source_site="demo", source_url="http://a/1")
    assert p.wc_sku() == Product(source_site="demo", source_url="http://a/1").wc_sku()
    assert p.wc_sku().startswith("porter-demo-")
