"""Minimal CSS selector -> XPath translator (lxml only, no cssselect dependency).

Supported subset (enough for extraction profiles):
  - tag, *, .class, #id
  - [attr], [attr=value], [attr*=v], [attr^=v], [attr$=v], [attr~=v]
  - quoted values inside [attr=...]
  - :first-child, :last-child, :first-of-type, :last-of-type, :empty
  - descendant combinator (space), child combinator (>)
  - selector groups separated by commas

Selection is context-relative: ``select(root, "div .price")`` matches
descendants of ``root`` (``root`` itself is not matched by the first step).
"""

from __future__ import annotations

import re

__all__ = ["css_to_xpath", "select"]


class CSSError(ValueError):
    """Raised for selectors outside the supported subset."""


_COMPOUND_HEAD = re.compile(r"([a-zA-Z][\w-]*|\*)")


def _split_top(sel: str, sep: str = ",") -> list[str]:
    parts: list[str] = []
    cur: list[str] = []
    depth = 0
    for ch in sel:
        if ch in "[(":
            depth += 1
        elif ch in "])":
            depth -= 1
        if ch == sep and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append("".join(cur))
    return [p.strip() for p in parts if p.strip()]


def _tokenize_group(group: str) -> list[tuple[str, str]]:
    """Return [(combinator_before, compound), ...]; first combinator is ''."""
    tokens: list[tuple[str, str]] = []
    cur: list[str] = []
    comb = ""
    depth = 0

    def flush() -> None:
        nonlocal comb
        comp = "".join(cur).strip()
        if comp:
            tokens.append((("" if not tokens else comb), comp))
            cur.clear()

    for ch in group:
        if ch in "[(":
            depth += 1
            cur.append(ch)
        elif ch in "])":
            depth -= 1
            cur.append(ch)
        elif depth == 0 and ch in " >":
            flush()
            if ch == ">":
                comb = ">"
            elif comb != ">":
                # whitespace only sets descendant when no explicit combinator
                # is already pending (handles "a > b" padding spaces)
                comb = " "
        else:
            cur.append(ch)
    flush()
    if not tokens:
        raise CSSError(f"empty selector group: {group!r}")
    return tokens


def _attr_pred(inner: str) -> str:
    inner = inner.strip()
    m = re.match(r"^([\w-]+)$", inner)
    if m:
        return f"@{m.group(1)}"
    m = re.match(r"^([\w-]+)\s*(\*=|\^=|\$=|~=|=)\s*(.*)$", inner)
    if not m:
        raise CSSError(f"unsupported attribute selector: [{inner}]")
    name, op, raw_val = m.group(1), m.group(2), m.group(3).strip()
    if len(raw_val) >= 2 and raw_val[0] == raw_val[-1] and raw_val[0] in "\"'":
        val = raw_val[1:-1]
    else:
        val = raw_val
    v = val.replace("'", "")
    if op == "=":
        return f"@{name}='{v}'"
    if op == "*=":
        return f"contains(@{name},'{v}')"
    if op == "^=":
        return f"starts-with(@{name},'{v}')"
    if op == "$=":
        return (
            f"substring(@{name},string-length(@{name})-string-length('{v}')+1)='{v}'"
        )
    # ~= : whitespace-separated token match
    return f"contains(concat(' ', normalize-space(@{name}), ' '), ' {v} ')"


def _step(compound: str) -> str:
    m = _COMPOUND_HEAD.match(compound)
    tag = m.group(1) if m else "*"
    rest = compound[m.end():] if m else compound
    preds: list[str] = []
    i = 0
    while i < len(rest):
        ch = rest[i]
        if ch in ".#":
            m2 = re.match(r"([.#])([\w-]+)", rest[i:])
            if not m2:
                raise CSSError(f"bad class/id in: {compound!r}")
            if m2.group(1) == ".":
                preds.append(
                    "contains(concat(' ', normalize-space(@class), ' '), "
                    f"' {m2.group(2)} ')"
                )
            else:
                preds.append(f"@id='{m2.group(2)}'")
            i += m2.end()
        elif ch == "[":
            m2 = re.match(r"\[([^\]]+)\]", rest[i:])
            if not m2:
                raise CSSError(f"unclosed attribute selector in: {compound!r}")
            preds.append(_attr_pred(m2.group(1)))
            i += m2.end()
        elif ch == ":":
            m2 = re.match(r":([\w-]+)(?:\(([^)]*)\))?", rest[i:])
            if not m2:
                raise CSSError(f"bad pseudo in: {compound!r}")
            name = m2.group(1)
            if name == "first-child":
                preds.append("not(preceding-sibling::*)")
            elif name == "last-child":
                preds.append("not(following-sibling::*)")
            elif name == "first-of-type":
                preds.append(f"not(preceding-sibling::{tag})")
            elif name == "last-of-type":
                preds.append(f"not(following-sibling::{tag})")
            elif name == "empty":
                preds.append("not(*) and not(text()[normalize-space()])")
            else:
                raise CSSError(f"unsupported pseudo-class :{name}")
            i += m2.end()
        else:
            raise CSSError(f"unexpected character {ch!r} in selector {compound!r}")
    if tag == "" :
        tag = "*"
    step = tag
    if preds:
        step += "[" + " and ".join(preds) + "]"
    return step


def css_to_xpath(selector: str) -> str:
    groups = _split_top(selector)
    out: list[str] = []
    for group in groups:
        tokens = _tokenize_group(group)
        xp = ""
        for idx, (comb, comp) in enumerate(tokens):
            step = _step(comp)
            if idx == 0:
                xp = ".//" + step
            elif comb == ">":
                xp += "/" + step
            elif comb == " ":
                xp += "//" + step   # E//F: F is a descendant of E
            else:
                raise CSSError(f"unsupported combinator in: {group!r}")
        out.append(xp)
    return " | ".join(out)


def select(root, selector: str):
    """Select nodes under *root* with a CSS-subset selector. Returns a list."""
    if not selector or not selector.strip():
        return []
    return root.xpath(css_to_xpath(selector))
