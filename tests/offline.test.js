/**
 * The page needs nothing from outside its folder, and every word and picture it names is there (Node only:
 * `node tests/offline.test.js`; pass `dist` to audit the production build: `node tests/offline.test.js dist`).
 *   no runtime file loads anything by http(s) (XML namespaces and the GSAP licence comment are not loads);
 *   every T('key') and data-i18n key is in locales/locales.json (English);
 *   every assets/ path written in the scripts, styles and page exists;
 *   every voice clip of the manifest exists in both formats (Ogg Opus and AAC).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, assert, report } from './harness.js';

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = process.argv[2] ? join(PROJECT, process.argv[2]) : PROJECT;
const SKIP_DIRS = new Set(['node_modules', '.git', 'tools', 'tests', 'docs', 'dist', 'test-results', '.vercel']);
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const files = walk(ROOT);
const rel = (f) => relative(ROOT, f).split('\\').join('/');
const runtime = files.filter((f) => ['.js', '.css', '.html', '.json'].includes(extname(f)) && !rel(f).startsWith('assets/'));
const text = (f) => readFileSync(f, 'utf8');
const locales = JSON.parse(readFileSync(join(ROOT, 'locales/locales.json'), 'utf8'));
const EN = locales[locales.defaultLanguage ?? 'en'];

test('no runtime file loads anything from outside the folder (no http(s) loads, no CDN, no remote fonts)', () => {
  const allowed = [/^http:\/\/www\.w3\.org\//, /^https:\/\/gsap\.com(\/standard-license\.?)?$/];
  const bad = [];
  for (const f of runtime.concat(files.filter((x) => rel(x).startsWith('assets/') && extname(x) === '.js'))) {
    const body = text(f);
    for (const m of body.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<>]*/gi)) {
      const url = m[0];
      if (!/^https?:/i.test(url)) { if (/^\/\/(www\.|cdn|fonts|unpkg|jsdelivr)/i.test(url)) bad.push(`${rel(f)}: ${url}`); continue; }
      if (allowed.some((re) => re.test(url))) continue;
      bad.push(`${rel(f)}: ${url}`);
    }
    if (/\bimport\s*\(\s*['"]https?:/.test(body) || /@import\s+url\(\s*['"]?https?:/.test(body)) bad.push(`${rel(f)}: remote import`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('every T(\'key\') and data-i18n key used is in locales.json', () => {
  const missing = new Set();
  for (const f of runtime.filter((x) => !rel(x).startsWith('locales/') && !rel(x).includes('libs/'))) {
    const body = text(f);
    for (const m of body.matchAll(/\bT\(\s*'([A-Za-z0-9_.]+)'/g)) if (m[1] !== 'key' && !(m[1] in EN)) missing.add(`${rel(f)}: ${m[1]}`);
    for (const m of body.matchAll(/data-i18n(?:-aria-label|-alt)?="([^"]+)"/g)) if (!(m[1] in EN)) missing.add(`${rel(f)}: ${m[1]}`);
  }
  assert.deepEqual([...missing], []);
});

test('locales.json is English only, and every string is non-empty', () => {
  assert.deepEqual(locales.supportedLanguages, ['en']);
  const empty = Object.entries(EN).filter(([, v]) => !String(v).trim()).map(([k]) => k);
  assert.deepEqual(empty, []);
});

test('every assets/ path the page, styles and scripts name exists', () => {
  const missing = new Set();
  for (const f of runtime) {
    const body = text(f);
    for (const m of body.matchAll(/(?:\.\.\/)?(assets\/[A-Za-z0-9_\-./]+\.(?:png|webp|avif|jpg|svg|m4a|ogg|mp3|js|woff2?))/g)) {
      if (!existsSync(join(ROOT, m[1]))) missing.add(`${rel(f)}: ${m[1]}`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('every voice clip of the manifest is there as Ogg Opus and AAC', async () => {
  const body = text(join(PROJECT, 'js/data/vo-lines.js'));     // the manifest of the source (dist bundles it)
  const keys = [...body.matchAll(/^\s{2}([A-Za-z0-9]+): Object\.freeze/gm)].map((m) => m[1]);
  assert.ok(keys.length > 100, `clips in the manifest: ${keys.length}`);
  const missing = [];
  for (const key of keys) for (const ext of ['ogg', 'm4a']) if (!existsSync(join(ROOT, `assets/VO/en/${key}.${ext}`))) missing.push(`${key}.${ext}`);
  assert.deepEqual(missing, []);
});

report(`offline (${process.argv[2] || 'source'})`);
