// Builds tastes.json (what you rate high or low) and advice/candidates.json (titles you haven't finished, ranked for you).
// Usage: node tools/tastes.mjs ../library
// Reads the public library (ratings, genres), its details.json (directors, creators, studios, cast),
// this repo's log/ (newer ratings count more) and, if you keep one, watchlist.json: titles not in the library yet,
// as [{"type":"movie","title":"...","year":2024,"from":"friend's tip"}].
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const lib = process.argv[2] || '../library';
const here = fileURLToPath(new URL('..', import.meta.url));
const ctx = { window: {} };
vm.runInNewContext(readFileSync(join(lib, 'data/library.js'), 'utf8'), ctx);
const items = ctx.window.LIBRARY.items;
const details = JSON.parse(readFileSync(join(lib, 'details.json'), 'utf8'));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');

// Latest rating date per title from the private log, so recent opinions weigh more
const lastRated = {};
if (existsSync(join(here, 'log'))) for (const f of readdirSync(join(here, 'log')).filter((f) => f.endsWith('.jsonl'))) {
  for (const line of readFileSync(join(here, 'log', f), 'utf8').split('\n').filter(Boolean)) {
    const e = JSON.parse(line);
    if (e.rating != null) lastRated[e.type + '|' + norm(e.title)] = e.date;
  }
}
const now = Date.now();
const weight = (i) => { const d = lastRated[i.type + '|' + norm(i.title)]; if (!d) return 1; const yrs = (now - Date.parse(d)) / 3.15e10; return 1 + Math.max(0, 1 - yrs); };

const split = (s) => String(s || '').split(/,\s*/).map((x) => x.trim()).filter(Boolean);
function features(i) {
  const d = details[i.title + '||' + i.type] || {};
  const f = split(i.genre).map((g) => 'genre:' + g);
  split(d.dir).forEach((x) => f.push('director:' + x));
  split(d.cr).slice(0, 3).forEach((x) => f.push('creator:' + x));
  split(d.dev).forEach((x) => f.push('studio:' + x));
  split(d.cast).slice(0, 4).forEach((x) => f.push('cast:' + x));
  return f;
}

const tastes = { updated: new Date().toISOString().slice(0, 10), note: 'Built by tools/tastes.mjs. Score = how far above or below your average you rate titles with this feature, weighted by how many you rated.', types: {} };
for (const type of ['movie', 'show', 'game']) {
  const rated = items.filter((i) => i.type === type && i.rating > 0);
  const mean = rated.reduce((a, i) => a + i.rating, 0) / (rated.length || 1);
  const acc = {};
  for (const i of rated) for (const f of features(i)) { const a = (acc[f] = acc[f] || { n: 0, sum: 0, w: 0 }); const w = weight(i); a.n++; a.w += w; a.sum += (i.rating - mean) * w; }
  const scored = Object.entries(acc).filter(([, a]) => a.n >= 2).map(([f, a]) => ({ f, n: a.n, avgDiff: +(a.sum / a.w).toFixed(2), score: +((a.sum / a.w) * Math.sqrt(a.n)).toFixed(2) }));
  scored.sort((a, b) => b.score - a.score);
  tastes.types[type] = {
    rated: rated.length, finished: items.filter((i) => i.type === type && i.watched).length, mean: +mean.toFixed(2),
    likes: scored.filter((s) => s.score > 0).slice(0, 25), dislikes: scored.filter((s) => s.score < 0).slice(-15).reverse(),
  };
}
writeFileSync(join(here, 'tastes.json'), JSON.stringify(tastes, null, 1) + '\n');

// Candidates: library titles not finished yet, plus chart titles not in the library
const affinity = (type, feats) => { const t = tastes.types[type]; const m = new Map([...t.likes, ...t.dislikes].map((s) => [s.f, s.avgDiff])); return feats.reduce((a, f) => a + (m.get(f) || 0), 0); };
const ext = (i) => [i.imdbRating ? i.imdbRating * 10 : null, i.rtScore, i.audienceScore].filter((x) => x != null);
const cands = [];
for (const i of items.filter((i) => !i.watched && i.status !== 1)) {
  const e = ext(i), feats = features(i);
  cands.push({ type: i.type, title: i.title, year: i.year, from: i.status === 2 ? 'in progress' : 'your library', critics: e.length ? Math.round(e.reduce((a, x) => a + x, 0) / e.length) : null, taste: +affinity(i.type, feats).toFixed(2), why: feats.filter((f) => tastes.types[i.type].likes.some((l) => l.f === f)).slice(0, 3) });
}
const watchlist = join(here, 'watchlist.json');
if (existsSync(watchlist)) {
  const have = new Set(items.map((i) => i.type + '|' + norm(i.title)));
  for (const t of JSON.parse(readFileSync(watchlist, 'utf8'))) {
    if (have.has(t.type + '|' + norm(t.title))) continue;
    cands.push({ type: t.type, title: t.title, year: t.year, from: t.from || 'watchlist', critics: null, taste: 0, why: [] });
  }
}
for (const c of cands) c.rank = +(c.taste * 2 + (c.critics || 70) / 10 + (c.from === 'in progress' ? 3 : 0)).toFixed(2);
cands.sort((a, b) => b.rank - a.rank);
writeFileSync(join(here, 'advice/candidates.json'), JSON.stringify({ updated: tastes.updated, note: 'Starting list for suggestions. Claude checks new releases on the web and explains each pick.', top: cands.slice(0, 150) }, null, 1) + '\n');
for (const [t, v] of Object.entries(tastes.types)) console.log(t, 'rated', v.rated, 'mean', v.mean, 'likes', v.likes.slice(0, 4).map((x) => x.f).join('; '));
console.log('candidates', cands.length);
