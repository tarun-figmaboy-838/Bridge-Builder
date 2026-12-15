"""Sprite sheets from generated 2 x 2 grids (Figma AI on flat magenta).

Each family (e.g. the operator's idle / talk / happy / sad / actions) is keyed, split into its four frames and
every frame is aligned to the family's reference frame, so nothing jumps when the animation steps from one
frame or sheet to the next. Alignment: the scale and shift that best overlap a stable part of the body (the legs
and joystick box of a seated character, the boots of a standing one, the head of a walking one), found by FFT
cross-correlation over a range of scales. The output is one lossless 2 x 2 atlas per sheet, all with the same
cell size and the reference placed alike, ready for the CSS background-position stepping the game already uses.

    python3 tools/sprites.py SPEC.json

SPEC: {"out": "assets/images/operator", "cell": [512, 512],     # optional "mode": "stand" | "walk", "maxShift"
       "place": {"bottom": 0.96, "height": 0.78, "cx": 0.5},       # where the reference frame sits in a cell
       "region": ["bottom", 0.45],                                    # the stable part used to align
       "sheets": {"idle": "raw/op-idle.png", "talk": "raw/op-talk.png", ...},
       "reference": "idle"}
"""
import json
import os
import sys

import numpy as np
from PIL import Image

KEY_LO, KEY_HI = 30.0, 150.0
INSET = 10           # px trimmed inside each cell edge (the generator sometimes draws grid lines)
MAX_SHIFT = 40       # px: the largest correction a frame may get after its sheet is placed


def key_magenta(rgb):
    im = rgb.astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    m = np.minimum(r, b) - g
    alpha = 1.0 - np.clip((m - KEY_LO) / (KEY_HI - KEY_LO), 0, 1)
    key = np.array([255.0, 0.0, 255.0])
    a = np.clip(alpha, 1e-3, 1)[..., None]
    fg = np.clip((im - (1 - a) * key) / a, 0, 255)
    soft = (alpha < 0.98)[..., None]
    spill = np.clip(np.minimum(fg[..., 0], fg[..., 2]) - fg[..., 1], 0, None)[..., None]
    fg = np.where(soft, fg - np.concatenate([spill * 0.6, np.zeros_like(spill), spill * 0.6], axis=-1), fg)
    # light, near-neutral surfaces (paper, highlights) keep a magenta cast from the backdrop: pull it out
    light = (fg.sum(axis=-1) / 3 > 140)
    cast = np.clip(np.minimum(fg[..., 0], fg[..., 2]) - fg[..., 1], 0, None)
    sel = light & (cast > 4)
    fg[..., 0] = np.where(sel, fg[..., 0] - cast * 0.9, fg[..., 0])
    fg[..., 2] = np.where(sel, fg[..., 2] - cast * 0.6, fg[..., 2])
    return np.dstack([np.clip(fg, 0, 255), alpha * 255]).astype(np.uint8)


def split_cells(path, options=None):
    """options: {"cutBelow": 0.72} clears everything under that share of a cell (a prop drawn in front),
    {"dup": {"3": 0}} replaces a bad frame with another one, {"flip": [0, 1]} mirrors frames drawn facing the
    other way."""
    options = options or {}
    src = Image.open(path)
    if src.mode == "RGBA" and (np.asarray(src)[..., 3] == 0).mean() > 0.2:
        # Generated with a transparent background already: keep its own alpha (opaque parts come as 254).
        rgba = np.asarray(src).copy()
        rgba[..., 3] = np.where(rgba[..., 3] >= 250, 255, rgba[..., 3])
    else:
        rgba = key_magenta(np.asarray(src.convert("RGB")))
    h, w = rgba.shape[:2]
    cells = []
    for row in range(2):
        for col in range(2):
            y0, y1 = row * h // 2, (row + 1) * h // 2
            x0, x1 = col * w // 2, (col + 1) * w // 2
            cell = rgba[y0:y1, x0:x1].copy()
            cell[:INSET, :, 3] = 0
            cell[-INSET:, :, 3] = 0
            cell[:, :INSET, 3] = 0
            cell[:, -INSET:, 3] = 0
            if "cutBelow" in options:
                cell[int(cell.shape[0] * options["cutBelow"]):, :, 3] = 0
            cell = drop_specks(cell)
            cells.append(cell)
    for bad, good in options.get("dup", {}).items():
        cells[int(bad)] = cells[int(good)].copy()
    for i in options.get("flip", []):              # a frame drawn facing the other way: mirror it
        cells[int(i)] = cells[int(i)][:, ::-1].copy()
    return cells


