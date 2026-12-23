"""Post-run verification for DAEDALUS — read-only, via revit_bridge (JSON-RPC :8083).

Counts walls and rooms-with-area in the active Revit document, detects
EMPTY and STALE documents, and writes an evidence JSON.

Success definition (hard, no negotiation):
    walls_count > 0  AND  rooms_with_area > 0

Exit codes:
    0 = success (criteria met)
    1 = verify FAIL (Revit is up but criteria not met — honest)
    2 = REVIT_DOWN / NEEDS_USER (nothing verified, nothing invented)

stdlib only. No local model, no LM Studio. Never fakes success.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
AGENT_DIR = REPO / "apps" / "architecture-agent"
sys.path.insert(0, str(AGENT_DIR))

from revit_bridge import probe, send_command, tcp_open  # noqa: E402

MAX_ELEMENTS_DEFAULT = 500


def _utc_now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _filter_elements(category: str, max_elements: int):
    """Read-only ai_element_filter. Returns (items_or_None, raw_response)."""
    resp = send_command(
        "ai_element_filter",
        {
            "data": {
                "filterCategory": category,
                "includeInstances": True,
                "maxElements": max_elements,
            }
        },
        timeout_s=90,
    )
    if not resp.get("ok"):
        return None, resp
    result = resp.get("result") or {}
    items = result.get("Response") or result.get("response") or []
    if not isinstance(items, list):
        items = []
    return items, resp


def _category_counts() -> dict:
    resp = send_command("analyze_model_statistics", {"data": {}}, timeout_s=60)
    if not resp.get("ok"):
        return {"ok": False, "error": resp.get("error") or resp.get("status")}
    result = resp.get("result") or {}
    cats = {}
    for c in result.get("categories") or []:
        name = c.get("categoryName") or c.get("CategoryName")
        cnt = c.get("elementCount")
        if cnt is None:
            cnt = c.get("ElementCount")
        if name is not None:
            cats[str(name)] = cnt
    return {"ok": True, "categories": cats}


def _bbox_footprint_mm2(bbox: dict):
    """Footprint area estimate from BoundingBox (mm^2) — fallback when Area is absent."""
    mn = (bbox or {}).get("Min") or {}
    mx = (bbox or {}).get("Max") or {}
    try:
        dx = float(mx["X"]) - float(mn["X"])
        dy = float(mx["Y"]) - float(mn["Y"])
    except (KeyError, TypeError, ValueError):
        return None
    if dx <= 0 or dy <= 0:
        return None
    return dx * dy


def collect_evidence(*, max_elements: int = MAX_ELEMENTS_DEFAULT, baseline_path=None) -> dict:
    """Query the live Revit document (read-only) and assemble evidence."""
    ev = {
        "tool": "core/verify_revit_output.py",
        "timestamp": _utc_now(),
        "success": False,
        "status": "UNKNOWN",
        "criteria": "walls_count>0 AND rooms_with_area>0",
    }
    ev["revit_up"] = tcp_open()
    if not ev["revit_up"]:
        ev["status"] = "REVIT_DOWN"
        ev["needs_user"] = (
            "Revit plugin not listening on 127.0.0.1:8083 — open Revit with an active "
            "project and the mcp-servers-for-revit add-in. Nothing verified, nothing invented."
        )
        return ev

    ev["probe"] = probe()
    ev["stats"] = _category_counts()

    walls, walls_raw = _filter_elements("OST_Walls", max_elements)
    if walls is None:
        ev["status"] = "QUERY_FAILED"
        ev["walls_error"] = {k: walls_raw.get(k) for k in ("status", "error")}
        return ev
    rooms, rooms_raw = _filter_elements("OST_Rooms", max_elements)
    if rooms is None:
        ev["status"] = "QUERY_FAILED"
        ev["rooms_error"] = {k: rooms_raw.get(k) for k in ("status", "error")}
        return ev

    walls_count = len(walls)
    rooms_total = len(rooms)
    rooms_with_area = 0
    room_details = []
    for e in rooms:
        area = e.get("Area")
        if isinstance(area, (int, float)):
            area = float(area)
        else:
            fb = _bbox_footprint_mm2(e.get("BoundingBox") or {})
            area = (fb / 1_000_000.0) if fb else None
        has_area = isinstance(area, (int, float)) and area > 0
        if has_area:
            rooms_with_area += 1
        room_details.append(
            {"id": e.get("Id"), "name": e.get("Name"), "area": area, "has_area": has_area}
        )

    ev["walls_count"] = walls_count
    ev["rooms_total"] = rooms_total
    ev["rooms_with_area"] = rooms_with_area
    ev["empty_document"] = walls_count == 0 and rooms_total == 0
    ev["sample_walls"] = [
        {
            "id": w.get("Id"),
            "name": w.get("Name"),
            "bbox_min": (w.get("BoundingBox") or {}).get("Min"),
        }
        for w in walls[:5]
    ]
    ev["rooms"] = room_details[:50]

    # Stale detection against a pre-run baseline (only meaningful after a claimed write).
    if baseline_path is not None and Path(baseline_path).is_file():
        try:
            base = json.loads(Path(baseline_path).read_text(encoding="utf-8"))
            ev["baseline"] = {
                "path": str(baseline_path),
                "walls_count": base.get("walls_count"),
                "rooms_with_area": base.get("rooms_with_area"),
            }
            unchanged = (
                base.get("walls_count") == walls_count
                and base.get("rooms_with_area") == rooms_with_area
            )
            ev["stale"] = bool(unchanged)
            if unchanged:
                ev["stale_note"] = (
                    "document unchanged vs baseline — if a write was claimed, it did not happen"
                )
        except Exception as exc:  # honest degrade
            ev["baseline"] = {"path": str(baseline_path), "error": f"{type(exc).__name__}: {exc}"}
    else:
        ev["stale"] = None  # not checked

    ev["success"] = walls_count > 0 and rooms_with_area > 0
    ev["status"] = "PASS" if ev["success"] else "FAIL"
    return ev


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        with contextlib.suppress(Exception):
            sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    ap = argparse.ArgumentParser(
        description="Read-only post-run Revit verification (walls>0 AND rooms>0)"
    )
    ap.add_argument(
        "--out", default=None, help="evidence JSON path (default: artifacts/…_<ts>.json)"
    )
    ap.add_argument("--baseline", default=None, help="previous evidence JSON for stale detection")
    ap.add_argument("--max-elements", type=int, default=MAX_ELEMENTS_DEFAULT)
    args = ap.parse_args()

    baseline = Path(args.baseline) if args.baseline else None
    ev = collect_evidence(max_elements=args.max_elements, baseline_path=baseline)

    if args.out:
        out = Path(args.out)
    else:
        out = (
            REPO / "artifacts" / f"verify_evidence_{datetime.now().strftime('%Y%m%dT%H%M%S')}.json"
        )
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(ev, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        json.dumps(
            {
                "status": ev["status"],
                "success": ev["success"],
                "walls_count": ev.get("walls_count"),
                "rooms_total": ev.get("rooms_total"),
                "rooms_with_area": ev.get("rooms_with_area"),
                "empty_document": ev.get("empty_document"),
                "stale": ev.get("stale"),
                "evidence": str(out),
            },
            ensure_ascii=False,
            indent=2,
        )
    )

    if ev["status"] == "REVIT_DOWN":
        return 2
    return 0 if ev["success"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
