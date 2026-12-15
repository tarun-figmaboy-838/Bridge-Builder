"""Builds the game from its sources (run after editing anything in js/, css/ or locales/):

    python3 tools/build.py

  js/build/game.<hash>.js   the ES modules of js/ (entry js/app.js) as one classic script, minified (the page opens
                            from disk too, where browsers refuse ES modules); the hash changes with the content
  css/build/app.<hash>.css  the stylesheets of css/ joined in cascade order (STYLES), minified
  locales/locales.js        locales/locales.json as a classic script (opened from disk, fetch() is refused)
  assets/images/background/water-texture.{avif,webp}.js
                            the water pictures as data URLs (a picture opened from disk would taint WebGL)
  index.html                its stylesheet and game links point at the new files

The project folder is the game: Vercel serves it as it is (vercel.json), with no build on deploy, so the output is
committed. Every check fails the build: a PNG or missing file referenced, a key or clip missing, an outside URL.
New or changed art goes through tools/optimize_image.py first (the lowest quality that still looks identical).
Each module keeps its own function scope; the bundler understands the project's import/export forms (named imports,
`export const|let|function|async function|class`). Minifying removes comments, indentation and blank lines but keeps
line breaks, so semicolon insertion can never change the code's meaning.
"""
import base64
import glob
import hashlib
import json
import os
import posixpath
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ENTRY = "js/app.js"
JS_OUT = "js/build"
CSS_OUT = "css/build"
PAGE = "index.html"
LOCALES_JSON = "locales/locales.json"
LOCALES_JS = "locales/locales.js"
# The stylesheets of css/ in cascade order (joined into one file in this order).
STYLES = ["tokens", "base", "layout", "components", "gameplay", "animations", "learning", "responsive"]

IMPORT_RE = re.compile(r"^\s*import\s*\{([^}]*)\}\s*from\s*['\"]([^'\"]+)['\"];?\s*$", re.M | re.S)
EXPORT_DECL_RE = re.compile(r"^export\s+(const|let|function|async\s+function|class)\s+([A-Za-z_$][\w$]*)", re.M)


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def write(path, text):
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as handle:
        handle.write(text)


# ---------- Bundling ----------

def resolve(from_path, specifier):
    if not specifier.startswith("."):
        raise SystemExit(f"{from_path}: only relative imports are supported ({specifier})")
    return posixpath.normpath(posixpath.join(posixpath.dirname(from_path), specifier))


def transform(path, source):
    dependencies = []

    def replace_import(match):
        names, specifier = match.group(1), match.group(2)
        target = resolve(path, specifier)
        dependencies.append(target)
        bindings = []
        for part in names.split(","):
            part = part.strip()
            if not part:
                continue
            original, _, alias = (piece.strip() for piece in part.partition(" as "))
            bindings.append(f"{original}: {alias}" if alias else original)
        return f"const {{ {', '.join(bindings)} }} = __require({target!r});"

    body = IMPORT_RE.sub(replace_import, source)
    exported = []

    def replace_export(match):
        exported.append(match.group(2))
        return f"{match.group(1)} {match.group(2)}"

    body = EXPORT_DECL_RE.sub(replace_export, body)
    if re.search(r"^\s*export\s", body, re.M):
        raise SystemExit(f"{path}: unsupported export form")
    footer = f"\n  return {{ {', '.join(exported)} }};" if exported else ""
    return f"__define({path!r}, function () {{\n{body.rstrip()}{footer}\n}});\n", dependencies


def collect(entry):
    order, seen, visiting = [], set(), set()

    def visit(path):
        if path in seen:
            return
        if path in visiting:
            raise SystemExit(f"circular import through {path}")
        visiting.add(path)
        wrapped, dependencies = transform(path, read(path))
        for dependency in dependencies:
            visit(dependency)
        visiting.discard(path)
        seen.add(path)
        order.append(wrapped)

    visit(entry)
    return order


PRELUDE = """(function () {
'use strict';
const __factories = new Map();
const __cache = new Map();
function __define(path, factory) { __factories.set(path, factory); }
function __require(path) {
  if (!__cache.has(path)) {
    const factory = __factories.get(path);
    if (!factory) throw new Error('Module not bundled: ' + path);
    __cache.set(path, factory());
  }
  return __cache.get(path);
}
"""


# ---------- Minifying ----------

