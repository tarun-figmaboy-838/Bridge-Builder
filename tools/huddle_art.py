"""The crew's huddle art: one painted scene (Figma AI) and a soft-edged copy of each speaker's head cut from it.

The scene is used as it is (lossless WebP). Each head layer is the same pixels as the scene under it, with a
feathered oval alpha, so the screen can lift a speaker's head a few pixels while they talk (js/learning/crew-huddle.js)
and nothing shows a seam: the layer only ever moves up, over its own copy.

    python3 tools/huddle_art.py RAW_SCENE.png

Writes assets/images/huddle/crew-table-v2.webp and head-{left,builder,right}-v2.webp, and prints each head's box
(scene px) for HUDDLE.heads in crew-huddle.js.
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(ROOT, "assets", "images", "huddle")
SIZE = (1536, 864)
# Oval around hat and face (centre x, centre y, radius x, radius y), scene px.
HEADS = {
    "left": (390, 290, 150, 165),
    "builder": (745, 240, 165, 180),
    "right": (1180, 290, 150, 160),
}
FEATHER = 18  # px of soft edge inside the oval


def save(img, name):
    path = os.path.join(OUT, name)
    img.save(path, "WEBP", lossless=True, quality=100, method=6, exact=False)
    print(path, os.path.getsize(path) // 1024, "KB")


def main(raw):
    scene = Image.open(raw).convert("RGB")
    if scene.size != SIZE:
        raise SystemExit(f"expected a {SIZE} scene, got {scene.size}")
    os.makedirs(OUT, exist_ok=True)
    save(scene, "crew-table-v2.webp")
    rgb = np.asarray(scene)
    for name, (cx, cy, rx, ry) in HEADS.items():
        x0, y0, x1, y1 = cx - rx, cy - ry, cx + rx, cy + ry
        ys, xs = np.mgrid[y0:y1, x0:x1]
        d = np.sqrt(((xs + 0.5 - cx) / rx) ** 2 + ((ys + 0.5 - cy) / ry) ** 2)       # 1 on the oval
        alpha = np.clip((1 - d) * min(rx, ry) / FEATHER, 0, 1)
        crop = rgb[y0:y1, x0:x1]
        rgba = np.dstack([crop, (alpha * 255).round().astype(np.uint8)])
        save(Image.fromarray(rgba), f"head-{name}-v2.webp")
        print(f"  {name}: left {x0}, top {y0}, width {x1 - x0}, height {y1 - y0}")


if __name__ == "__main__":
    main(sys.argv[1])
