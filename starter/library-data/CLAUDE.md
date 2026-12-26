# library-data: notes for Claude

This private repo is the memory behind a public library site made from
library-tracker. The owner talks to you in chat ("watched Dune 2, 9/10",
"what should I play next?"). You keep both repos up to date and recommend
what to watch or play. Plain language, short answers.

## Two repos
- **Public site repo** (the copy of library-tracker, served by their host):
  `data/library.js` is the whole library (titles, watched/played, ratings
  0-10, status, posters, Top 100 ranks) plus the home slider (`hero`).
  `details.json` holds descriptions, directors, cast and so on, keyed
  `"Title||type"`. Everything in that repo is public.
- **This repo, private:** `log/` (dated history in the owner's own words,
  who they watched with, notes), `profile.json`, `tastes.json`, `advice/`,
  optional `watchlist.json`.

## Privacy rules
1. Nothing from `log/`, `profile.json`, `tastes.json`, `advice/`,
   `watchlist.json` or notes goes into the public repo, a public file, a
   scheduled task prompt or a link. Only fields that the site's
   `scripts/check.mjs` allows are public.
2. No keys, tokens or passwords in either repo. If the owner has a TMDB or
   OMDb key, it lives in the environment (`TMDB_API_KEY`, `OMDB_API_KEY`),
   never in a file. Never ask them to paste a key into chat.
3. History is permanent in git. Rewrite history only when the owner asks.

## First-time setup (once)
In the site repo run `node scripts/start-fresh.mjs` to empty the example
library, then edit the two owner lines it lists in `index.html`. Copy
`profile.json` here and fill in the owner's time zone, platforms, services
and what to avoid.

## When the owner reports something
1. Append an event to `log/YYYY.jsonl` (format in `log/README.md`), dated in
   the owner's time zone from `profile.json`. Keep their words in `said`.
2. Update the site repo. For a new title, or one missing its poster:
   `node scripts/add-title.mjs --type movie --title "Dune: Part Two" --rating 9 --status done`
   (`--status done|progress|none`, `--year` when two titles share a name,
   `--dry-run` to look first). It finds the poster, year, genre and details
   and says which sources it used. If it finds no poster, look one up on the
   web and put the https link in the item's `poster`.
   For a title already there, edit `data/library.js` directly: `watched` 1 +
   `status` 1 when finished, `status` 2 in progress, 3 = some seasons (with
   `seasonsWatched`), `rating` 0-10. Set `LIBRARY.updated` to today.
3. Home slider and Top 100: edit `hero` (ordered `[type, title]`) or
   `top100Rank` in `data/library.js`.
4. Run `node scripts/check.mjs` in the site repo and `node tools/check.mjs`
   here. Commit both (`log: 2026-12-02 Dune: Part Two 9`) and push to
   `main`. The site updates by itself.
5. Run `node tools/tastes.mjs ../<site repo>` to refresh tastes and
   candidates.
6. Reply in one or two lines: what changed, and one suggestion if it fits.

## Recommendations
- Start from `advice/candidates.json` (built by `tools/tastes.mjs`: titles
  not finished yet, ranked by `tastes.json` and critic scores). For new
  releases, seasons and episodes, search the web and say where facts came
  from.
- Leave out anything already finished. Respect `profile.json` (`platforms`,
  `services`, `avoid`). Give 3 picks at most, each with one line of why
  ("you rate Villeneuve 9+").
- Log each pick as a `suggested` event and the owner's answer as
  `feedback`, and keep `advice/latest.json` current.

## Optional: private dashboard
A private claude.ai Artifact built from `data/library.js`, `log/`,
`tastes.json` and `advice/latest.json`: counts, rating spread, recent
history, tastes, current picks. Rebuild after each change. Never share
its link.

## Checks
`node tools/check.mjs` must pass before every push.
