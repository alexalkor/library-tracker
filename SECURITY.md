# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: open the
repository's **Security** tab and choose **Report a vulnerability**. Don't
open a public issue for anything that could be exploited.

Helpful details: what is affected (page, file or script), steps to
reproduce, and what an attacker could do. You can expect a first reply
within a week.

## Scope

- The site, the guide and their Content-Security-Policy.
- The event dispatcher in `js/app.js` and how outside data (poster lookups,
  search text) reaches the page.
- `scripts/add-title.mjs` and how it handles responses and keys.
- Anything in this repo that should not be public (keys, personal data).

Out of scope: denial-of-service tests against the live site, and findings
that need a compromised browser or server.

## What this project does to stay safe

See "Security and privacy design" in [README.md](README.md).