def drop_specks(cell):
    """Keeps the character (the biggest opaque blob and anything touching it), drops stray specks."""
    try:
        from scipy import ndimage
    except ImportError:
        return cell
    mask = cell[..., 3] > 40
    labels, n = ndimage.label(mask)
    if n <= 1:
        return cell
    sizes = ndimage.sum(mask, labels, range(1, n + 1))
    keep = np.isin(labels, [i + 1 for i, s in enumerate(sizes) if s >= max(400, sizes.max() * 0.01)])
    keep = ndimage.binary_dilation(keep, iterations=2)
    out = cell.copy()
    out[..., 3] = np.where(keep, out[..., 3], 0)
    return out


def bbox(mask):
    ys, xs = np.nonzero(mask)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def transform(rgba, scale, dx, dy, size):
    """Scales the frame about its own origin, then shifts it, onto a canvas of `size` (w, h)."""
    img = Image.fromarray(rgba)
    w, h = img.size
    scaled = img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    canvas = Image.new("RGBA", size, (0, 0, 0, 0))
    x, y = int(round(dx)), int(round(dy))
    # crop away what falls off the canvas, so the composite position is never negative
    left, top = max(0, -x), max(0, -y)
    if left < scaled.width and top < scaled.height:
        canvas.alpha_composite(scaled.crop((left, top, scaled.width, scaled.height)), (x + left, y + top))
    return np.asarray(canvas)


def stand_fit(cell, cw, ch, place):
    """Standing characters: every frame the same height from hard hat to boots (a raised arm or a pointing hand
    does not count), boots on the ground line, centred on the body (torso and legs), not on the arms."""
    mask = cell[..., 3] > 40
    widths = mask.sum(axis=1)
    rows = np.nonzero(widths >= 20)[0]
    feet = rows.max() + 1
    wide = np.nonzero(widths >= max(55, widths.max() * 0.22))[0]
    top = wide.min()                                  # the hat: the first row as wide as a head, not a fist
    k = (ch * place["height"]) / (feet - top)
    band = mask[int(top + (feet - top) * 0.55):int(top + (feet - top) * 0.9)]
    xs = np.nonzero(band)[1]
    cx = float(np.median(xs)) if xs.size else mask.shape[1] / 2
    dx = cw * place["cx"] - cx * k
    dy = ch * place["bottom"] - feet * k
    return k, dx, dy


def region_mask(mask, region):
    x0, y0, x1, y1 = bbox(mask)
    out = np.zeros_like(mask)
    side, frac = region
    if side == "bottom":
        out[int(y1 - (y1 - y0) * frac):y1, x0:x1] = mask[int(y1 - (y1 - y0) * frac):y1, x0:x1]
    elif side == "top":
        out[y0:int(y0 + (y1 - y0) * frac), x0:x1] = mask[y0:int(y0 + (y1 - y0) * frac), x0:x1]
    else:
        out = mask.copy()
    return out


def best_fit(ref_mask, ref_region, frame_mask, scales, max_shift=MAX_SHIFT):
    """Scale + shift that best overlays frame_mask on ref_region (IoU inside the region's box)."""
    best = (-1.0, 1.0, 0, 0)
    H, W = ref_mask.shape
    F_ref = np.fft.rfft2(ref_region.astype(np.float32), s=(H * 2, W * 2))
    rx0, ry0, rx1, ry1 = bbox(ref_region)
    for s in scales:
        img = Image.fromarray((frame_mask * 255).astype(np.uint8)).resize((max(1, round(frame_mask.shape[1] * s)), max(1, round(frame_mask.shape[0] * s))), Image.BILINEAR)
        fm = np.asarray(img) > 127
        F_f = np.fft.rfft2(fm.astype(np.float32), s=(H * 2, W * 2))
        corr = np.fft.irfft2(F_ref * np.conj(F_f), s=(H * 2, W * 2))
        # the best shifts within reach (after the sheet placement only small corrections are plausible),
        # and always "no shift" as a candidate
        cand = []
        for idx in np.argsort(corr.ravel())[-400:][::-1]:
            dy, dx = np.unravel_index(idx, corr.shape)
            if dy > H:
                dy -= H * 2
            if dx > W:
                dx -= W * 2
            if abs(dx) <= max_shift and abs(dy) <= max_shift:
                cand.append((dy, dx))
            if len(cand) >= 8:
                break
        cand.append((0, 0))
        for dy, dx in cand:
            placed = np.zeros_like(ref_mask)
            ys, xs = np.nonzero(fm)
            ys2, xs2 = ys + dy, xs + dx
            ok = (ys2 >= 0) & (ys2 < H) & (xs2 >= 0) & (xs2 < W)
            placed[ys2[ok], xs2[ok]] = True
            a = placed[ry0:ry1, rx0:rx1]
            b = ref_region[ry0:ry1, rx0:rx1]
            iou = (a & b).sum() / max(1, (a | b).sum())
            if iou > best[0]:
                best = (iou, s, dx, dy)
    return best


