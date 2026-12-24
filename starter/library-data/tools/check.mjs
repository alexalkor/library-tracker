// Run before every push: node tools/check.mjs
// Checks the log, profile and advice files, and that no key or token slipped in.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const TYPES = new Set(['movie', 'show', 'game']);
const EVENTS = new Set(['started', 'episode', 'finished', 'rated', 'dropped', 'rewatch', 'suggested', 'feedback']);
for (const f of readdirSync(join(root, 'log')).filter((f) => f.endsWith('.jsonl'))) {
  if (!/^\d{4}\.jsonl$/.test(f)) errors.push(`log/${f}: name must be YYYY.jsonl`);
  readFileSync(join(root, 'log', f), 'utf8').split('\n').forEach((line, n) => {
    if (!line.trim()) return;
    let e; try { e = JSON.parse(line); } catch { errors.push(`log/${f}:${n + 1}: not valid JSON`); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) errors.push(`log/${f}:${n + 1}: date must be YYYY-MM-DD`);
    if (!TYPES.has(e.type)) errors.push(`log/${f}:${n + 1}: type must be movie, show or game`);
    if (!e.title) errors.push(`log/${f}:${n + 1}: missing title`);
    if (!EVENTS.has(e.event)) errors.push(`log/${f}:${n + 1}: unknown event "${e.event}"`);
    if (e.rating != null && (!Number.isInteger(e.rating) || e.rating < 0 || e.rating > 10)) errors.push(`log/${f}:${n + 1}: rating must be 0-10`);
  });
}
for (const f of ['profile.json', 'advice/latest.json']) { try { JSON.parse(readFileSync(join(root, f), 'utf8')); } catch { errors.push(`${f}: not valid JSON`); } }
const SECRET = [/\bghp_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/, /\bsk-[A-Za-z0-9]{20,}/, /\bAIza[0-9A-Za-z_\-]{30,}/, /(api[_-]?key|secret|password|token)"?\s*[:=]\s*"[A-Za-z0-9_\-]{16,}/i];
(function walk(d) { for (const n of readdirSync(d)) { if (n === '.git') continue; const p = join(d, n); if (statSync(p).isDirectory()) { walk(p); continue; } if (!/\.(json|jsonl|md|mjs|js|csv|txt)$/.test(n)) continue; const t = readFileSync(p, 'utf8'); for (const r of SECRET) if (r.test(t)) errors.push(`${relative(root, p)}: looks like a key or secret`); } })(root);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('OK: log, profile and advice are valid; no secrets.');
