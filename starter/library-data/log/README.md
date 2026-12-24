# log/

One file per year, `YYYY.jsonl`, one event per line, newest at the bottom.
Claude appends; nothing is edited in place. `2026.jsonl` holds one example
line: delete it once you log your first real event.

```json
{"date":"2026-12-02","type":"show","title":"Silo","event":"episode","season":2,"episode":4,"said":"watched silo s2e4"}
{"date":"2026-12-02","type":"movie","title":"Dune: Part Two","event":"finished","rating":9,"with":"","note":"","said":"watched dune 2, 9/10"}
```

- `event`: `started`, `episode`, `finished`, `rated`, `dropped`, `rewatch`, `suggested`, `feedback`.
- `rating`: 0-10 whole number, only when the owner gives one.
- `said`: the owner's own words. `with`, `note`: optional, private.
- `feedback` answers a suggestion: `{"event":"feedback","title":"...","answer":"yes|no|later","note":"..."}`.
