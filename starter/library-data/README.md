# library-data (private)

Starter files for the private half of a library-tracker setup. Make a
**private** GitHub repo called `library-data`, copy everything in this folder
into it, and attach it, together with your public site repo, to a Claude
project. `CLAUDE.md` tells Claude what to do with it.

| File | What it holds |
|---|---|
| `CLAUDE.md` | Instructions for Claude: logging, updating the site, recommending. |
| `profile.json` | Your time zone, platforms, streaming services and what to avoid. |
| `log/YYYY.jsonl` | Your history, one event per line, in your own words. |
| `advice/latest.json` | Claude's current picks. `candidates.json` appears after the first run of `tools/tastes.mjs`. |
| `tools/check.mjs` | Checks the files above and refuses keys or tokens. |
| `tools/tastes.mjs` | Builds `tastes.json` and the ranked candidates list from your ratings. |

Keep this repo private: it is your personal history.
