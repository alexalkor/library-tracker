// Add a movie, show or game to the library (or fill in what an existing entry is missing),
// with its poster, year, genre and details looked up online.
//
//   node scripts/add-title.mjs --type movie --title "Dune: Part Two" --rating 9 --status done
//   node scripts/add-title.mjs --type show --title "Severance" --status progress --dry-run
//   node scripts/add-title.mjs --hero-pictures   (after a hero change: finds missing wide pictures)
//
// Options: --type movie|show|game (required), --title (required), --year 2024, --rating 0-10,
//          --status done|progress|none, --dry-run (print, don't write), --no-lookup (offline).
//
// Free sources, no key needed: TVMaze (shows), Steam (games), then IMDb (posters, wide pictures) and Wikipedia as
// backups for everything. With your own keys in the environment (never in a file in this repo) it also uses:
//   TMDB_API_KEY  themoviedb.org (best posters, backdrops, cast and descriptions for movies and shows)
//   OMDB_API_KEY  omdbapi.com (IMDb rating, Rotten Tomatoes and Metacritic scores)
// What it can't find stays empty; nothing is guessed. Run node scripts/check.mjs afterwards.
// Node 18+, no packages to install.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const UA = 'library-tracker/1.0 (+https://github.com/alexalkor/library-tracker)';