# After these, a `/` starts a regular expression rather than a division.
REGEX_AFTER_CHARS = set("(,=:[!&|?{};+-*%<>~^")
REGEX_AFTER_WORDS = {"return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "instanceof", "yield", "await"}


def minify_js(source):
    """Drops comments, indentation, trailing spaces and blank lines; strings, templates and regexes stay verbatim."""
    out = []                # output characters
    i, n = 0, len(source)
    braces = []             # for each open `${`: the brace depth to return to the template at
    depth = 0
    last = ""               # the last significant code character (for regex detection)
    word = ""               # the last identifier / keyword

    def emit_space():
        if out and out[-1] not in (" ", "\n"):
            out.append(" ")

    def read_template(start):
        """Copies a template literal from `start` (just after a backtick or `}`) until its end or a `${`."""
        nonlocal i
        j = start
        while j < n:
            c = source[j]
            if c == "\\":
                j += 2
                continue
            if c == "`":
                out.append(source[start:j + 1])
                i = j + 1
                return False
            if c == "$" and j + 1 < n and source[j + 1] == "{":
                out.append(source[start:j + 2])
                i = j + 2
                return True
            j += 1
        raise SystemExit("unterminated template literal")

    while i < n:
        c = source[i]
        if c in " \t\r":
            emit_space()
            i += 1
            continue
        if c == "\n":
            while out and out[-1] == " ":
                out.pop()
            if out and out[-1] != "\n":
                out.append("\n")
            i += 1
            continue
        if c == "/" and i + 1 < n and source[i + 1] == "/":
            while i < n and source[i] != "\n":
                i += 1
            continue
        if c == "/" and i + 1 < n and source[i + 1] == "*":
            end = source.find("*/", i + 2)
            if end < 0:
                raise SystemExit("unterminated block comment")
            emit_space()
            i = end + 2
            continue
        if c in "'\"":
            j = i + 1
            while source[j] != c:
                j += 2 if source[j] == "\\" else 1
            out.append(source[i:j + 1])
            i = j + 1
            last, word = c, ""
            continue
        if c == "`":
            out.append("`")
            if read_template(i + 1):
                braces.append(depth)
                depth += 1
            last, word = "`", ""
            continue
        if c == "/" and (last in REGEX_AFTER_CHARS or last == "" or word in REGEX_AFTER_WORDS):
            j, in_class = i + 1, False
            while True:
                ch = source[j]
                if ch == "\\":
                    j += 2
                    continue
                if ch == "[":
                    in_class = True
                elif ch == "]":
                    in_class = False
                elif ch == "/" and not in_class:
                    break
                elif ch == "\n":
                    raise SystemExit(f"could not read a regular expression near: {source[i:i + 40]!r}")
                j += 1
            j += 1
            while j < n and (source[j].isalnum() or source[j] == "_"):
                j += 1
            out.append(source[i:j])
            i = j
            last, word = "/", ""
            continue
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if braces and depth == braces[-1]:
                braces.pop()
                out.append("}")
                if read_template(i + 1):
                    braces.append(depth)
                    depth += 1
                last, word = "`", ""
                continue
        if c.isalnum() or c in "_$":
            j = i
            while j < n and (source[j].isalnum() or source[j] in "_$"):
                j += 1
            word = source[i:j]
            out.append(word)
            last = word[-1]
            i = j
            continue
        out.append(c)
        last, word = c, ""
        i += 1
    return "".join(out).strip() + "\n"


def minify_css(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{};,>])\s*", r"\1", css)
    css = re.sub(r";}", "}", css)
    return css.strip() + "\n"


# ---------- Build ----------

def bundle_source():
    modules = collect(ENTRY)
    return PRELUDE + "".join(modules) + f"__require({ENTRY!r});\n}})();\n", len(modules)


def build_locales():
    """locales/locales.js: the same data as locales.json, for pages opened from disk."""
    with open(os.path.join(ROOT, LOCALES_JSON), encoding="utf-8") as handle:
        data = json.load(handle)
    for lang in data.get("supportedLanguages", []):
        if lang not in data:
            raise SystemExit(f"{LOCALES_JSON}: supportedLanguages lists {lang!r} but it has no table")
    text = json.dumps(data, ensure_ascii=False, indent=1)
    write(LOCALES_JS, "/* GENERATED by tools/build.py from locales/locales.json. Do not edit: edit the JSON. */\n"
          f"(typeof window !== 'undefined' ? window : globalThis).BB_LOCALES = {text};\n")
    return sum(len(v) for k, v in data.items() if isinstance(v, dict))


PNG_RE = re.compile(r"assets/images/[A-Za-z0-9_/.-]+?\.png")
ASSET_RE = re.compile(r"assets/[A-Za-z0-9_\-./]+\.(?:webp|avif|js|png|ogg|m4a)")
URL_RE = re.compile(r"https?://[^\s\"'`)<>]+")
URL_ALLOWED = (re.compile(r"^http://www\.w3\.org/"), re.compile(r"^https://gsap\.com(/standard-license\.?)?$"))
WATER = "assets/images/background/water-texture"


def hashed(folder, stem, ext, text):
    """folder/stem.<hash>.ext, the older builds of it removed. -> the path written."""
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:10]
    for old in glob.glob(os.path.join(ROOT, folder, f"{stem}.*{ext}")):
        os.remove(old)
    path = f"{folder}/{stem}.{digest}{ext}"
    write(path, text)
    return path


