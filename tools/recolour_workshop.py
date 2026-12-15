"""Derives the sort screen's contrast art from the approved Figma art (the originals are never overwritten).

    python3 tools/recolour_workshop.py

Colour plan (user 2026-12-14: "very blue blue, use colour theory and contrast"): the blueprint page stays blue with
white lines; what lies on it takes the complement. The trays become safety-orange steel (the site's own colour, the
complement of the page), their name plate navy steel with the gold bolts kept. (The picture cards were a deep navy
face from card-frame-bp.webp; since the later "very bluish, make the card different" they are cream drafting cards
drawn in CSS, so no card art is made here.) Shading is kept: each pixel keeps its own brightness relation, only hue / level move. Lossless WebP.

  assets/images/workshop/sort-bin.webp      -> sort-bin-orange.webp (its plate was then painted out by hand: sort-bin-orange-v2.webp; the plate is CSS)
"""
import colorsys
import os
import sys

import site; sys.path.append(site.getusersitepackages())
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ART = os.path.join(ROOT, "assets", "images", "workshop")


def hsv_arrays(rgb):
    """rgb uint8 (h, w, 3) -> h, s, v floats in 0..1 (vectorised colorsys)."""
    f = rgb.astype(np.float64) / 255.0
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    mx, mn = f.max(axis=2), f.min(axis=2)
    d = mx - mn
    h = np.zeros_like(mx)
    safe = d > 1e-9
    rc = np.where(safe, (mx - r) / np.where(safe, d, 1), 0)
    gc = np.where(safe, (mx - g) / np.where(safe, d, 1), 0)
    bc = np.where(safe, (mx - b) / np.where(safe, d, 1), 0)
    h = np.where(r == mx, bc - gc, np.where(g == mx, 2.0 + rc - bc, 4.0 + gc - rc))
    h = np.where(safe, (h / 6.0) % 1.0, 0.0)
    s = np.where(mx > 1e-9, d / np.where(mx > 1e-9, mx, 1), 0)
    return h, s, mx


def to_rgb(h, s, v):
    i = np.floor(h * 6.0).astype(int) % 6
    f = h * 6.0 - np.floor(h * 6.0)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    choices = [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]
    out = np.zeros(h.shape + (3,))
    for k, (a, b, c) in enumerate(choices):
        m = i == k
        out[..., 0][m], out[..., 1][m], out[..., 2][m] = a[m], b[m], c[m]
    return np.clip(np.round(out * 255), 0, 255).astype(np.uint8)


def blend(a, b, w):
    return np.round(a * (1 - w[..., None]) + b * w[..., None]).astype(np.uint8)


def tray():
    src = Image.open(os.path.join(ART, "sort-bin.webp")).convert("RGBA")
    px = np.array(src)
    rgb, alpha = px[..., :3], px[..., 3]
    h, s, v = hsv_arrays(rgb)
    deg = h * 360
    # The steel: every blue pixel (body, walls, floor, its blue-white highlights) to safety orange, brighter, so the
    # navy's dark shading becomes an orange's: faces bright, the floor in shade, edges deep.
    blue = (deg > 185) & (deg < 260)
    orange = to_rgb(np.full_like(h, 25 / 360), np.clip(s * 0.98, 0, 0.92), np.clip(0.16 + v * 1.18, 0, 1))
    out = np.where(blue[..., None], orange, rgb)
    # The plate (x 148-750, y 294-368 of 900 x 386): gold to navy steel, its two bolts kept gold.
    hgt, wid = h.shape
    y, x = np.mgrid[0:hgt, 0:wid]
    plate = (x >= 146) & (x <= 752) & (y >= 292) & (y <= 370) & (deg > 18) & (deg < 95) & (s > 0.3)
    bolts = (np.hypot(x - 170, y - 333) < 15) | (np.hypot(x - 727, y - 333) < 15)
    navy = to_rgb(np.full_like(h, 214 / 360), np.full_like(h, 0.78), np.clip(0.12 + v * 0.36, 0, 1))
    out = np.where((plate & ~bolts)[..., None], navy, out)
    # Its pale top-edge shine (low-saturation yellow-white) becomes a steel-blue shine.
    shine = (x >= 146) & (x <= 752) & (y >= 292) & (y <= 370) & (deg > 18) & (deg < 95) & (s <= 0.3) & ~bolts
    steel = to_rgb(np.full_like(h, 212 / 360), np.clip(s * 1.6 + 0.12, 0, 0.5), np.clip(v * 0.8, 0, 1))
    out = np.where(shine[..., None], steel, out)
    result = np.dstack([out, alpha])
    path = os.path.join(ART, "sort-bin-orange.webp")
    Image.fromarray(result).save(path, "WEBP", lossless=True, quality=100, method=6)
    return path


if __name__ == "__main__":
    for made in (tray(),):
        im = Image.open(made)
        face = im.convert("RGB").getpixel((im.width // 2, im.height // 2))
        print(f"{os.path.relpath(made, ROOT)}: {im.size[0]} x {im.size[1]}, {os.path.getsize(made) // 1024} KB, centre {face}")
    _ = colorsys  # (kept for reference: the vectorised maths above follows colorsys)
