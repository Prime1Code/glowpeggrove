// Copies src/data/relics.json, skills.json and mastery.json into editor/index.html, as the editor's starting data,
// together with what the game allows (src/effects/types.ts: effect blocks, rewards per trigger, factor targets,
// powers), and stops if the editor's blocks and the game's differ or the data uses a block the editor lacks.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const page = 'editor/index.html';
let html = readFileSync(page, 'utf8');
const server = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let T;
try { T = await server.ssrLoadModule('/src/effects/types.ts'); } finally { await server.close(); }
const schema = { keys: T.EFFECT_KEYS, gifts: T.REWARD_GIFTS, instant: T.INSTANT_OF, factors: T.FACTOR_TARGETS, boosts: T.BOOST_POWERS };

const fx = html.slice(html.indexOf('const FX={'), html.indexOf('const GROUPS='));
const known = new Set([...fx.matchAll(/^\s{2}(\w+):\{/gm)].map((m) => m[1]));
const game = new Set(T.EFFECT_KEYS);
const onlyEditor = [...known].filter((k) => !game.has(k)), onlyGame = [...game].filter((k) => !known.has(k));
if (onlyEditor.length || onlyGame.length) throw new Error(`effect blocks differ: editor only ${onlyEditor.join(', ') || '-'}, game only ${onlyGame.join(', ') || '-'}`);

const put = (name, data) => {
  const re = new RegExp(`/\\*${name.replace('.', '\\.')}\\*/[\\s\\S]*?/\\*end\\*/`);
  if (!re.test(html)) throw new Error(`${page}: marker /*${name}*/ not found`);
  html = html.replace(re, () => `/*${name}*/${JSON.stringify(data)}/*end*/`);
};
put('schema', schema);
const missing = new Set();
for (const name of ['relics', 'skills', 'mastery']) {
  const data = JSON.parse(readFileSync(`src/data/${name}.json`, 'utf8'));
  for (const x of data[name]) for (const e of x.effects) if (!known.has(e.key)) missing.add(e.key);
  put(`${name}.json`, data);
}
if (missing.size) throw new Error(`the editor has no block for: ${[...missing].join(', ')}`);
writeFileSync(page, html);
console.log(`${page}: data copied in (relics, skills, mastery), ${known.size} effect blocks`);
