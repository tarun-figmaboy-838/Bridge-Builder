"""Adds or replaces a picture of the game at the lowest quality that still looks identical to its original.

    python3 tools/optimize_image.py ORIGINAL assets/images/<folder>/<name>.webp [--width N] [--avif] [--lossless] [--cap Q]

  ORIGINAL     the full-quality art (PNG or lossless WebP; the originals of today's art are in the two source repos)
  --width N    resize first (twice the widest it is ever drawn on the 1920 x 1080 stage)
  --avif       also write <name>.avif for an opaque backdrop (the page serves it first, the WebP as fallback)
  --lossless   repeating tiles: lossless WebP, so tile edges stay seamless
  --cap Q      the planned quality (default 90): used when no lower quality passes

Each lossy encode is measured against the original on the brightness (luma) a viewer sees, over mid grey: the lowest
quality on the ladder with luma PSNR >= 42 dB and SSIM >= 0.965 is kept. Run tools/build.py afterwards (it also
remakes the water's data-URL scripts). Needs Pillow with WebP + AVIF support, numpy and scipy.
"""
import argparse
import io
import os

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

WEBP_QUALITY = 90
# Quality floors, measured on the brightness (luma) of what a viewer sees: the picture over mid grey. Lossy WebP always
# halves colour resolution (4:2:0), so full-colour PSNR stays near 35 dB at any quality; brightness carries the detail.
# Sprites from PNG are encoded exactly as the game's own production build did (WebP q90, alpha at full quality): their
# floor only catches a broken encode. Art re-encoded here for the first time (IMAGE_PLAN) must stay visually equal.
FLOOR_SPRITE = {"psnr": 32.0, "ssim": 0.90}
FLOOR_PLAN = {"psnr": 42.0, "ssim": 0.965}


def composite(image):
    """What a viewer sees: RGBA over a mid grey (so differences under transparency do not count)."""
    image = image.convert("RGBA")
    ground = Image.new("RGBA", image.size, (128, 128, 128, 255))
    return np.asarray(Image.alpha_composite(ground, image).convert("RGB"), dtype=np.float64)


def luma(image):
    rgb = composite(image)
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


def measure(reference, encoded):
    """Luma PSNR (dB) and SSIM (Gaussian window, sigma 1.5) of an encode against its reference."""
    a, b = luma(reference), luma(encoded)
    mse = float(np.mean((a - b) ** 2))
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    mu_a, mu_b = gaussian_filter(a, 1.5), gaussian_filter(b, 1.5)
    var_a = gaussian_filter(a * a, 1.5) - mu_a ** 2
    var_b = gaussian_filter(b * b, 1.5) - mu_b ** 2
    cov = gaussian_filter(a * b, 1.5) - mu_a * mu_b
    ssim = ((2 * mu_a * mu_b + c1) * (2 * cov + c2)) / ((mu_a ** 2 + mu_b ** 2 + c1) * (var_a + var_b + c2))
    return {"psnr": round(99.0 if mse == 0 else 10 * np.log10(255 ** 2 / mse), 1), "ssim": round(float(ssim.mean()), 4)}


def check(path, metrics, floor):
    if metrics["psnr"] < floor["psnr"] or metrics["ssim"] < floor["ssim"]:
        raise SystemExit(f"{path}: encode measures {metrics} (floor {floor})")
    return metrics


def encode_webp(image, path, *, lossless=False, quality=WEBP_QUALITY):
    buffer = io.BytesIO()
    if lossless:
        image.save(buffer, "WEBP", lossless=True, quality=100, method=6, exact=True)
    else:
        image.save(buffer, "WEBP", quality=quality, alpha_quality=100, method=6)
    data = buffer.getvalue()
    with open(path, "wb") as handle:
        handle.write(data)
    return data


# Lower qualities tried first: a picture ships at the lowest that still measures visually identical (FLOOR_PLAN) to its
# original, else at its planned quality. Same floor for every picture, so new art is handled alike.
WEBP_LADDER = (70, 75, 80, 85)
AVIF_LADDER = (60, 65, 70, 75, 80)


def webp_lowest(image, path, cap):
    """Encode at the lowest quality on the ladder below cap that passes FLOOR_PLAN; else at cap. -> (data, quality, metrics)."""
    for quality in (q for q in WEBP_LADDER if q < cap):
        buffer = io.BytesIO()
        image.save(buffer, "WEBP", quality=quality, alpha_quality=100, method=6)
        metrics = measure(image, Image.open(io.BytesIO(buffer.getvalue())))
        if metrics["psnr"] >= FLOOR_PLAN["psnr"] and metrics["ssim"] >= FLOOR_PLAN["ssim"]:
            with open(path, "wb") as handle:
                handle.write(buffer.getvalue())
            return buffer.getvalue(), quality, metrics
    data = encode_webp(image, path, quality=cap)
    return data, cap, measure(image, Image.open(io.BytesIO(data)))


def avif_lowest(image, path):
    """AVIF 4:2:0 at the lowest quality on the ladder that passes FLOOR_PLAN against the original. -> (quality, metrics)."""
    for quality in AVIF_LADDER:
        image.save(path, "AVIF", quality=quality, speed=4, subsampling="4:2:0")
        metrics = measure(image, Image.open(path))
        if metrics["psnr"] >= FLOOR_PLAN["psnr"] and metrics["ssim"] >= FLOOR_PLAN["ssim"]:
            return quality, metrics
    raise SystemExit(f"{path}: no AVIF quality on the ladder passes {FLOOR_PLAN}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("original"); parser.add_argument("out")
    parser.add_argument("--width", type=int); parser.add_argument("--avif", action="store_true")
    parser.add_argument("--lossless", action="store_true"); parser.add_argument("--cap", type=int, default=WEBP_QUALITY)
    args = parser.parse_args()
    if not args.out.endswith(".webp"):
        raise SystemExit("the output is a .webp path under assets/images/")
    image = Image.open(args.original)
    image.load()
    if args.width and args.width < image.width:
        image = image.resize((args.width, round(image.height * args.width / image.width)), Image.LANCZOS)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    if args.lossless:
        data = encode_webp(image, args.out, lossless=True)
        print(f"{args.out}: lossless WebP, {image.width} x {image.height}, {len(data) // 1024} KB")
    else:
        data, quality, metrics = webp_lowest(image, args.out, args.cap)
        check(args.out, metrics, FLOOR_SPRITE if quality == args.cap else FLOOR_PLAN)
        print(f"{args.out}: WebP q{quality}, {image.width} x {image.height}, {len(data) // 1024} KB, {metrics}")
    if args.avif:
        avif = args.out[:-5] + ".avif"
        quality, metrics = avif_lowest(image.convert("RGB"), avif)
        print(f"{avif}: AVIF q{quality} 4:2:0, {os.path.getsize(avif) // 1024} KB, {metrics}")


if __name__ == "__main__":
    main()
