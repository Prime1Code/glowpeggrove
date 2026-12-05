// Wildwood Run: a roguelike trek through the grove. A map of nodes (stages, elite stages, shops, springs,
// shrines), a boss at the end. Balls are your life and carry from stage to stage; each stage has a score target.
// Relics bend the rules in your favour, curses against you; motes buy things in shops. Seeds of Light, earned on
// every run, grow a small skill tree that only this mode uses.

import { LEVELS } from './levels';
import { BOSS_LEVELS } from './bosses';
import { HEROES, heroById, type PowerId } from './heroes';
import { CHARGED_POWERS } from './game/Game';
import { mods as fullMods, type Mods } from './game/mods';
import type { SaveSlot } from './storage';
import { profileKey } from './daily';

// ---------------- relics and curses ----------------
export interface Relic {
  id: string;
  name: string;
  desc: string;
  /** 1 common, 2 uncommon, 3 rare */
  rarity: 1 | 2 | 3;
  glyph: string;
  mod?: (m: Mods) => void;
  /** only offered when it helps this hero */
  fits?: (power: PowerId) => boolean;
}
const charged = (p: PowerId) => CHARGED_POWERS.includes(p);

export const RELICS: Relic[] = [
  { id: 'emberheart', name: 'Ember Heart', desc: 'Every 5th ball is an Emberball.', rarity: 3, glyph: '🔥', mod: (m) => { m.emberEvery = 5; } },
  { id: 'thornvine', name: 'Thornvine Seed', desc: 'Vine Chain grows one more vine per hit, a little further.', rarity: 2, glyph: '🌿', mod: (m) => { m.vineExtra += 1; }, fits: (p) => p === 'vinechain' },
  { id: 'glasshammer', name: 'Glass Hammer', desc: 'Crystal shields shatter and light their peg at once.', rarity: 2, glyph: '🔨', mod: (m) => { m.brittle = true; } },
  { id: 'deepbasket', name: 'Deep Basket', desc: 'A bucket catch adds a power charge (instant powers: 2,500 points).', rarity: 2, glyph: '🧺', mod: (m) => { m.bucketCharge += 1; } },
  { id: 'amethyst', name: 'Amethyst Lens', desc: 'The bonus peg scores double.', rarity: 1, glyph: '💜', mod: (m) => { m.purpleMult *= 2; } },
  { id: 'sunstone', name: 'Sunstone', desc: 'Orange pegs score 50% more.', rarity: 2, glyph: '☀', mod: (m) => { m.orangeMult *= 1.5; } },
  { id: 'sparkpouch', name: 'Spark Pouch', desc: 'Start every stage with a power charge.', rarity: 2, glyph: '✨', mod: (m) => { m.startCharges += 1; }, fits: charged },
  { id: 'acorns', name: 'Acorn Cache', desc: '+1 ball after every cleared stage.', rarity: 1, glyph: '🌰' },
  { id: 'midas', name: 'Midas Moth', desc: 'Three gold pegs on every stage (points and motes).', rarity: 1, glyph: '🦋', mod: (m) => { m.gold += 3; } },
  { id: 'powder', name: 'Powder Burr', desc: 'Two bomb pegs on every stage.', rarity: 2, glyph: '💣', mod: (m) => { m.bomb += 2; } },
  { id: 'foxgate', name: 'Fox Gate', desc: 'A pair of portal pegs on every stage.', rarity: 1, glyph: '🌀', mod: (m) => { m.portal += 1; } },
  { id: 'lazyriver', name: 'Lazy River', desc: 'The bucket moves 35% slower.', rarity: 1, glyph: '🛶', mod: (m) => { m.bucketSpeed *= 0.65; } },
  { id: 'clover', name: 'Four-Leaf Clover', desc: 'A shot that touches nothing always wins its coin toss.', rarity: 2, glyph: '🍀', mod: (m) => { m.luckyCoin = true; } },
  { id: 'slayer', name: 'Giant Slayer', desc: 'Every ball contact hurts a boss once more.', rarity: 3, glyph: '⚔', mod: (m) => { m.bossDmg += 1; } },
  { id: 'feather', name: 'Featherfall', desc: 'Gravity 15% lower: longer, floatier shots.', rarity: 1, glyph: '🪶', mod: (m) => { m.gravity *= 0.85; } },
  { id: 'moonwell', name: 'Moonwell', desc: 'Score targets 12% lower.', rarity: 2, glyph: '🌙' },
  { id: 'merchant', name: "Merchant's Coin", desc: '20% off in shops.', rarity: 1, glyph: '🪙' },
  { id: 'frostbite', name: 'Frostbite Charm', desc: 'Three ice pegs on every stage (two hits, 300 points).', rarity: 1, glyph: '❄', mod: (m) => { m.ice += 3; } },
];

