// Run before every push (CI runs it too): node scripts/check.mjs
// 1. data/library.js loads and every item is well formed.
// 2. details.json matches the library and holds only plain text.
// 3. Nothing private (watch log, notes, profile, tastes, advice) or secret is in this public repo.
// 4. The pages keep their security rules: no inline scripts or inline event handlers, a strict
//    Content-Security-Policy, and no eval-style code.
// Node 18+, no packages to install.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const fail = (m) => errors.push(m);
const read = (p) => readFileSync(join(root, p), 'utf8');

// ── 1. data/library.js ──
const ctx = { window: {} };
vm.runInNewContext(read('data/library.js'), ctx);
const L = ctx.window.LIBRARY;
const TYPES = new Set(['movie', 'show', 'game']);
// Image hosts the site may load posters and backdrops from. Add a host here only if it is a
// well-known public image server; the page's Content-Security-Policy allows any https image.
const IMAGE_HOSTS = new Set(['m.media-amazon.com', 'cdn.cloudflare.steamstatic.com', 'shared.cloudflare.steamstatic.com',
  'www.metacritic.com', 'image.tmdb.org', 'cdn1.epicgames.com', 'cdn1.unrealengine.com', 'cdn2.unrealengine.com', 'upload.wikimedia.org', 'thumb.wikimedia.org', 'static.tvmaze.com',
  'is1-ssl.mzstatic.com', 'images.igdb.com']);
