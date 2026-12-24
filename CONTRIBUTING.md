# Contributing

Thanks for helping. Bug reports and fixes to the site or the tools are the
most useful contributions. The library itself is my personal list, so
please don't send rating changes; corrections to a wrong year, genre,
poster or description are welcome.

## Code changes

- Plain HTML, CSS and JavaScript; no build step, no packages.
- No inline `<script>` and no inline event handlers (`onclick=` and so on):
  the Content-Security-Policy blocks them. Use `data-click="fn(args)"` and
  a page function instead; see "Event wiring" in `js/app.js`.
- Text that comes from outside (lookups, search box) must be escaped with
  `esc()` or set with `textContent`.
- Never commit keys, tokens, email addresses, server paths or personal data.
  The check script and CI look for these.
- Run `node scripts/check.mjs` and `node --test tests/*.test.mjs` (Node 18+),
  and click through the site in a browser: home, the three categories, Top
  100, Profile, an item page, search and the guide, with no console errors.

## Data corrections

Edit the title's line in `data/library.js` or its entry in `details.json`
(key `"Title||type"`). Poster and backdrop links must be `https` links on a
host listed in `IMAGE_HOSTS` in `scripts/check.mjs`. Say in the pull request
where the correction came from.

## Names on the site

A name must make sense to someone who doesn't know the series, and start with
the series, because cards cut off the end (hovering shows it in full). When
the official `title` doesn't do that, add a `name` to the item; the site shows
`name`, search finds both, and `title` stays the key.
- Series first: `James Bond: Skyfall`, `Star Wars: Rogue One`.
- Add the number when the order isn't clear: `The Matrix 4: Resurrections`.
  Leave it out for spin-offs or when the count is disputed.
- No two titles of one type may show the same name; `check.mjs` refuses that.
  Tell them apart: `Batman (1989)`, `Resident Evil 4 (2023 remake)`.

## Wide pictures in the hero
Every title in `hero` needs a wide picture: `backdrop` in `data/library.js`, or `b` in
`details.json`. After any hero change run `node scripts/add-title.mjs --hero-pictures`. It
finds the missing ones (largest trailer still, no key needed). `check.mjs` refuses a hero
title without one. Look at the result: if the picture is dark, blurry or has text on it, put a
better https link in `backdrop`.

## License

By contributing you agree that code is licensed under MIT and library data
under CC BY 4.0, as described in [LICENSE](LICENSE).