export function parseArgs(argv) {
  const o = { lookup: true, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--no-lookup') o.lookup = false;
    else if (/^--(type|title|year|rating|status)$/.test(a)) o[a.slice(2)] = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  if (!['movie', 'show', 'game'].includes(o.type)) throw new Error('--type must be movie, show or game');
  if (!o.title || !o.title.trim()) throw new Error('--title is required');
  o.title = o.title.trim();
  if (o.year != null) { o.year = Number(o.year); if (!Number.isInteger(o.year)) throw new Error('--year must be a year like 2024'); }
  if (o.rating != null) { o.rating = Number(o.rating); if (!Number.isInteger(o.rating) || o.rating < 0 || o.rating > 10) throw new Error('--rating must be a whole number 0-10'); }
  if (o.status != null && !['done', 'progress', 'none'].includes(o.status)) throw new Error('--status must be done, progress or none');
  return o;
}

// ── Plain-text and link hygiene: everything from outside is cleaned before it is saved ──
const text = (s, max = 600) => {
  if (s == null) return '';
  const t = String(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/[<`]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
};
const plain = (s, max) => text(s, max).replace(/"/g, '');
const link = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'()<>\\`]+$/.test(u) ? u : null);
const yearOf = (s) => { const m = /\b(18|19|20)\d{2}\b/.exec(String(s || '')); return m ? Number(m[0]) : null; };
const list = (a, n) => (a || []).filter(Boolean).slice(0, n).join(', ');
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');

async function getJSON(url, fetchImpl) {
  try {
    const r = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// ── Sources. Each returns {fields for the item, details, source name} or null ──
async function fromTMDB(o, env, f) {
  const key = env.TMDB_API_KEY; if (!key || o.type === 'game') return null;
  const kind = o.type === 'movie' ? 'movie' : 'tv';
  const yr = o.year ? (kind === 'movie' ? `&year=${o.year}` : `&first_air_date_year=${o.year}`) : '';
  const s = await getJSON(`https://api.themoviedb.org/3/search/${kind}?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(o.title)}${yr}`, f);
  const hit = s?.results?.[0]; if (!hit) return null;
  const extra = kind === 'movie' ? 'credits,release_dates' : 'credits,content_ratings';
  const d = await getJSON(`https://api.themoviedb.org/3/${kind}/${hit.id}?api_key=${encodeURIComponent(key)}&append_to_response=${extra}`, f);
  if (!d) return null;
  const crew = d.credits?.crew || [];
  const cert = kind === 'movie'
    ? (d.release_dates?.results || []).find((r) => r.iso_3166_1 === 'US')?.release_dates?.find((x) => x.certification)?.certification
    : (d.content_ratings?.results || []).find((r) => r.iso_3166_1 === 'US')?.rating;
  return {
    source: 'TMDB',
    item: { year: yearOf(d.release_date || d.first_air_date), genre: plain(list((d.genres || []).map((g) => g.name), 3), 80),
      poster: d.poster_path ? link(`https://image.tmdb.org/t/p/w500${d.poster_path}`) : null },
    details: { ov: text(d.overview), tg: text(d.tagline, 140), dir: plain(list(crew.filter((c) => c.job === 'Director').map((c) => c.name), 3), 120),
      cr: plain(list((d.created_by || []).map((c) => c.name), 3), 120), cast: plain(list((d.credits?.cast || []).map((c) => c.name), 4), 160),
      rt: Number.isInteger(d.runtime) ? d.runtime : Number.isInteger(d.episode_run_time?.[0]) ? d.episode_run_time[0] : null,
      age: plain(cert, 12), net: plain(list((d.networks || []).map((n) => n.name), 2), 60), st: plain(kind === 'tv' ? d.status : '', 30),
      b: d.backdrop_path && /^\/[A-Za-z0-9_-]+\.(jpg|png|webp)$/.test(d.backdrop_path) ? d.backdrop_path.slice(1) : '' },
  };
}

async function fromTVMaze(o, env, f) {
  if (o.type !== 'show') return null;
  const s = await getJSON(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(o.title)}&embed=cast`, f);
  if (!s) return null;
  return {
    source: 'TVMaze',
    item: { year: yearOf(s.premiered), genre: plain(list(s.genres, 3), 80), poster: link(s.image?.original) },
    details: { ov: text(s.summary), cast: plain(list((s._embedded?.cast || []).map((c) => c.person?.name), 4), 160),
      net: plain(s.network?.name || s.webChannel?.name, 60), st: plain(s.status, 30), rt: Number.isInteger(s.averageRuntime) ? s.averageRuntime : null },
  };
}

async function fromSteam(o, env, f) {
  if (o.type !== 'game') return null;
  const s = await getJSON(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(o.title)}&l=english&cc=US`, f);
  const items = s?.items || [];
  const want = norm(o.title);
  const hit = items.find((x) => norm(x.name) === want) || items.find((x) => norm(x.name).includes(want)) || items[0];
  if (!hit?.id || !Number.isInteger(hit.id)) return null;
  const a = (await getJSON(`https://store.steampowered.com/api/appdetails?appids=${hit.id}&l=english`, f))?.[hit.id]?.data;
  const plats = a?.platforms ? Object.entries({ windows: 'PC', mac: 'Mac', linux: 'Linux' }).filter(([k]) => a.platforms[k]).map(([, v]) => v) : [];
  return {
    source: 'Steam',
    item: { year: yearOf(a?.release_date?.date), genre: plain(list((a?.genres || []).map((g) => g.description), 2), 80),
      poster: `https://cdn.cloudflare.steamstatic.com/steam/apps/${hit.id}/library_600x900_2x.jpg`,
      backdrop: `https://cdn.cloudflare.steamstatic.com/steam/apps/${hit.id}/library_hero.jpg`,
      rtScore: Number.isInteger(a?.metacritic?.score) ? a.metacritic.score : null },
    details: { ov: text(a?.short_description), dev: plain(list(a?.developers, 2), 120), pub: plain(list(a?.publishers, 2), 120), plat: plain([...new Set(plats)].join(', '), 80) },
  };
}

async function fromWikipedia(o, env, f) {
  const hint = { movie: 'film', show: 'TV series', game: 'video game' }[o.type];
  for (const q of [o.year ? `${o.title} (${o.year} ${hint})` : null, `${o.title} (${hint})`, o.title].filter(Boolean)) {
    const d = await getJSON(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/ /g, '_'))}`, f);
    if (!d || d.type === 'disambiguation' || !d.extract) continue;
    return { source: 'Wikipedia', item: { year: o.year ? null : yearOf(d.description), poster: link(d.originalimage?.source || d.thumbnail?.source) },
      details: { ov: text(d.extract) } };
  }
  return null;
}

// Backup poster and wide picture for every type: IMDb's public title search (no key).
// The wide picture is the largest landscape still among the title's trailers
// (IMDb's own quiz, interview and list clips are skipped: their stills are promo cards).
export function widestStill(videos) {
  const ok = (videos || []).filter((v) => /trailer|teaser/i.test(v.l || '')).map((v) => v.i || {}).filter((i) => i.width >= 1200 && i.width / i.height > 1.55 && i.width / i.height < 2.6 && /\._V1_.*\.jpg$/.test(i.imageUrl));
  const best = ok.sort((a, b) => b.width - a.width)[0];
  return best ? link(best.imageUrl.replace(/\._V1_.*\.jpg$/, '._V1_QL80_UX1920_.jpg')) : null;
}
async function fromIMDb(o, env, f) {
  const kinds = { movie: ['movie', 'tvMovie', 'video'], show: ['tvSeries', 'tvMiniSeries'], game: ['videoGame'] }[o.type];
  const s = await getJSON(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent((o.title + ' ' + (o.year || '')).trim().toLowerCase())}.json?includeVideos=1`, f);
  const hit = (s?.d || []).find((d) => kinds.includes(d.qid) && d.i?.imageUrl && norm(d.l) === norm(o.title) && (!o.year || Math.abs(d.y - o.year) <= 1));
  if (!hit) return null;
  return { source: 'IMDb', item: { year: Number.isInteger(hit.y) ? hit.y : null, poster: link(hit.i.imageUrl.replace(/\._V1_.*\.jpg$/, '._V1_SX600.jpg')), backdrop: o.type === 'game' ? null : widestStill(hit.v) }, details: { cast: plain(hit.s, 160) } };
}

async function fromOMDb(o, env, f) {
  const key = env.OMDB_API_KEY; if (!key) return null;
  const kind = { movie: 'movie', show: 'series', game: 'game' }[o.type];
  const d = await getJSON(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&t=${encodeURIComponent(o.title)}&type=${kind}${o.year ? `&y=${o.year}` : ''}`, f);
  if (!d || d.Response !== 'True') return null;
  const rt = (d.Ratings || []).find((r) => r.Source === 'Rotten Tomatoes')?.Value;
  const imdb = parseFloat(d.imdbRating);
  return { source: 'OMDb', item: { imdbRating: o.type !== 'game' && imdb >= 0 && imdb <= 10 ? imdb : null, rtScore: rt ? parseInt(rt, 10) : null } };
}

export async function lookup(o, env = process.env, fetchImpl = fetch) {
  const order = { movie: [fromTMDB, fromIMDb, fromWikipedia], show: [fromTMDB, fromTVMaze, fromIMDb, fromWikipedia], game: [fromSteam, fromIMDb, fromWikipedia] }[o.type];
  const found = { item: {}, details: {}, sources: [] };
  const merge = (r) => {
    if (!r) return;
    let used = false;
    for (const [k, v] of Object.entries(r.item || {})) if (v != null && v !== '' && found.item[k] == null) { found.item[k] = v; used = true; }
    for (const [k, v] of Object.entries(r.details || {})) if (v != null && v !== '' && found.details[k] == null) { found.details[k] = v; used = true; }
    if (used) found.sources.push(r.source);
  };
  for (const src of order) {
    const r = await src(o, env, fetchImpl);
    merge(r);
    const p = r?.item?.poster; // the second source's poster is kept as the backup
    if (p && p !== found.item.poster && !found.item.poster2) found.item.poster2 = p;
  }
  merge(await fromOMDb(o, env, fetchImpl));
  return found;
}

// ── Reading and writing the data files, keeping their one-entry-per-line layout ──
export function readLibrary(dir) {
  const src = readFileSync(join(dir, 'data/library.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(src, ctx);
  const head = src.slice(0, src.indexOf('window.LIBRARY='));
  return { head, L: JSON.parse(JSON.stringify(ctx.window.LIBRARY)) };
}
export function writeLibrary(dir, { head, L }) {
  writeFileSync(join(dir, 'data/library.js'), head + 'window.LIBRARY={\nupdated:' + JSON.stringify(L.updated) + ',\nhero:' + JSON.stringify(L.hero)
    + (L.recent ? ',\nrecent:' + JSON.stringify(L.recent) : '') + (L.top ? ',\ntop:' + JSON.stringify(L.top) : '')
    + ',\nitems:[\n' + L.items.map((i) => JSON.stringify(i)).join(',\n') + '\n]};\n');
}
export function writeDetails(dir, d) {
  const keys = Object.keys(d);
  writeFileSync(join(dir, 'details.json'), keys.length ? '{\n' + keys.map((k) => JSON.stringify(k) + ':' + JSON.stringify(d[k])).join(',\n') + '\n}\n' : '{}\n');
}

export function applyTitle(lib, details, o, found, now = Date.now(), today = new Date().toISOString().slice(0, 10)) {
  const L = lib.L;
  let it = L.items.find((i) => i.type === o.type && norm(i.title) === norm(o.title) && (!o.year || !i.year || i.year === o.year));
  const isNew = !it;
  if (isNew) {
    it = { id: L.items.reduce((m, i) => Math.max(m, i.id), 0) + 1, title: plain(o.title, 200), type: o.type, year: o.year || null, genre: '',
      rating: 0, review: '', imdbRating: null, rtScore: null, audienceScore: null, watched: 0, status: 0, progress: 0, seasonsWatched: [], added: now };
    L.items.push(it);
  }
  for (const [k, v] of Object.entries(found.item)) if (it[k] == null || it[k] === '' || (k === 'year' && !it.year)) it[k] = v;
  if (o.rating != null) it.rating = o.rating;
  if (o.status === 'done') Object.assign(it, { watched: 1, status: 1, progress: 100, watchedAt: it.watchedAt || now });
  if (o.status === 'progress') Object.assign(it, { watched: 0, status: 2 });
  if (o.status === 'none') Object.assign(it, { watched: 0, status: 0, progress: 0 });
  const key = it.title + '||' + it.type;
  const d = { ...(details[key] || {}) };
  for (const [k, v] of Object.entries(found.details)) if (d[k] == null || d[k] === '') d[k] = v;
  for (const k of Object.keys(d)) if (d[k] == null || d[k] === '') delete d[k];
  if (Object.keys(d).length) details[key] = d;
  L.updated = today;
  return { item: it, details: details[key] || null, isNew };
}

// Finds a wide picture for every hero title that has none. Run after any hero change.
async function heroPictures() {
  const lib = readLibrary(root);
  const details = JSON.parse(readFileSync(join(root, 'details.json'), 'utf8'));
  let missing = 0;
  for (const [type, title] of lib.L.hero) {
    const it = lib.L.items.find((i) => i.type === type && i.title === title);
    if (!it || it.backdrop || details[title + '||' + type]?.b) continue;
    const found = await lookup({ type, title, year: it.year });
    if (found.item.backdrop) it.backdrop = found.item.backdrop;
    else if (found.details.b) (details[title + '||' + type] ||= {}).b = found.details.b;
    else missing++;
    console.log(title + ': ' + (it.backdrop || found.details.b || 'NOT FOUND, put a wide picture link in "backdrop" by hand'));
  }
  writeLibrary(root, lib);
  writeDetails(root, details);
  if (missing) process.exitCode = 1;
}

async function main() {
  if (process.argv[2] === '--hero-pictures') return heroPictures();
  const o = parseArgs(process.argv.slice(2));
  const lib = readLibrary(root);
  const details = JSON.parse(readFileSync(join(root, 'details.json'), 'utf8'));
  const found = o.lookup ? await lookup(o) : { item: {}, details: {}, sources: [] };
  const r = applyTitle(lib, details, o, found);
  console.log(JSON.stringify({ added: r.isNew, item: r.item, details: r.details, sources: found.sources }, null, 1));
  if (!found.item.poster && !r.item.poster) console.log('No poster found. Put a poster link in "poster" by hand (https only), then run the check.');
  if (o.dryRun) { console.log('(dry run: nothing written)'); return; }
  writeLibrary(root, lib);
  writeDetails(root, details);
  console.log('Saved data/library.js and details.json. Now run: node scripts/check.mjs');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
