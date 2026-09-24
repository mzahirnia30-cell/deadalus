#!/usr/bin/env python3
"""Generate the DAEDALUS Studio app icon.

The mark is in the app's own language rather than borrowed from anyone: a
near-black rounded slab carrying dots that climb a diagonal — the same gross
floor area staircase the dashboard hero draws from the real design engine —
with the top dot in the DAEDALUS red. No lettering, no gradients, no borrowed
glyph. At 16 px it still reads as one ascending gesture.

Small sizes are not the same drawing scaled down. At 16 px five true-scale dots
collapse into a grey smear, so the dot count drops and the dots grow (the
standard icon-craft move); the gesture survives, which is the whole point.

Usage:  python scripts/make_icon.py
Writes: public/icon.png (512), public/icon.ico (16…256)
"""
from __future__ import annotations

import os
from io import BytesIO

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, "..", "public")

SLAB = (18, 18, 21, 255)          # #121215 — dark ink, but still lighter than
                                  # a dark taskbar so the silhouette survives
HAIRLINE = (255, 255, 255, 46)    # rgba(255,255,255,.18) — the edge, at 16 px too
DOT = (255, 255, 255, 165)        # rgba(255,255,255,.65)
DOT_TOP = (215, 25, 33, 255)      # the DAEDALUS accent
SS = 8                            # supersample factor for clean edges


def dot_plan(size: int) -> tuple[int, float]:
    """Dots to draw, and their radius as a fraction of the canvas, per size.

    Measured, not guessed: five true-scale dots at 16 px become a grey smear, so
    the small frames carry fewer, larger, more separated dots. The gesture
    (ascending diagonal, red at the top) is what has to survive.
    """
    if size <= 20:
        return 3, 0.105
    if size <= 28:
        return 4, 0.076
    if size <= 40:
        return 5, 0.050
    return 5, 0.041


def render(size: int) -> Image.Image:
    """Draw the icon at `size` px using supersampling for smooth geometry."""
    px = size * SS
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded slab (22% radius keeps the silhouette calm at every size).
    radius = int(px * 0.22)
    draw.rounded_rectangle([0, 0, px - 1, px - 1], radius=radius, fill=SLAB)

    # Hairline inset so the slab has an edge against dark desktops. Its width
    # scales up on tiny frames where a 1/200th border would disappear.
    inset = max(1, int(px * 0.006))
    draw.rounded_rectangle(
        [inset, inset, px - 1 - inset, px - 1 - inset],
        radius=max(2, radius - inset),
        outline=HAIRLINE,
        width=max(SS, int(px * 0.006)),
    )

    # Dots climbing the diagonal: (0.30, 0.72) → (0.70, 0.30).
    count, base_ratio = dot_plan(size)
    x0, y0 = 0.305 * px, 0.715 * px
    x1, y1 = 0.695 * px, 0.305 * px
    base_r = px * base_ratio
    for i in range(count):
        t = i / (count - 1)
        cx = x0 + (x1 - x0) * t
        cy = y0 + (y1 - y0) * t
        # The top dot is the accent and a touch larger — it is the "now" point.
        r = base_r * (1.18 if i == count - 1 else 1.0)
        colour = DOT_TOP if i == count - 1 else DOT
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=colour)

    return img.resize((size, size), Image.LANCZOS)


def write_ico(path: str, frames: list[tuple[int, Image.Image]]) -> None:
    """Pack per-size PNG frames into one .ico.

    Pillow's ICO writer downscales a single image, which would throw away the
    size-specific dot plans above — so the container is assembled here: a
    6-byte ICONDIR, one 16-byte entry per frame, then the PNG payloads.
    PNG-in-ICO is understood by every Windows shell this app targets.
    """
    import struct

    payloads: list[tuple[int, bytes]] = []
    for size, frame in frames:
        buf = BytesIO()
        frame.save(buf, format="PNG")
        payloads.append((size, buf.getvalue()))

    offset = 6 + 16 * len(payloads)
    chunks: list[bytes] = [struct.pack("<HHH", 0, 1, len(payloads))]
    for size, data in payloads:
        dim = 0 if size >= 256 else size  # 256 is encoded as 0 in the entry
        chunks.append(
            struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        )
        offset += len(data)
    for _size, data in payloads:
        chunks.append(data)
    with open(path, "wb") as fh:
        fh.write(b"".join(chunks))


def main() -> None:
    os.makedirs(PUBLIC, exist_ok=True)

    png = render(512)
    png_path = os.path.join(PUBLIC, "icon.png")
    png.save(png_path, "PNG")

    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    frames = [(s, render(s)) for s in ico_sizes]
    ico_path = os.path.join(PUBLIC, "icon.ico")
    write_ico(ico_path, frames)

    print("wrote", os.path.relpath(png_path, HERE), f"({os.path.getsize(png_path)} bytes)")
    print("wrote", os.path.relpath(ico_path, HERE), f"({os.path.getsize(ico_path)} bytes)")
    print("ico frames:", ", ".join(f"{s}px" for s in ico_sizes))


if __name__ == "__main__":
    main()