export interface Curse { id: string; name: string; desc: string; glyph: string; mod?: (m: Mods) => void }
export const CURSES: Curse[] = [
  { id: 'heavyair', name: 'Heavy Air', desc: 'Gravity 20% higher.', glyph: '⬇', mod: (m) => { m.gravity *= 1.2; } },
  { id: 'iron', name: 'Iron Crystals', desc: 'Six more pegs wear crystal shields.', glyph: '🛡', mod: (m) => { m.shieldExtra += 6; } },
  { id: 'leaky', name: 'Leaky Basket', desc: 'A bucket catch gives no free ball.', glyph: '🕳', mod: (m) => { m.leakyBucket = true; } },
  { id: 'greedy', name: 'Greedy Roots', desc: 'Score targets 20% higher.', glyph: '🌱' },
  { id: 'racing', name: 'Racing Bucket', desc: 'The bucket moves 40% faster.', glyph: '💨', mod: (m) => { m.bucketSpeed *= 1.4; } },
  { id: 'faded', name: 'Faded Bloom', desc: 'The bonus peg scores half.', glyph: '🥀', mod: (m) => { m.purpleMult *= 0.5; } },
  { id: 'thin', name: 'Thin Pockets', desc: 'Two balls fewer after every boss and elite.', glyph: '👝' },
];
export const relicById = (id: string) => RELICS.find((r) => r.id === id)!;
export const curseById = (id: string) => CURSES.find((c) => c.id === id)!;

// ---------------- meta tree ----------------
export interface Skill { id: string; name: string; desc: string; cost: number; needs?: string; col: number; row: number }
export const SKILLS: Skill[] = [
  { id: 'pockets1', name: 'Deep Pockets I', desc: '+2 starting balls.', cost: 3, col: 0, row: 0 },
  { id: 'pockets2', name: 'Deep Pockets II', desc: '+2 more starting balls.', cost: 7, needs: 'pockets1', col: 0, row: 1 },
  { id: 'pockets3', name: 'Deep Pockets III', desc: '+3 more starting balls.', cost: 14, needs: 'pockets2', col: 0, row: 2 },
  { id: 'reroll1', name: 'Second Look', desc: 'Reroll a relic choice once per run.', cost: 4, col: 1, row: 0 },
  { id: 'reroll2', name: 'Third Look', desc: 'One more reroll per run.', cost: 9, needs: 'reroll1', col: 1, row: 1 },
  { id: 'keepsake', name: 'Keepsake', desc: 'Start each run with a relic (1 of 3).', cost: 12, needs: 'reroll1', col: 1, row: 2 },
  { id: 'satchel', name: 'Mote Satchel', desc: 'Start each run with 25 motes.', cost: 4, col: 2, row: 0 },
  { id: 'haggler', name: 'Haggler', desc: 'Shop prices 15% lower.', cost: 8, needs: 'satchel', col: 2, row: 1 },
  { id: 'secondwind', name: 'Second Wind', desc: 'Once per run, failing a stage leaves you 3 balls and moves you on.', cost: 15, needs: 'haggler', col: 2, row: 2 },
];

// ---------------- the map ----------------
export type NodeKind = 'stage' | 'elite' | 'shop' | 'spring' | 'shrine' | 'boss';
export interface MapNode { kind: NodeKind; level: number; next: number[]; target: number }
export const FLOORS = 9; // 8 floors and the boss
export const NODE_INFO: Record<NodeKind, { name: string; glyph: string; desc: string }> = {
  stage: { name: 'Stage', glyph: '⚑', desc: 'Reach the score target. Then pick a relic.' },
  elite: { name: 'Elite Stage', glyph: '☠', desc: 'A higher target and armoured pegs. A rare relic and extra motes.' },
  shop: { name: 'Shop', glyph: '⚖', desc: 'Spend motes on relics, balls or cleansing.' },
  spring: { name: 'Spring', glyph: '⛲', desc: 'Rest: balls, or wash away a curse.' },
  shrine: { name: 'Shrine', glyph: '⛩', desc: 'A gamble: power for a price.' },
  boss: { name: 'Boss', glyph: '♛', desc: 'Defeat the boss to win the run.' },
};

