import pytest

from lxml import html as lh

from porter.css import CSSError, css_to_xpath, select

DOC = """
<html><body>
<div id="a">
  <span class="x">1</span>
  <b class="y x">2</b>
  <div class="wrap"><p class="z">3</p><p class="z deep">4</p></div>
  <a href="/one">one</a>
  <a href="/two">two</a>
</div>
</body></html>
"""


@pytest.fixture
def root():
    return lh.fromstring(DOC)


def texts(nodes):
    return [n.text_content().strip() for n in nodes]


def test_tag(root):
    assert texts(select(root, "b")) == ["2"]


def test_class(root):
    assert texts(select(root, ".x")) == ["1", "2"]


def test_id_and_child(root):
    assert texts(select(root, "#a > b")) == ["2"]


def test_child_not_descendant(root):
    assert select(root, "#a > p") == []


def test_descendant(root):
    assert texts(select(root, "div .z")) == ["3", "4"]


def test_attr_equals(root):
    assert texts(select(root, "a[href='/one']")) == ["one"]


def test_attr_prefix(root):
    assert texts(select(root, "a[href^='/t']")) == ["two"]


def test_attr_suffix(root):
    assert texts(select(root, "a[href$='two']")) == ["two"]


def test_group(root):
    assert texts(select(root, "b, a")) == ["2", "one", "two"]


def test_descendant_with_class(root):
    assert texts(select(root, ".wrap p.deep")) == ["4"]


def test_first_child(root):
    # context-relative: first child of every matched parent under root
    assert "1" in texts(select(root, "div > :first-child"))


def test_empty_selector(root):
    assert select(root, "") == []


def test_unsupported_pseudo_raises(root):
    with pytest.raises(CSSError):
        select(root, "div:hover")


def test_unsupported_combinator_raises(root):
    with pytest.raises(CSSError):
        select(root, "div + p")


def test_xpath_shape():
    xp = css_to_xpath("#main > .item")
    assert xp == ".//*[@id='main']/*[contains(concat(' ', normalize-space(@class), ' '), ' item ')]"
