// For your own copy of library-tracker: empty the example library so you start from zero.
//   node scripts/start-fresh.mjs
// Then edit the lines it lists in index.html (they say whose library this is) and run node scripts/check.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const today = new Date().toISOString().slice(0, 10);
const head = readFileSync(join(root, 'data/library.js'), 'utf8').split('window.LIBRARY=')[0];
writeFileSync(join(root, 'data/library.js'), head + `window.LIBRARY={\nupdated:${JSON.stringify(today)},\nhero:[],\nitems:[\n]};\n`);
writeFileSync(join(root, 'details.json'), '{}\n');
console.log('Emptied data/library.js and details.json.');
console.log('Now make these lines in index.html about you (your words, your links):');
readFileSync(join(root, 'index.html'), 'utf8').split('\n').forEach((l, n) => { if (l.includes('data-owner-text')) console.log(`  index.html:${n + 1}  ${l.trim().slice(0, 110)}`); });
console.log('Then add titles with: node scripts/add-title.mjs --type movie --title "..." --rating 8 --status done');
