# Notes for AI coding agents (Claude Code and similar)

Human contributors: see [CONTRIBUTING.md](CONTRIBUTING.md). The same rules apply.

## Git: merge automatically (the owner's rule for all repos)
When a change is finished and its checks pass, push it and merge it into
`main` without asking, then tell the owner what was merged. Ask first only when
the change would affect something live right away: deploying, changing
passwords, tokens or secrets, deleting data, or changing scheduled tasks.

## Public site, private history (read before any change)
Everything in this repo is public, and the host deploys the whole repo to
library.alkor.dev on every push to `main`.
- **Only public things live here:** the site, `data/library.js` (titles,
  watched/played, ratings 0-10, status, scores, posters, Top 100 ranks and
  the home slider `hero`), `details.json` (descriptions and credits, key
  `"Title||type"`), the tools, the guide and `starter/`.
- **Never put personal data here:** history, who the owner watched with,
  notes, profile, tastes or suggestions. The owner keeps those in a separate
  private repo (`library-data`), which has its own instructions.
- To add or update a title use `node scripts/add-title.mjs` (see the comment
  at its top). Edit `data/library.js` directly for ratings, status, `hero`
  and `top100Rank`, and set `LIBRARY.updated` to today.
- Run `node scripts/check.mjs` and `node --test tests/*.test.mjs` before every
  push (CI runs them too).
- Names start with their series and must be clear to anyone: see "Names on the
  site" in CONTRIBUTING.md. Set `name` for that, never change `title`.
- After any `hero` change run `node scripts/add-title.mjs --hero-pictures` and look at the
  pictures: every hero title needs a wide one (see CONTRIBUTING.md).

## Code rules
- No inline `<script>`, no inline event handlers and no scripts from other
  sites: the pages carry a Content-Security-Policy with `script-src 'self'`.
  Wire clicks with `data-click="fn(args)"` (see "Event wiring" in
  `js/app.js`). `check.mjs` enforces this.
- Escape outside text with `esc()` or use `textContent`.
- No keys, tokens, email addresses, server paths, hosting-panel links or
  private URLs in any file, commit message or PR text. Optional TMDB / OMDb
  keys for `add-title.mjs` come from the environment only.
- The server is nginx: `.htaccess` may be ignored. Headers and blocks belong
  in the hosting panel.

## Checks and safety
- Run `sh scripts/check.sh` before every push (CI runs the same file). Fix the cause of a failure; never skip a check or retry it into green, because a green that means nothing hides real breakage.
- Once per clone: `git config core.hooksPath .githooks`, so a failing check stops the push. It switches off `.git/hooks`, so copy any hooks found there into `.githooks` first.
- To try the change as a user would, follow `.claude/skills/verify/SKILL.md`.
- Principles: `docs/PRODUCT.md`, `docs/DESIGN.md`, `SECURITY.md`. Read them before a change they cover.