function rngOf(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Score target of a stage on a floor (before relics and curses). */
const baseTarget = (floor: number, elite: boolean) => Math.round(((24000 + floor * 9000) * (elite ? 1.45 : 1)) / 500) * 500;

export function makeMap(seed: number): MapNode[][] {
  const rnd = rngOf(seed);
  const floors: MapNode[][] = [];
  const used: number[] = [];
  const pickLevel = (floor: number) => {
    // early floors draw from the gentler stages, later ones from the whole grove
    const hi = Math.min(LEVELS.length, 6 + floor * 2);
    let lv = Math.floor(rnd() * hi);
    for (let k = 0; k < 6 && used.includes(lv); k++) lv = Math.floor(rnd() * hi);
    used.push(lv);
    return lv;
  };
  for (let f = 0; f < FLOORS; f++) {
    const n = f === 0 ? 2 : f === FLOORS - 1 ? 1 : f === FLOORS - 2 ? 2 : 2 + Math.floor(rnd() * 2);
    const row: MapNode[] = [];
    for (let i = 0; i < n; i++) {
      let kind: NodeKind = 'stage';
      if (f === FLOORS - 1) kind = 'boss';
      else if (f === FLOORS - 2) kind = i === 0 ? 'spring' : 'shop';
      else if (f >= 2) {
        const r = rnd();
        kind = r < 0.5 ? 'stage' : r < 0.66 ? 'elite' : r < 0.78 ? 'shop' : r < 0.9 ? 'spring' : 'shrine';
      } else if (f === 1 && rnd() < 0.3) kind = 'shrine';
      const level = kind === 'boss' ? BOSS_LEVELS[Math.floor(rnd() * BOSS_LEVELS.length)].id : kind === 'stage' || kind === 'elite' ? pickLevel(f) : -1;
      row.push({ kind, level, next: [], target: kind === 'stage' || kind === 'elite' ? baseTarget(f, kind === 'elite') : 0 });
    }
    // no floor without a stage to play before floor 6 (a run needs its relics)
    if (f > 0 && f < FLOORS - 2 && !row.some((x) => x.kind === 'stage' || x.kind === 'elite')) {
      row[0] = { kind: 'stage', level: pickLevel(f), next: [], target: baseTarget(f, false) };
    }
    floors.push(row);
  }
  // paths: every node leads to the one or two nearest nodes on the next floor, and every node is reachable
  for (let f = 0; f < FLOORS - 1; f++) {
    const a = floors[f], b = floors[f + 1];
    const pos = (i: number, n: number) => (n === 1 ? 0.5 : i / (n - 1));
    a.forEach((node, i) => {
      const order = b.map((_, j) => j).sort((x, y) => Math.abs(pos(x, b.length) - pos(i, a.length)) - Math.abs(pos(y, b.length) - pos(i, a.length)));
      node.next = order.slice(0, b.length > 2 && rnd() < 0.5 ? 2 : 1).sort();
    });
    b.forEach((_, j) => {
      if (!a.some((n) => n.next.includes(j))) {
        const i = a.map((_, k) => k).sort((x, y) => Math.abs(pos(x, a.length) - pos(j, b.length)) - Math.abs(pos(y, a.length) - pos(j, b.length)))[0];
        a[i].next = [...new Set([...a[i].next, j])].sort();
      }
    });
  }
  return floors;
}

// ---------------- the run ----------------
export interface RunState {
  seed: number;
  hero: string;
  map: MapNode[][];
  /** floor and node the player is on (-1: before the first floor) */
  floor: number;
  node: number;
  balls: number;
  motes: number;
  relics: string[];
  curses: string[];
  rerolls: number;
  secondWind: boolean;
  /** score of every stage played, summed */
  score: number;
  stages: number;
  elites: number;
  /** a stage is being played (resuming from the menu restarts it) */
  playing?: boolean;
  /** a reward still to be chosen */
  pending?: { kind: 'relic'; choices: string[]; rare: boolean } | { kind: 'keepsake'; choices: string[] };
  /** the shop the player stands in */
  shop?: { relics: string[]; sold: string[]; balls: number };
  /** the results of the last stage, shown once */
  log: string[];
}

export interface WildBook { seeds: number; tree: string[]; runs: number; wins: number; bestFloor: number; bestScore: number; run: RunState | null }
const KEY = 'glowpeg.nc.wild.v1';
const readAll = (): Record<string, WildBook> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
export function loadWild(p: SaveSlot | null): WildBook {
  const b: Partial<WildBook> = readAll()[profileKey(p)] ?? {};
  return { seeds: 0, tree: [], runs: 0, wins: 0, bestFloor: 0, bestScore: 0, run: null, ...b };
}
export function saveWild(p: SaveSlot | null, b: WildBook) {
  const all = readAll();
  all[profileKey(p)] = b;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage full or blocked */ }
}

