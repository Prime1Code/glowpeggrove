// Copies src/data/relics.json and src/data/skills.json into editor/index.html, as the editor's starting data,
// and stops if the data uses an effect the editor has no block for.
import { readFileSync, writeFileSync } from 'node:fs';

const page = 'editor/index.html';
let html = readFileSync(page, 'utf8');
const fx = html.slice(html.indexOf('const FX={'), html.indexOf('const GROUPS='));
const known = new Set([...fx.matchAll(/^\s{2}(\w+):\{/gm)].map((m) => m[1]));
const missing = new Set();
for (const name of ['relics', 'skills']) {
  const data = JSON.parse(readFileSync(`src/data/${name}.json`, 'utf8'));
  const lists = name === 'relics' ? data.relics : [...data.skills, ...data.mastery];
  for (const x of lists) for (const e of x.effects) if (!known.has(e.key)) missing.add(e.key);
  const re = new RegExp(`/\\*${name}\\.json\\*/[\\s\\S]*?/\\*end\\*/`);
  if (!re.test(html)) throw new Error(`${page}: marker /*${name}.json*/ not found`);
  html = html.replace(re, () => `/*${name}.json*/${JSON.stringify(data)}/*end*/`);
}
if (missing.size) throw new Error(`the editor has no block for: ${[...missing].join(', ')}`);
writeFileSync(page, html);
console.log(`${page}: data copied in, ${known.size} effect blocks`);
