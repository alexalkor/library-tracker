// node --test tests/*.test.mjs   (Node 18+). Runs offline: every web call is answered from the fixtures below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, lookup, readLibrary, writeLibrary, writeDetails, applyTitle, widestStill } from '../scripts/add-title.mjs';

const fixtures = {
  'api.tvmaze.com/singlesearch/shows': { premiered: '2022-02-18', genres: ['Drama', 'Mystery', 'Science-Fiction'], image: { original: 'https://static.tvmaze.com/uploads/images/original_untouched/1/1.jpg' },
    summary: '<p>Mark leads a team whose <b>memories</b> are split.</p>', network: null, webChannel: { name: 'Apple TV+' }, status: 'Running', averageRuntime: 50,
    _embedded: { cast: [{ person: { name: 'Adam Scott' } }, { person: { name: 'Britt Lower' } }] } },
  'store.steampowered.com/api/storesearch': { items: [{ id: 1145360, name: 'Hades' }] },
  'store.steampowered.com/api/appdetails': { 1145360: { data: { release_date: { date: '17 Sep, 2020' }, genres: [{ description: 'Action' }, { description: 'Indie' }],
    short_description: 'Defy the god of the dead <script>alert(1)</script> as you hack and slash.', developers: ['Supergiant Games'], publishers: ['Supergiant Games'],
    platforms: { windows: true, mac: true, linux: false }, metacritic: { score: 93 } } } },
  'en.wikipedia.org/api/rest_v1/page/summary': { type: 'standard', extract: 'Arrival is a 2016 American science fiction film.', description: '2016 film by Denis Villeneuve',
    originalimage: { source: 'https://upload.wikimedia.org/wikipedia/en/d/df/Arrival%2C_Movie_Poster.jpg' } },
  'api.themoviedb.org/3/search/movie': { results: [{ id: 329865 }] },
  'api.themoviedb.org/3/movie/329865': { release_date: '2016-11-11', genres: [{ name: 'Drama' }, { name: 'Science Fiction' }], poster_path: '/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg',
    backdrop_path: '/yIZ1xendyqKvY3FGeeUYUd5X9Mm.jpg', overview: 'Taking place after alien crafts land around the world…', tagline: 'Why are they here?', runtime: 116,
    credits: { crew: [{ job: 'Director', name: 'Denis Villeneuve' }], cast: [{ name: 'Amy Adams' }, { name: 'Jeremy Renner' }] },
    release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] }] } },
  'www.omdbapi.com/': { Response: 'True', imdbRating: '7.9', Ratings: [{ Source: 'Rotten Tomatoes', Value: '94%' }] },
};
const calls = [];
const fakeFetch = async (url) => {
  calls.push(url);
  const u = new URL(url); const k = Object.keys(fixtures).find((p) => (u.host + u.pathname).startsWith(p));
  return k ? { ok: true, json: async () => fixtures[k] } : { ok: false, json: async () => null };
};

function tempSite() {
  const dir = mkdtempSync(join(tmpdir(), 'lib-'));
  mkdirSync(join(dir, 'data'));
  writeFileSync(join(dir, 'data/library.js'), '// header\nwindow.LIBRARY={\nupdated:"2026-01-01",\nhero:[],\nitems:[\n{"id":7,"title":"Severance","type":"show","year":2022,"genre":"","rating":10,"watched":0,"status":2}\n]};\n');
  writeFileSync(join(dir, 'details.json'), '{}');
  return dir;
}

test('rejects bad options', () => {
  assert.throws(() => parseArgs(['--type', 'book', '--title', 'X']));
  assert.throws(() => parseArgs(['--type', 'movie']));
  assert.throws(() => parseArgs(['--type', 'movie', '--title', 'X', '--rating', '11']));
  assert.deepEqual(parseArgs(['--type', 'game', '--title', ' Hades ', '--rating', '9', '--status', 'done']).title, 'Hades');
});

