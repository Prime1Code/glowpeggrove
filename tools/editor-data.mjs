// Copies src/data/relics.json, skills.json, mastery.json and trails.json into editor/index.html, as the editor's starting data,
// together with what the game allows (src/effects/types.ts: effect blocks, rewards per trigger, factor targets,
// powers), and stops if the editor's blocks and the game's differ or the data uses a block the editor lacks.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const page = 'editor/index.html';
let html = readFileSync(page, 'utf8');
const server = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let T, M, H, B;
try {
  T = await server.ssrLoadModule('/src/effects/types.ts');
  M = await server.ssrLoadModule('/src/game/mods.ts');
  H = await server.ssrLoadModule('/src/heroes.ts');
  B = await server.ssrLoadModule('/src/balltrails.ts');
} finally { await server.close(); }
const schema = { keys: T.EFFECT_KEYS, gifts: T.REWARD_GIFTS, instant: T.INSTANT_OF, factors: T.FACTOR_TARGETS, boosts: T.BOOST_POWERS,
  pegs: M.PEG_KINDS, powers: Object.fromEntries(H.HEROES.map((h) => [h.power, h.powerName])), tricks: M.TRICK_IDS, kinds: T.LEVEL_KINDS,
  directions: M.CLONE_DIRECTIONS };

// the editor's German labels must name exactly what the game knows
const labels = (name) => {
  const m = html.match(new RegExp(`^const ${name}=(\\{.*\\});`, 'm'));
  if (!m) throw new Error(`${page}: const ${name} not found`);
  return Object.keys(Function(`return ${m[1]}`)());
};
const same = (name, ids) => {
  const have = labels(name), miss = ids.filter((k) => !have.includes(k)), extra = have.filter((k) => !ids.includes(k));
  if (miss.length || extra.length) throw new Error(`${page}: ${name} labels differ from the game: missing ${miss.join(', ') || '-'}, unknown ${extra.join(', ') || '-'}`);
};
same('COL', ['any', ...schema.pegs]);
same('TRICKS', ['any', ...schema.tricks]);
same('TRICK_EN', ['any', ...schema.tricks]);
same('KINDS', [...schema.kinds]);
same('DIRS', [...schema.directions]);
same('FACT', [...schema.factors]);
same('BOOST', [...schema.boosts]);
same('TRIG', Object.keys(schema.gifts));
same('REWARD_DE', B.TRAIL_REWARDS.map((r) => r.id));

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
const trails = JSON.parse(readFileSync('src/data/trails.json', 'utf8'));
// each trail's still (its place in the page is put there by hand: a data: URI per id)
const noPic = trails.trails.map((t) => t.id).filter((id) => !labels('TPIC').includes(id));
if (noPic.length) throw new Error(`${page}: TPIC has no picture for: ${noPic.join(', ')}`);
put('trails.json', trails);
if (missing.size) throw new Error(`the editor has no block for: ${[...missing].join(', ')}`);
writeFileSync(page, html);
console.log(`${page}: data copied in (relics, skills, mastery, trails), ${known.size} effect blocks`);