def water_scripts():
    """The water pictures as data-URL scripts, for pages opened from disk (WebGL refuses file:// pictures)."""
    for kind in ("avif", "webp"):
        with open(os.path.join(ROOT, f"{WATER}.{kind}"), "rb") as handle:
            data = base64.b64encode(handle.read()).decode("ascii")
        write(f"{WATER}.{kind}.js", "/* The canal's water band for the moving-water shader, for pages opened from disk (built by tools/build.py). */\n"
              f"(window.WATER_TEXTURE_DATA = window.WATER_TEXTURE_DATA || {{}}).{kind} = 'data:image/{kind};base64,{data}';\n")


def link_page(game, styles):
    """index.html: one stylesheet link (css/build/) and the game's links (js/build/), whatever they pointed at before."""
    html = read(PAGE)
    html = re.sub(r'\n\s*<link rel="stylesheet" href="css/[^"]+">', "", html)
    icon = '<link rel="icon" href="data:,">'
    if icon not in html:
        raise SystemExit(f"{PAGE}: expected {icon!r}")
    html = html.replace(icon, f'{icon}\n  <link rel="stylesheet" href="{styles}">')
    html, n1 = re.subn(r'data-bundle="[^"]+"', f'data-bundle="{game}"', html)
    html, n2 = re.subn(r'<link rel="preload" href="[^"]+" as="script">', f'<link rel="preload" href="{game}" as="script">', html)
    if n1 != 1 or n2 != 1:
        raise SystemExit(f"{PAGE}: expected one data-bundle and one script preload")
    write(PAGE, html)
    return html


def check(texts):
    """No PNG, every assets/ path exists, no outside URL."""
    joined = "\n".join(texts.values()).replace("../../assets/", "assets/").replace("../assets/", "assets/")
    left = sorted(set(PNG_RE.findall(joined)))
    if left:
        raise SystemExit(f"PNG references left: {left}")
    absent = sorted(p for p in set(ASSET_RE.findall(joined)) if not os.path.isfile(os.path.join(ROOT, p)))
    if absent:
        raise SystemExit(f"referenced files missing: {absent}")
    outside = sorted({f"{name}: {u}" for name, text in texts.items() for u in URL_RE.findall(text) if not any(r.match(u) for r in URL_ALLOWED)})
    if outside:
        raise SystemExit(f"outside URLs: {outside}")


def served_files():
    """What a visit can fetch: the page, its scripts and styles, the text and the media (not the sources or tools)."""
    out = [PAGE, "js/i18n.js", "js/boot.js", "js/libs/gsap.min.js"]
    for folder in (JS_OUT, CSS_OUT, "locales", "assets"):
        for d, _, names in os.walk(os.path.join(ROOT, folder)):
            out += [os.path.relpath(os.path.join(d, n), ROOT) for n in names if not n.startswith(".")]
    return out


def build():
    keys = build_locales()
    source, count = bundle_source()
    game = hashed(JS_OUT, "game", ".js", "/* Bridge Builder: Triangles. Built by tools/build.py from js/ (entry js/app.js). */\n" + minify_js(source))
    css = "\n".join(read(f"css/{name}.css") for name in STYLES).replace("../assets/", "../../assets/")   # one folder deeper
    styles = hashed(CSS_OUT, "app", ".css", "/* Built by tools/build.py from css/. */\n" + minify_css(css))
    water_scripts()
    html = link_page(game, styles)
    texts = {PAGE: html, game: read(game), styles: read(styles), "js/i18n.js": read("js/i18n.js"), "js/boot.js": read("js/boot.js"),
             "js/libs/gsap.min.js": read("js/libs/gsap.min.js"), LOCALES_JSON: read(LOCALES_JSON)}
    check(texts)
    warm = re.search(r'data-warm="([^"]*)"', html)
    unused = [src for src in (warm.group(1).split() if warm else []) if src not in texts[game]]
    if unused:
        raise SystemExit(f"{PAGE}: data-warm lists pictures the game no longer uses: {unused}")

    files = served_files()
    total = sum(os.path.getsize(os.path.join(ROOT, f)) for f in files)
    report_path = os.path.join(ROOT, "docs", "build-report.json")
    report = json.load(open(report_path, encoding="utf-8")) if os.path.isfile(report_path) else {}
    report.update({
        "scripts": {game: os.path.getsize(os.path.join(ROOT, game)), "js/libs/gsap.min.js": os.path.getsize(os.path.join(ROOT, "js/libs/gsap.min.js")),
                    "js/i18n.js": os.path.getsize(os.path.join(ROOT, "js/i18n.js")), "js/boot.js": os.path.getsize(os.path.join(ROOT, "js/boot.js"))},
        "styles": {styles: os.path.getsize(os.path.join(ROOT, styles))},
        "unminified_bundle": len(source.encode("utf-8")),
        "total": {"files": len(files), "bytes": total},
    })
    report.pop("unminified", None)
    with open(report_path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=1)
    print(f"{LOCALES_JS}: {keys} strings")
    print(f"{game}: {count} modules, {os.path.getsize(os.path.join(ROOT, game)) / 1024:.0f} KB (from {len(source) / 1024:.0f} KB); {styles}")
    print(f"the game: {len(files)} files, {total / 1e6:.2f} MB")


if __name__ == "__main__":
    build()
    sys.exit(0)