export const hasSkill = (b: WildBook, id: string) => b.tree.includes(id);
export function canBuySkill(b: WildBook, s: Skill) {
  return !hasSkill(b, s.id) && (!s.needs || hasSkill(b, s.needs)) && b.seeds >= s.cost;
}

export const START_BALLS = 15;
export function newRun(b: WildBook, hero: string, seed = Math.floor(Math.random() * 1e9)): RunState {
  const balls = START_BALLS + (hasSkill(b, 'pockets1') ? 2 : 0) + (hasSkill(b, 'pockets2') ? 2 : 0) + (hasSkill(b, 'pockets3') ? 3 : 0);
  const run: RunState = {
    seed, hero, map: makeMap(seed), floor: -1, node: -1, balls, motes: hasSkill(b, 'satchel') ? 25 : 0,
    relics: [], curses: [], rerolls: (hasSkill(b, 'reroll1') ? 1 : 0) + (hasSkill(b, 'reroll2') ? 1 : 0), secondWind: hasSkill(b, 'secondwind'),
    score: 0, stages: 0, elites: 0, log: [],
  };
  if (hasSkill(b, 'keepsake')) run.pending = { kind: 'keepsake', choices: relicChoices(run, 3, false, 1) };
  return run;
}

/** The nodes the player can go to next. */
export function reachable(run: RunState): number[] {
  if (run.floor < 0) return run.map[0].map((_, i) => i);
  return run.map[run.floor]?.[run.node]?.next ?? [];
}

/** The run's rule changes: every relic and curse together (plus a stage kind's own). */
export function runMods(run: RunState, node?: MapNode): Partial<Mods> {
  const m = fullMods();
  for (const id of run.relics) relicById(id)?.mod?.(m);
  for (const id of run.curses) curseById(id)?.mod?.(m);
  if (node?.kind === 'elite') { m.shieldExtra += 5; m.ice += 2; }
  if (node && node.target) m.target = stageTarget(run, node);
  return m;
}
export function stageTarget(run: RunState, node: MapNode) {
  let t = node.target;
  if (run.relics.includes('moonwell')) t *= 0.88;
  if (run.curses.includes('greedy')) t *= 1.2;
  return Math.round(t / 500) * 500;
}

/** Relics to choose from: ones the run does not have yet and that help its hero; `rare` leans to the better ones. */
export function relicChoices(run: RunState, n: number, rare: boolean, salt: number) {
  const rnd = rngOf(run.seed + run.floor * 977 + run.node * 131 + salt * 7919 + run.rerolls * 31);
  const power = heroById(run.hero).power;
  const pool = RELICS.filter((r) => !run.relics.includes(r.id) && (!r.fits || r.fits(power)));
  const out: string[] = [];
  while (out.length < n && pool.length) {
    // weight: common 3, uncommon 2, rare 1 (a rare reward flips that around)
    const w = pool.map((r) => (rare ? r.rarity : 4 - r.rarity));
    let x = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
    while (x > w[i]) { x -= w[i]; i++; }
    out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0].id);
  }
  return out;
}
export function randomCurse(run: RunState, salt: number) {
  const rnd = rngOf(run.seed + salt * 4241 + run.floor * 17);
  const pool = CURSES.filter((c) => !run.curses.includes(c.id));
  return pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
}

export const relicPrice = (run: RunState, b: WildBook, r: Relic) => {
  let p = [0, 45, 65, 90][r.rarity];
  if (run.relics.includes('merchant')) p *= 0.8;
  if (hasSkill(b, 'haggler')) p *= 0.85;
  return Math.round(p);
};
export const BALLS_PRICE = 20, CLEANSE_PRICE = 40;

/** Seeds of Light for a finished run. */
export function seedsFor(run: RunState, won: boolean) {
  return Math.max(1, run.stages + run.elites * 2 + Math.max(0, run.floor) + (won ? 10 : 0));
}

export const heroesFor = (unlocked: (id: string) => boolean) => HEROES.filter((h) => unlocked(h.id));
