# library.alkor.dev: a chat-driven movie, show and game library

[![check](https://github.com/alexalkor/library-tracker/actions/workflows/check.yml/badge.svg)](https://github.com/alexalkor/library-tracker/actions/workflows/check.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)

**Live:** https://library.alkor.dev · **Run your own:** https://library.alkor.dev/guide/

My real library of movies, TV shows and games: what I watched and played,
how I rate each one (0 to 10) next to the IMDb, Rotten Tomatoes and
Metacritic scores, my Top 100, and a profile page with the numbers. I never
edit it by hand. I tell Claude in chat ("watched Arrival, 9/10") and Claude
adds the title with its poster and details, updates this repo and pushes;
the host deploys every push to `main`.

Use this repo as a template to run the same setup for yourself: see
[the guide](https://library.alkor.dev/guide/).

## Features

- Home with a hero slider, shelves per type, Continue and Recently completed.
- Movies, Shows and Games pages with genre, status, sort and search.
- Top 100 per type: only titles I finished or started, by my rating, then the public scores.
- Every page and title has its own link (`/#top100`, `/#movies/12-the-matrix`).
- Profile: totals, my rating spread, how I rate against the critics,
  favorite genres, directors, show creators and game studios.
- Item pages with description, credits, runtime and all four ratings.
- Export the library as JSON or CSV.
- Static site: no build step, no framework, no server code, no tracking,
  no cookies, no keys.

## Project structure

| Path | What it is |
|---|---|
| `index.html`, `css/app.css`, `js/app.js`, `js/profile.js` | The site. `js/theme.js` sets light or dark before the page paints. |
| `data/library.js` | The whole library: one line per title, plus the home slider (`hero`), the owner's own ranking (`top`) and Recently finished (`recent`). |
| `details.json` | Descriptions, credits and backdrops, keyed `"Title\|\|type"`. |
| `scripts/add-title.mjs` | Adds a title with its poster and details, looked up on TVMaze, Wikipedia and Steam (optional TMDB / OMDb keys from the environment). |
| `scripts/check.mjs` | Data, privacy and security check, run before every push and in CI. |
| `scripts/start-fresh.mjs` | Empties the library for your own copy. |
| `starter/library-data/` | Starter files for your private history repo, with instructions for Claude. |
| `guide/` | The "run your own" page. |
| `fonts/` | Self-hosted fonts (SIL OFL), so no request goes to a font CDN. |
| `tests/` | Offline tests for the add-title tool. |

## Run it locally

Any static web server works, for example:

```
git clone https://github.com/alexalkor/library-tracker.git
cd library-tracker
python3 -m http.server 8080        # then open http://localhost:8080
```

Checks and tests (Node 18+, nothing to install):

```
node scripts/check.mjs
node --test tests/*.test.mjs
```

Add a title by hand:

```
node scripts/add-title.mjs --type movie --title "Arrival" --rating 9 --status done
```

## How it fits together

```
you ──chat──> Claude project ──> library-data (private: history, notes, tastes)
                    │
                    └──> this repo: data/library.js + details.json ──push──> host ──> library.alkor.dev
```

The site only reads `data/library.js` and `details.json`. Visitors can
browse and export; nothing they do changes the data.

## Security and privacy design

- **Public data, private life.** This repo holds only what the site shows.
  Who I watched with, my notes and my own words live in a separate private
  repo. `scripts/check.mjs` allows only a fixed list of fields and fails on
  private file names, key- or token-shaped strings and email addresses.
- **Content-Security-Policy:** scripts only from this site, no inline
  scripts and no inline event handlers (clicks go through a small
  dispatcher that only calls named page functions with plain arguments,
  never `eval`), fonts self-hosted, network calls only to this site and
  the four keyless poster lookups, no plugins, no `<base>` or form targets.
- **Outside data is cleaned:** poster links must be plain `https` links,
  genres plain text, and typed search text is escaped before it is shown.
- **No keys in the browser.** The add-title tool reads optional TMDB and
  OMDb keys from the environment of the machine that runs it; the site
  itself never needs one. Old versions of the page kept keys in the
  browser; the current page deletes them.

Found a problem? See [SECURITY.md](SECURITY.md).

## Credits and data sources

Ratings out of 10 are mine. IMDb ratings belong to IMDb; Tomatometer and
Popcornmeter scores belong to Rotten Tomatoes; Metascores belong to
Metacritic. Posters, backdrops and descriptions come from TMDB, IMDb, Steam,
Metacritic, Wikipedia, TVMaze and Apple and belong to their owners; they are
linked, not copied into this repo, and shown for reference. This site uses
data from TMDB but is not endorsed or certified by TMDB.

## License

Code: [MIT](LICENSE). My title list and ratings in `data/library.js`:
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), credit
"library.alkor.dev". Third-party scores, images and descriptions are not
covered; see [LICENSE](LICENSE). Fonts: SIL Open Font License 1.1.