def build(spec_path):
    spec = json.load(open(spec_path))
    base = os.path.dirname(os.path.abspath(spec_path))
    cw, ch = spec["cell"]
    place = spec.get("place", {"bottom": 0.96, "height": 0.8, "cx": 0.5})
    region = spec.get("region", ["bottom", 0.4])
    scales = np.arange(spec.get("scaleMin", 0.9), spec.get("scaleMax", 1.1) + 1e-6, 0.01)
    families = {}
    for name, entry in spec["sheets"].items():
        path, options = (entry, None) if isinstance(entry, str) else (entry["src"], entry)
        families[name] = split_cells(os.path.join(base, path), options)
    ref_name = spec.get("reference", next(iter(families)))
    ref = families[ref_name][0]
    # Place the reference frame in a working canvas (the cell size, at a working scale).
    rmask = ref[..., 3] > 40
    x0, y0, x1, y1 = bbox(rmask)
    k = (ch * place["height"]) / (y1 - y0)
    work = (cw, ch)
    ref_dx = cw * place["cx"] - (x0 + x1) / 2 * k
    ref_dy = ch * place["bottom"] - y1 * k
    ref_placed = transform(ref, k, ref_dx, ref_dy, work)
    ref_mask = ref_placed[..., 3] > 40
    ref_region = region_mask(ref_mask, region)
    os.makedirs(spec["out"], exist_ok=True)
    report = {}
    for name, cells in families.items():
        frames = []
        fam_region = spec.get("regions", {}).get(name, region)
        target_region = region_mask(ref_mask, fam_region)
        # The four cells of one sheet share their framing: place the sheet by its most neutral (shortest) frame,
        # like the reference, then fine-fit each cell to the reference.
        boxes = [bbox(c[..., 3] > 40) for c in cells]
        n = min(range(4), key=lambda j: boxes[j][3] - boxes[j][1])
        bx0, by0, bx1, by1 = boxes[n]
        ks = (ch * place["height"]) / (by1 - by0)
        sdx = cw * place["cx"] - (bx0 + bx1) / 2 * ks
        sdy = ch * place["bottom"] - by1 * ks
        if spec.get("mode") == "walk":
            # A walk cycle: one scale for the whole sheet (a frame never grows or shrinks), boots on the ground
            # line, centred on the body; the bob of the cycle stays (the head rises and dips).
            fits = [stand_fit(c, cw, ch, place) for c in cells]
            wk = float(np.median([f[0] for f in fits]))
            for i, cell in enumerate(cells):
                mask = cell[..., 3] > 40
                feet = np.nonzero(mask.sum(axis=1) >= 20)[0].max() + 1
                rows = mask[int(feet * 0.45):int(feet * 0.85)]
                cx = float(np.median(np.nonzero(rows)[1]))
                frames.append(transform(cell, wk, cw * place["cx"] - cx * wk, ch * place["bottom"] - feet * wk, work))
                report[f"{name}[{i}]"] = f"walk scale {wk:.2f}"
            cells = []
        for i, cell in enumerate(cells):
            if spec.get("mode") == "stand":
                fk, fdx, fdy = stand_fit(cell, cw, ch, place)
                frames.append(transform(cell, fk, fdx, fdy, work))
                report[f"{name}[{i}]"] = f"stand scale {fk:.2f}"
                continue
            if name == ref_name and i == 0:
                frames.append(ref_placed)
                report[f"{name}[0]"] = "reference"
                continue
            rough = transform(cell, ks, sdx, sdy, work)
            iou, s, dx, dy = best_fit(ref_mask, target_region, rough[..., 3] > 40, scales, spec.get("maxShift", MAX_SHIFT))
            frames.append(transform(rough, s, dx, dy, work))
            report[f"{name}[{i}]"] = f"IoU {iou:.3f} scale {s:.2f} shift {dx:+d},{dy:+d}"
        atlas = Image.new("RGBA", (cw * 2, ch * 2), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            atlas.paste(Image.fromarray(f), ((i % 2) * cw, (i // 2) * ch))
        out = os.path.join(spec["out"], f"{name}.webp")
        atlas.save(out, "WEBP", lossless=True, quality=100, method=6, exact=False)
        print(out, os.path.getsize(out) // 1024, "KB")
    for k_, v in report.items():
        print(" ", k_, v)


if __name__ == "__main__":
    build(sys.argv[1])