const SAFE_URL = /^https:\/\/[^\s"'()<>\\`]+$/;
const keys = new Set();
if (!L || !Array.isArray(L.items) || !Array.isArray(L.hero)) fail('data/library.js must set window.LIBRARY = {updated, hero, items}');
else {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(L.updated || '')) fail('LIBRARY.updated must be a YYYY-MM-DD date');
  // Fields the public site may hold. Anything else is refused, so private fields can't slip in.
  const ALLOWED = new Set(['id', 'title', 'type', 'year', 'genre', 'rating', 'watched', 'status', 'progress', 'seasonsWatched',
    'review', 'added', 'watchedAt', 'imdbRating', 'rtScore', 'audienceScore', 'top100Rank', 'steam', 'epic', 'stores',
    'featured', 'featuredOrder', 'poster', 'poster2', 'backdrop', 'series', 'name']);
  const ids = new Set(), norms = new Set(), names = new Map();
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
  L.items.forEach((i, n) => {
    const at = `item ${n} (${i.title})`;
    for (const k of Object.keys(i)) if (!ALLOWED.has(k)) fail(`${at}: field "${k}" is not a public field`);
    if (!Number.isInteger(i.id) || ids.has(i.id)) fail(`${at}: id must be a unique whole number`);
    ids.add(i.id);
    if (!i.title || typeof i.title !== 'string') fail(`${at}: missing title`);
    if (/[<"`]/.test(i.title || '') || /[<"`]/.test(i.genre || '') || /[<`]/.test(i.review || '')) fail(`${at}: title, genre and review can't contain < " or \``);
    if (!TYPES.has(i.type)) fail(`${at}: type must be movie, show or game`);
    if (!Number.isInteger(i.rating) || i.rating < 0 || i.rating > 10) fail(`${at}: rating must be 0-10 (0 = not rated)`);
    if (i.watched !== 0 && i.watched !== 1) fail(`${at}: watched must be 0 or 1`);
    if (![0, 1, 2, 3].includes(i.status)) fail(`${at}: status must be 0, 1, 2 or 3`);
    if (i.imdbRating != null && !(typeof i.imdbRating === 'number' && i.imdbRating >= 0 && i.imdbRating <= 10)) fail(`${at}: imdbRating must be 0-10 or null`);
    for (const f of ['rtScore', 'audienceScore']) if (i[f] != null && !(Number.isInteger(i[f]) && i[f] >= 0 && i[f] <= 100)) fail(`${at}: ${f} must be 0-100 or null`);
    for (const f of ['poster', 'poster2', 'backdrop']) {
      if (i[f] == null) continue;
      if (!SAFE_URL.test(i[f])) { fail(`${at}: ${f} must be a plain https link`); continue; }
      const host = new URL(i[f]).host;
      if (!IMAGE_HOSTS.has(host)) fail(`${at}: ${f} host ${host} is not in IMAGE_HOSTS (scripts/check.mjs)`);
    }
    const nk = i.type + '|' + norm(i.title) + '|' + (i.year || '');
    if (norms.has(nk)) fail(`${at}: duplicate title`);
    norms.add(nk);
    // name: what the site shows instead of the title; no two titles of one type may look the same
    if (i.name != null && (typeof i.name !== 'string' || !i.name.trim() || /[<>&"`]/.test(i.name.replace(/ & /g, ' ')))) fail(`${at}: name must be plain text`);
    const shown = i.type + '|' + norm(i.name || i.title);
    if (names.has(shown)) fail(`${at}: shows the same name as "${names.get(shown)}"; give one of them a clearer "name"`);
    names.set(shown, i.title);
    keys.add(i.title + '||' + i.type);
  });
  // top: the owner's own order for the Top 100 lists, {movie: [titles], show: [titles]}
  for (const [type, titles] of Object.entries(L.top || {})) for (const title of titles) {
    if (!L.items.some((i) => i.type === type && norm(i.title) === norm(title))) fail(`top: "${title}" (${type}) is not in items`);
  }
  L.items.forEach((i) => { if (i.series != null && !/^[a-z0-9 '-]+$/.test(i.series)) fail(`${i.title}: series must be plain lowercase text`); });
  for (const list of ['hero', 'recent']) (L[list] || []).forEach(([type, title]) => {
    if (!L.items.some((i) => i.type === type && norm(i.title) === norm(title))) fail(`${list}: "${title}" (${type}) is not in items`);
  });
}

// ── 2. details.json ──
const DETAIL_FIELDS = new Set(['ov', 'd', 'tg', 'dir', 'cr', 'cast', 'rt', 'age', 'b', 'st', 'net', 'dev', 'pub', 'plat']);
let details = {};
try { details = JSON.parse(read('details.json')); } catch (e) { fail('details.json is not valid JSON: ' + e.message); }
for (const [k, d] of Object.entries(details)) {
  if (!keys.has(k)) fail(`details.json: "${k}" is not a title in data/library.js (key is "Title||type")`);
  for (const [f, v] of Object.entries(d)) {
    if (!DETAIL_FIELDS.has(f)) fail(`details.json "${k}": unknown field "${f}"`);
    if (f === 'rt' ? !Number.isInteger(v) : typeof v !== 'string') fail(`details.json "${k}": ${f} has the wrong type`);
    if (typeof v === 'string' && /[<`]/.test(v)) fail(`details.json "${k}": ${f} must be plain text (no < or \`)`);
    if (f === 'b' && !/^[A-Za-z0-9_-]+\.(jpg|png|webp)$/.test(v)) fail(`details.json "${k}": b must be a TMDB image file name`);
  }
}

// every hero title needs a wide picture: "backdrop" in library.js or "b" in details.json
for (const [type, title] of L?.hero || []) {
  const it = L.items.find((i) => i.type === type && i.title === title);
  if (!it?.backdrop && !details[title + '||' + type]?.b) fail(`hero: "${title}" has no wide picture; run: node scripts/add-title.mjs --hero-pictures`);
}

// ── 3. Private files and secrets ──
const PRIVATE_PATHS = [/^log\//, /^history\//, /^profile\.json$/, /^tastes?\.json$/, /^advice\//, /^summary\.json$/,
  /(^|\/)\.env/, /config\.php$/, /\.(key|pem)$/];
const SECRET = [/api[_-]?key\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}/i, /client[_-]?secret\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}/i,
  /\bghp_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/, /\bsk-[A-Za-z0-9-]{20,}/, /\bAIza[0-9A-Za-z_\-]{30,}/,
  /\b[0-9]{8,10}:AA[A-Za-z0-9_-]{30,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b[A-Za-z0-9._%+-]+@gmail\.com\b/];
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const p = join(dir, name), rel = relative(root, p);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    files.push(rel);
    if (PRIVATE_PATHS.some((r) => r.test(rel))) fail(`${rel}: private file, it belongs in your private library-data repo`);
    if (/\.(html|js|mjs|json|md|txt|css|yml|yaml)$/.test(name)) {
      const text = readFileSync(p, 'utf8');
      for (const r of SECRET) if (r.test(text)) fail(`${rel}: looks like a key, secret or personal email (${r})`);
    }
  }
}
walk(root);

// ── 4. Page security rules ──
for (const rel of files.filter((f) => f.endsWith('.html') && !f.startsWith('starter/'))) {
  const html = read(rel);
  if (/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html)) fail(`${rel}: inline <script> found; put code in a .js file`);
  if (/<[^>]+\son[a-z]+\s*=/i.test(html)) fail(`${rel}: inline event handler (on...=) found; use data-click etc.`);
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  if (!csp) fail(`${rel}: missing Content-Security-Policy meta tag`);
  else if (!/script-src 'self'(;|$)/.test(csp[1]) || /unsafe-eval|script-src[^;]*unsafe-inline/.test(csp[1])) fail(`${rel}: Content-Security-Policy must keep script-src 'self' only`);
}
for (const rel of files.filter((f) => /^js\/.*\.js$/.test(f))) {
  const js = read(rel);
  if (/\beval\s*\(|new Function\s*\(|setTimeout\(\s*['"`]|\.insertAdjacentHTML\(\s*['"][^'"]+['"]\s*,\s*location/.test(js)) fail(`${rel}: eval-style code found`);
  if (/\son[a-z]+="/.test(js)) fail(`${rel}: builds an inline event handler (on...="); use data-click etc.`);
  if (/https?:\/\/[^'"`\s]*\?[^'"`\s]*(api_?key|key|token|secret)=/i.test(js)) fail(`${rel}: calls an API with a key in the address`);
}
if (!existsSync(join(root, 'LICENSE'))) fail('LICENSE is missing');

if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s). Fix before pushing.`); process.exit(1); }
console.log(`OK: ${L.items.length} items, ${L.hero.length} hero titles, ${Object.keys(details).length} details, no private files, secrets or inline scripts.`);
