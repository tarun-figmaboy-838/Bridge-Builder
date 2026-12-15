"""Production build: writes dist/, the deployable copy of the game (Vercel serves it; it also opens from disk).

    python3 tools/build_dist.py

  - rebuilds js/game.bundle.js and locales/locales.js (tools/build.py), then ships only what the game uses:
  - scripts: the bundle minified (comments and indentation out, line breaks kept), the GSAP library, the i18n runtime
    and the boot script, each under a content-hashed name (js/<name>.<hash>.js: cached for a year, never stale);
  - styles: the eight stylesheets of css/ in cascade order, joined and minified (css/app.<hash>.css);
  - pictures: each source PNG as WebP (repeating tiles lossless); the canal backdrop as AVIF with a WebP fallback
    (<picture>); oversized WebP art re-encoded by IMAGE_PLAN (lossy WebP at high quality, or resized to twice the size
    it is drawn at), each measured against its source (luma PSNR and SSIM on the pixels a viewer sees) and refused
    below the floors; every lossy picture ships at the lowest quality on WEBP_LADDER / AVIF_LADDER that still
    measures visually identical (FLOOR_PLAN), else at its planned quality;
  - narration: every clip of the manifest as Ogg Opus and AAC (assets/VO/en/<key>.ogg / .m4a): the page plays the Ogg
    where Opus plays (marked <html data-vo-ogg>), else the AAC;
  - locales/locales.json and locales/locales.js (the text, for http and for disk);
  - checks: every referenced file exists, no PNG reference is left, nothing names an outside URL.
A summary of every picture (before, after, quality) is written to docs/build-report.json (docs/ASSET_MAP.md cites it).
    python3 tools/build_dist.py --compare DIR   also writes, for each re-encoded picture, the 256 px square where it
                                                differs most: source | shipped | difference x8 (for a visual check).

Needs Pillow with WebP + AVIF support, numpy and scipy (pip3 install pillow numpy scipy).
"""
import base64
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from build import STYLES, minify_js, minify_css  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DIST = os.path.join(ROOT, "dist")
BACKDROP = "assets/images/background/canal-v3.png"
VO_DIR = "assets/VO/en"
# Repeating backgrounds: lossless, so tile edges stay seamless.
LOSSLESS = {
    "assets/images/bridge/deck-tile-v2.png",
    "assets/images/crane-kit/cable-tile-v2.png",
    "assets/images/crane-kit/jib-tile-v2.png",
    "assets/images/crane-kit/tower-mast-v2.png",
}
WEBP_QUALITY = 90
# Quality floors, measured on the brightness (luma) of what a viewer sees: the picture over mid grey. Lossy WebP always
# halves colour resolution (4:2:0), so full-colour PSNR stays near 35 dB at any quality; brightness carries the detail.
# Sprites from PNG are encoded exactly as the game's own production build did (WebP q90, alpha at full quality): their
# floor only catches a broken encode. Art re-encoded here for the first time (IMAGE_PLAN) must stay visually equal.
FLOOR_SPRITE = {"psnr": 32.0, "ssim": 0.90}
FLOOR_PLAN = {"psnr": 42.0, "ssim": 0.965}
# Oversized art already in WebP: how it ships. width: the width it is resized to (twice the widest it is ever drawn
# on the 1920 x 1080 stage), quality: lossy WebP quality (alpha kept at full quality).
IMAGE_PLAN = {
    "assets/images/background/title-site-v2.webp": {"quality": 90, "why": "the WebP fallback of the title art (AVIF is served first); was lossless"},
    "assets/images/ui/title-logo-v3.webp": {"quality": 90, "why": "the title sign, drawn 960 stage px wide; was lossless"},
    "assets/images/ui/ending-sign-v1.webp": {"quality": 92, "why": "the BRIDGE BUILT! sign, drawn 900 stage px wide; was lossless"},
    "assets/images/crew/title/builder.webp": {"quality": 90, "width": 434, "why": "drawn 217 stage px wide (2x kept); was 497 px lossless"},
    "assets/images/crew/title/radio.webp": {"quality": 90, "width": 256, "why": "drawn 128 stage px wide (2x kept)"},
    "assets/images/crew/title/wrench.webp": {"quality": 90, "width": 236, "why": "drawn 118 stage px wide (2x kept)"},
    "assets/images/huddle/crew-table-v2.webp": {"quality": 92, "why": "the huddle painting (the camera pushes in 2.6x on the plan: full size kept); was lossless"},
    "assets/images/huddle/head-left-v2.webp": {"quality": 90, "why": "a nodding head over the same painting; was lossless"},
    "assets/images/huddle/head-builder-v2.webp": {"quality": 90, "why": "a nodding head over the same painting; was lossless"},
    "assets/images/huddle/head-right-v2.webp": {"quality": 90, "why": "a nodding head over the same painting; was lossless"},
    "assets/images/workshop/worktable.webp": {"quality": 90, "why": "the worktable under the blueprint; was lossless"},
    "assets/images/workshop/sort-bin-orange-v2.webp": {"quality": 90, "why": "the sort trays; was lossless"},
    "assets/images/background/water-texture.webp": {"quality": 90, "why": "the water band the shader samples (fallback of the AVIF); was lossless"},
    "assets/images/ui/play-button-v3.webp": {"quality": 90, "width": 430, "why": "Play, drawn 170 stage px wide (2.5x kept); was 572 px"},
    "assets/images/ui/round-button-v1.webp": {"quality": 90, "width": 430, "why": "the Replay disc, drawn 170 stage px wide (2.5x kept); was 572 px"},
}
# AVIF art the browser fetches first: re-encoded from the lossless WebP original (the supplied AVIF was larger than the
# WebP fallback). 4:2:0 like the WebP; measured against the lossless original with FLOOR_PLAN.
AVIF_PLAN = {
    "assets/images/background/title-site-v2.avif": {"from": "assets/images/background/title-site-v2.webp",
                                                    "why": "the title art, the largest picture before the first screen; was 595 KB"},
    "assets/images/background/water-texture.avif": {"from": "assets/images/background/water-texture.webp",
                                                    "why": "the water band the shader samples; was 250 KB"},
}
PNG_RE = re.compile(r"assets/images/[A-Za-z0-9_/.-]+?\.png")
READY_RE = re.compile(r"assets/images/[A-Za-z0-9_/.-]+?\.(?:webp|avif)(?:\.js)?(?![A-Za-z0-9])")
URL_RE = re.compile(r"https?://[^\s\"'`)<>]+")
URL_ALLOWED = (re.compile(r"^http://www\.w3\.org/"), re.compile(r"^https://gsap\.com(/standard-license\.?)?$"))


