// The level files in src/data/levels (one level per file, read and written by LevelFile in src/levelfile.ts).
//
//   npm run levels            check every file: it must read without an error, its name must match its id and name,
//                             and it must be in LevelFile's layout (what LevelFile.write gives for it)
//   npm run levels -- format  rewrite every file in that layout (after an edit by hand); the levels stay the same
//
// A level is changed by editing its file; the game reads the files when it is built (src/levels.ts).

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
const DIR = join(ROOT, 'src/data/levels');
const format = process.argv[2] === 'format';

const server = await createServer({
  root: ROOT, configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] },
});
let bad = 0;
try {
  const { LevelFile } = await server.ssrLoadModule('/src/levelfile.ts');
  const names = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
  const files = {};
  for (const f of names) {
    const text = readFileSync(join(DIR, f), 'utf8');
    files[f] = text;
    let level;
    try { level = LevelFile.read(text, f); } catch (e) { console.log(`  bad  ${e.message}`); bad++; continue; }
    const want = LevelFile.write(level);
    if (LevelFile.fileName(level) !== f) { console.log(`  bad  ${f}: its name should be ${LevelFile.fileName(level)} (from its id and name)`); bad++; }
    if (want !== text) {
      if (format) { writeFileSync(join(DIR, f), want); console.log(`  fmt  ${f}`); }
      else { console.log(`  bad  ${f}: not in the layout of LevelFile.write (npm run levels -- format)`); bad++; }
    }
  }
  if (!bad) {
    // the game's own check: unique ids, and each range (Hero Trail 0, Wildwood bosses 100, Co-op 200) without a gap
    try {
      const all = LevelFile.readAll(files);
      const n = [0, 100, 200].map((from) => LevelFile.range(all, from).length);
      console.log(`${names.length} level files ok: Hero Trail ${n[0]}, Wildwood bosses ${n[1]}, Co-op maps ${n[2]}, ${all.reduce((a, l) => a + l.pegs.length, 0)} pegs.`);
    } catch (e) { console.log(`  bad  ${e.message}`); bad++; }
  }
} finally {
  await server.close();
}
process.exit(bad ? 1 : 0);
