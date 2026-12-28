// Takes relic editor exports into the game: `npm run import -- relics.json skills.json mastery.json trails.json`
// (one or more, in any order; each file says by its format which one it is). Every file is checked first (format, version,
// known effect blocks, allowed rewards, ids, skill links, one ball trail per reward); if any has a problem, nothing is written. Then each goes to
// src/data/<relics|skills|mastery|trails>.json (git keeps the versions) and the editor gets the new data (`npm run editor`).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: npm run import -- <export.json> [more exports]'); process.exit(2); }
const server = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let ok = false;
try {
  const { dataProblems, FORMATS } = await server.ssrLoadModule('/src/effects/validate.ts');
  const kindOf = Object.fromEntries(Object.entries(FORMATS).map(([k, f]) => [f, k]));
  const take = new Map();
  let problems = 0;
  for (const f of files) {
    let d;
    try { d = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { console.error(`${f}: not readable JSON (${e.message})`); problems++; continue; }
    const kind = kindOf[d?.format];
    if (!kind) { console.error(`${f}: unknown format "${d?.format}" (expected ${Object.values(FORMATS).join(', ')})`); problems++; continue; }
    if (take.has(kind)) { console.error(`${f}: a second ${kind} file`); problems++; continue; }
    const list = dataProblems(kind, d);
    for (const p of list) console.error(`${f}: ${p}`);
    problems += list.length;
    // the editor's list of changes is for reading only
    const { changes, ...data } = d;
    if (changes?.length) console.log(`${f}: ${kind}, changes:\n  ${changes.join('\n  ')}`);
    take.set(kind, data);
  }
  if (problems) { console.error(`\n${problems} problem(s): nothing was written.`); process.exitCode = 1; }
  else {
    for (const [kind, data] of take) {
      writeFileSync(`src/data/${kind}.json`, JSON.stringify(data, null, 1) + '\n');
      console.log(`src/data/${kind}.json: ${data[kind].length} ${kind}`);
    }
    ok = true;
  }
} finally { await server.close(); }
if (ok) execFileSync(process.execPath, ['tools/editor-data.mjs'], { stdio: 'inherit' });