test('game from Steam: poster, details, Metascore; outside HTML is stripped', async () => {
  const f = await lookup(parseArgs(['--type', 'game', '--title', 'Hades']), {}, fakeFetch);
  assert.equal(f.item.poster, 'https://cdn.cloudflare.steamstatic.com/steam/apps/1145360/library_600x900_2x.jpg');
  assert.equal(f.item.year, 2020);
  assert.equal(f.item.rtScore, 93);
  assert.equal(f.details.dev, 'Supergiant Games');
  assert.equal(f.details.plat, 'PC, Mac');
  assert.ok(!/[<>]/.test(f.details.ov));
  assert.deepEqual(f.sources, ['Steam']); // Wikipedia had nothing new to add
});

test('movie without keys uses Wikipedia; with keys uses TMDB and OMDb, never sends keys anywhere else', async () => {
  const o = parseArgs(['--type', 'movie', '--title', 'Arrival']);
  const free = await lookup(o, {}, fakeFetch);
  assert.equal(free.item.poster, 'https://upload.wikimedia.org/wikipedia/en/d/df/Arrival%2C_Movie_Poster.jpg');
  assert.equal(free.item.year, 2016);
  calls.length = 0;
  const keyed = await lookup(o, { TMDB_API_KEY: 'k1', OMDB_API_KEY: 'k2' }, fakeFetch);
  assert.equal(keyed.item.poster, 'https://image.tmdb.org/t/p/w500/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg');
  assert.equal(keyed.details.dir, 'Denis Villeneuve');
  assert.equal(keyed.details.b, 'yIZ1xendyqKvY3FGeeUYUd5X9Mm.jpg');
  assert.equal(keyed.details.age, 'PG-13');
  assert.equal(keyed.item.imdbRating, 7.9);
  assert.equal(keyed.item.rtScore, 94);
  for (const c of calls) { const h = new URL(c).host; if (/k1/.test(c)) assert.equal(h, 'api.themoviedb.org'); if (/k2/.test(c)) assert.equal(h, 'www.omdbapi.com'); }
});

test('existing title keeps its rating and gets the missing poster; new title gets the next id', async () => {
  const dir = tempSite();
  const lib = readLibrary(dir); const details = {};
  const f = await lookup(parseArgs(['--type', 'show', '--title', 'Severance']), {}, fakeFetch);
  const r = applyTitle(lib, details, parseArgs(['--type', 'show', '--title', 'severance', '--status', 'done']), f, 1000, '2026-12-21');
  assert.equal(r.isNew, false);
  assert.equal(r.item.rating, 10);
  assert.equal(r.item.status, 1);
  assert.equal(r.item.poster, 'https://static.tvmaze.com/uploads/images/original_untouched/1/1.jpg');
  assert.equal(details['Severance||show'].net, 'Apple TV+');
  const g = applyTitle(lib, details, parseArgs(['--type', 'game', '--title', 'Hades', '--rating', '9']), await lookup(parseArgs(['--type', 'game', '--title', 'Hades']), {}, fakeFetch), 2000, '2026-12-21');
  assert.equal(g.isNew, true);
  assert.equal(g.item.id, 8);
  writeLibrary(dir, lib); writeDetails(dir, details);
  const again = readLibrary(dir);
  assert.equal(again.L.items.length, 2);
  assert.equal(again.L.updated, '2026-12-21');
  assert.ok(readFileSync(join(dir, 'data/library.js'), 'utf8').startsWith('// header\n'));
  assert.ok(JSON.parse(readFileSync(join(dir, 'details.json'), 'utf8'))['Hades||game']);
});

test('a failing source is skipped, not fatal', async () => {
  const f = await lookup(parseArgs(['--type', 'show', '--title', 'Nothing']), {}, async () => { throw new Error('offline'); });
  assert.deepEqual(f.sources, []);
});

test('widestStill takes the largest landscape still and skips small, tall and promo ones', () => {
  const v = (id, width, height, l = 'Official Trailer') => ({ l, i: { imageUrl: `https://m.media-amazon.com/images/M/${id}._V1_.jpg`, width, height } });
  assert.equal(widestStill([v('small', 800, 450), v('tall', 2000, 3000), v('ok', 1920, 1080), v('best', 3600, 2026), v('quiz', 4000, 2250, 'The Ultimate Quiz')]), 'https://m.media-amazon.com/images/M/best._V1_QL80_UX1920_.jpg');
  assert.equal(widestStill([]), null);
});