def read(path, root=ROOT):
    with open(os.path.join(root, path), encoding="utf-8") as handle:
        return handle.read()


def write_text(path, text):
    full = os.path.join(DIST, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as handle:
        handle.write(text)


def target(path, extension=None):
    full = os.path.join(DIST, os.path.splitext(path)[0] + extension if extension else path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    return full


def size(path):
    return os.path.getsize(path)


def hashed(path, text):
    """js/game.bundle.js -> js/game.bundle.<hash>.js (the hash of what is written)."""
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:10]
    base, ext = os.path.splitext(path)
    name = f"{base}.{digest}{ext}"
    write_text(name, text)
    return name


# ---------- Pictures ----------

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


COMPARE = None


def compare(path, reference, encoded):
    """With --compare: the 256 px square where the encode differs most, as source | shipped | difference x8 (2x zoom)."""
    if not COMPARE:
        return
    a, b = composite(reference), composite(encoded)
    error = gaussian_filter(np.abs(a - b).sum(axis=2), 24)
    y, x = np.unravel_index(np.argmax(error), error.shape)
    side = min(256, a.shape[0], a.shape[1])
    top = int(min(max(y - side // 2, 0), a.shape[0] - side))
    left = int(min(max(x - side // 2, 0), a.shape[1] - side))
    crop = lambda arr: arr[top:top + side, left:left + side]
    diff = np.clip(np.abs(crop(a) - crop(b)) * 8, 0, 255)
    row = np.concatenate([crop(a), crop(b), diff], axis=1).astype(np.uint8)
    picture = Image.fromarray(row).resize((row.shape[1] * 2, row.shape[0] * 2), Image.NEAREST)
    os.makedirs(COMPARE, exist_ok=True)
    picture.save(os.path.join(COMPARE, path.replace("/", "__") + ".png"))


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


def png_to_webp(path, report):
    source = Image.open(os.path.join(ROOT, path))
    source.load()
    out = target(path, ".webp")
    lossless = path in LOSSLESS
    if lossless:
        data, quality, metrics = encode_webp(source, out, lossless=True), None, None
    else:
        data, quality, metrics = webp_lowest(source, out, WEBP_QUALITY)
        check(path, metrics, FLOOR_SPRITE if quality == WEBP_QUALITY else FLOOR_PLAN)
    report.append({"source": path, "shipped": os.path.relpath(out, DIST), "before": size(os.path.join(ROOT, path)),
                   "after": len(data), "quality": metrics, "how": "lossless WebP (tile)" if lossless else f"WebP q{quality}"})


def backdrop_avif(report):
    source = Image.open(os.path.join(ROOT, BACKDROP)).convert("RGB")
    out = target(BACKDROP, ".avif")
    quality, metrics = avif_lowest(source, out)
    report.append({"source": BACKDROP, "shipped": os.path.relpath(out, DIST), "before": size(os.path.join(ROOT, BACKDROP)),
                   "after": size(out), "quality": metrics, "how": f"AVIF q{quality} 4:2:0 (served first via <picture>)"})


def ship_ready(path, report):
    """WebP / AVIF art: as it is, or re-encoded by IMAGE_PLAN (measured against the original)."""
    source_path = os.path.join(ROOT, path)
    out = target(path)
    plan = IMAGE_PLAN.get(path)
    if path.endswith(".js"):
        return  # the water texture's disk-only scripts: written by water_scripts()
    avif = AVIF_PLAN.get(path)
    if avif:
        original = Image.open(os.path.join(ROOT, avif["from"])).convert("RGB")
        quality, metrics = avif_lowest(original, out)
        compare(path, original, Image.open(out))
        report.append({"source": path, "shipped": path, "before": size(source_path), "after": size(out), "quality": metrics,
                       "how": f"AVIF q{quality} 4:2:0 from the lossless {os.path.basename(avif['from'])}", "why": avif["why"]})
        return
    if not plan:
        shutil.copy2(source_path, out)
        report.append({"source": path, "shipped": path, "before": size(source_path), "after": size(out), "quality": None, "how": "as it is"})
        return
    source = Image.open(source_path)
    source.load()
    work = source
    reference = source
    if plan.get("width") and plan["width"] < source.width:
        height = round(source.height * plan["width"] / source.width)
        work = source.resize((plan["width"], height), Image.LANCZOS)
        reference = work                                      # measured at the size it ships (the resize is intended)
    data, quality, metrics = webp_lowest(work, out, plan["quality"])
    encoded = Image.open(io.BytesIO(data))
    check(path, metrics, FLOOR_PLAN)
    if len(data) >= size(source_path) and work is source:
        shutil.copy2(source_path, out)                        # never ship a bigger file
        report.append({"source": path, "shipped": path, "before": size(source_path), "after": size(out), "quality": None, "how": "as it is (re-encode was not smaller)"})
        return
    compare(path, reference, encoded)
    how = f"WebP q{quality}" + (f", {work.width} x {work.height} (was {source.width} x {source.height})" if work is not source else "")
    report.append({"source": path, "shipped": path, "before": size(source_path), "after": len(data), "quality": metrics, "how": how, "why": plan["why"]})


def water_scripts(report):
    """The water texture opened from disk comes from scripts holding data URLs (a file:// picture would taint WebGL)."""
    for kind in ("avif", "webp"):
        picture = os.path.join(DIST, f"assets/images/background/water-texture.{kind}")
        if not os.path.isfile(picture):
            continue
        with open(picture, "rb") as handle:
            data = base64.b64encode(handle.read()).decode("ascii")
        text = ("/* The canal's water band for the moving-water shader, for pages opened from disk (built by tools/build_dist.py). */\n"
                f"(window.WATER_TEXTURE_DATA = window.WATER_TEXTURE_DATA || {{}}).{kind} = 'data:image/{kind};base64,{data}';\n")
        write_text(f"assets/images/background/water-texture.{kind}.js", text)
        report.append({"source": f"assets/images/background/water-texture.{kind}.js", "shipped": f"assets/images/background/water-texture.{kind}.js",
                       "before": size(os.path.join(ROOT, f"assets/images/background/water-texture.{kind}.js")),
                       "after": size(os.path.join(DIST, f"assets/images/background/water-texture.{kind}.js")), "quality": None,
                       "how": "data URL of the shipped picture (fetched only when the page is opened from disk)"})


# ---------- Build ----------

def main():
    global COMPARE
    if "--compare" in sys.argv:
        COMPARE = os.path.abspath(sys.argv[sys.argv.index("--compare") + 1])
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build.py")], check=True)
    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)

    html = read("index.html")
    bundle = read("js/game.bundle.js")
    css = "\n".join(read(f"css/{name}.css") for name in STYLES)
    css_paths = css.replace("../assets/", "assets/")
    report = []

    # Pictures.
    pngs = sorted(set(PNG_RE.findall(html + bundle + css_paths)))
    missing = [p for p in pngs if not os.path.isfile(os.path.join(ROOT, p))]
    if missing:
        raise SystemExit(f"referenced pictures not found: {missing}")
    for path in pngs:
        png_to_webp(path, report)
    backdrop_avif(report)
    ready = sorted(set(READY_RE.findall(html + bundle + css_paths)))
    missing = [p for p in ready if not os.path.isfile(os.path.join(ROOT, p))]
    if missing:
        raise SystemExit(f"referenced pictures not found: {missing}")
    for path in ready:
        ship_ready(path, report)
    water_scripts(report)

    # Narration: every clip of the manifest, both formats.
    keys = re.findall(r"^\s{2}([A-Za-z0-9]+): Object\.freeze", read("js/data/vo-lines.js"), re.M)
    vo_before = vo_after = 0
    for key in keys:
        for ext in ("ogg", "m4a"):
            src = os.path.join(ROOT, VO_DIR, f"{key}.{ext}")
            if not os.path.isfile(src):
                raise SystemExit(f"voice clip missing: {VO_DIR}/{key}.{ext}")
            shutil.copy2(src, target(f"{VO_DIR}/{key}.{ext}"))
            vo_after += size(src)
    vo_count = len(keys)

    # Text.
    shutil.copy2(os.path.join(ROOT, "locales/locales.json"), target("locales/locales.json"))
    shutil.copy2(os.path.join(ROOT, "locales/locales.js"), target("locales/locales.js"))

    # Scripts and styles: minified, content-hashed.
    to_webp = lambda text: PNG_RE.sub(lambda m: m.group(0)[:-4] + ".webp", text)
    bundle_min = "/* Bridge Builder: Triangles. Built by tools/build_dist.py from js/ (entry js/app.js). */\n" + minify_js(to_webp(bundle))
    bundle_name = hashed("js/game.bundle.js", bundle_min)
    gsap_name = hashed("js/libs/gsap.min.js", read("js/libs/gsap.min.js"))
    i18n_name = hashed("js/i18n.js", minify_js(read("js/i18n.js")))
    boot_name = hashed("js/boot.js", minify_js(read("js/boot.js")))
    css_name = hashed("css/app.css", "/* Built by tools/build_dist.py from css/. */\n" + minify_css(to_webp(css)))

    # The page.
    links = re.compile(r'\s*<link rel="stylesheet" href="css/[a-z]+\.css">')
    if len(links.findall(html)) != len(STYLES):
        raise SystemExit("index.html must link every stylesheet of tools/build.py STYLES")
    html = links.sub("", html).replace('<link rel="icon" href="data:,">', f'<link rel="icon" href="data:,">\n  <link rel="stylesheet" href="{css_name}">')
    replacements = {
        'data-bundle="js/game.bundle.js"': f'data-bundle="{bundle_name}" data-vo-ogg',
        'href="js/game.bundle.js" as="script"': f'href="{bundle_name}" as="script"',
        'src="js/libs/gsap.min.js"': f'src="{gsap_name}"',
        'src="js/i18n.js"': f'src="{i18n_name}"',
        'src="js/boot.js"': f'src="{boot_name}"',
    }
    for old, new in replacements.items():
        if old not in html:
            raise SystemExit(f"index.html: expected {old!r}")
        html = html.replace(old, new)
    backdrop_img = f'<img src="{BACKDROP}" alt="" draggable="false" fetchpriority="low">'
    if backdrop_img not in html:
        raise SystemExit("index.html: the backdrop <img> was not found")
    html = html.replace(backdrop_img, f'<picture><source srcset="{BACKDROP[:-4]}.avif" type="image/avif">'
                                      f'<img src="{BACKDROP[:-4]}.webp" alt="" draggable="false" fetchpriority="low"></picture>')
    html = re.sub(r"\n\s*<!--.*?-->", "", html, flags=re.S)        # comments out of the shipped page
    write_text("index.html", html)

    # Checks.
    shipped = {name: read(name, DIST) for name in ("index.html", css_name, bundle_name, i18n_name, boot_name, "locales/locales.json")}
    joined = "\n".join(shipped.values())
    left = sorted(set(PNG_RE.findall(joined)))
    if left:
        raise SystemExit(f"PNG references left in dist: {left}")
    referenced = set(re.findall(r"assets/[A-Za-z0-9_\-./]+\.(?:webp|avif|js|png|ogg|m4a)", joined.replace("../assets/", "assets/")))
    absent = sorted(p for p in referenced if not os.path.isfile(os.path.join(DIST, p)))
    if absent:
        raise SystemExit(f"referenced files missing in dist: {absent}")
    outside = sorted({u for text in shipped.values() for u in URL_RE.findall(text) if not any(r.match(u) for r in URL_ALLOWED)})
    gsap_urls = sorted({u for u in URL_RE.findall(read(gsap_name, DIST)) if not any(r.match(u) for r in URL_ALLOWED)})
    if outside or gsap_urls:
        raise SystemExit(f"outside URLs in dist: {outside + gsap_urls}")

    pictures_before = sum(r["before"] for r in report)
    pictures_after = sum(r["after"] for r in report)
    files = [os.path.join(d, n) for d, _, ns in os.walk(DIST) for n in ns]
    total = sum(size(f) for f in files)
    summary = {
        "pictures": {"count": len(report), "before": pictures_before, "after": pictures_after, "items": report},
        "voice": {"clips": vo_count, "files": vo_count * 2, "bytes": vo_after},
        "scripts": {bundle_name: size(os.path.join(DIST, bundle_name)), gsap_name: size(os.path.join(DIST, gsap_name)),
                    i18n_name: size(os.path.join(DIST, i18n_name)), boot_name: size(os.path.join(DIST, boot_name))},
        "styles": {css_name: size(os.path.join(DIST, css_name))},
        "unminified_bundle": len(bundle.encode("utf-8")),
        "total": {"files": len(files), "bytes": total},
    }
    os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
    with open(os.path.join(ROOT, "docs", "build-report.json"), "w", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=1)
    planned = [r["quality"] for r in report if r.get("why") and r["quality"]]
    print(f"pictures: {len(report)} files, {pictures_before / 1e6:.2f} MB -> {pictures_after / 1e6:.2f} MB; re-encoded art: "
          f"lowest luma PSNR {min(m['psnr'] for m in planned)} dB, SSIM {min(m['ssim'] for m in planned)}")
    print(f"voice: {vo_count} clips x 2 formats, {vo_after / 1e6:.2f} MB")
    print(f"scripts: {bundle_name} {size(os.path.join(DIST, bundle_name)) / 1e3:.0f} KB (from {len(bundle) / 1e3:.0f} KB); styles {css_name}")
    print(f"dist/ ready: {len(files)} files, {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
