---
name: verify
description: Use after changing the library site, to prove it works before and after the merge.
---

# Verify a change as a user

Run `sh scripts/check.sh` first. Then:

1. `python3 -m http.server 8765`, open http://localhost:8765/ with the browser or Playwright.
2. Path: home slider shows pictures, search a title, open its details, filter by type, open the Top 100, open the guide.
3. Good: no console errors, no broken picture, readable at 390 px.
4. Show a screenshot. After a merge, open https://library.alkor.dev and repeat step 2 quickly.
