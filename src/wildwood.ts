// Wildwood Run: a roguelike trek through the grove. A map of nodes (levels, elite levels, shops and
// shrines), a boss at the end. Balls are your life and carry from level to level; each level has a score target.
// Relics bend the rules in your favour, curses against you; coins buy things in shops. Seeds of Light, earned on
// every run, grow a small skill tree that only this mode uses.

import { LEVELS } from './levels';
import { BOSS_LEVELS, levelById } from './bosses';
import { heroById, type PowerId } from './heroes';
import { CHARGED_POWERS, mulberry32 } from './game/rules';
import { mods as fullMods, type Mods } from './game/mods';
import { saveProfile, type SaveSlot } from './storage';
import { RELICS, RELIC_SETTINGS, relicById, skillById, MASTERY_TIERS, type Relic, type Skill } from './effects/catalog';
import { LEVEL_TRIGGERS, type Effect, type FactorTarget, type LevelKind } from './effects/types';
import { applyEffect, levelStartGift } from './effects/apply';
import { RunRewards, sourceName, type EffectSource, type RewardSum } from './effects/runRewards';
import type { LevelPayout } from './game/rewards';
export { sourceName } from './effects/runRewards';

// ---------------- relics and curses ----------------
// The relics, skills and Mastery Tiers live in src/data (see effects/catalog.ts): each one a list of effect blocks. A
// family's tiers (I to V) replace each other: a run counts only its highest tier of a family and is offered only higher
// ones. A save can still name a relic that is no longer in the data: its id stays in the save, but it no longer counts.
export { RELICS, relicById, SKILLS, skillById, BRANCHES, MASTERY_TIERS, type Relic, type Skill } from './effects/catalog';
const charged = (p: PowerId) => CHARGED_POWERS.includes(p);

export interface Curse { id: string; name: string; desc: string; glyph: string; mod?: (m: Mods) => void }
const CURSES: Curse[] = [
  { id: 'heavyair', name: 'Heavy Air', desc: 'Gravity 20% higher.', glyph: '⬇', mod: (m) => { m.gravity *= 1.2; } },
  { id: 'iron', name: 'Iron Crystals', desc: 'Six more pegs wear crystal shields.', glyph: '🛡', mod: (m) => { m.shieldExtra += 6; } },
  { id: 'leaky', name: 'Leaky Basket', desc: 'A bucket catch gives no free ball.', glyph: '🕳', mod: (m) => { m.leakyBucket = true; } },
  { id: 'greedy', name: 'Greedy Roots', desc: 'Score targets 20% higher.', glyph: '🌱' },
  { id: 'racing', name: 'Racing Bucket', desc: 'The bucket moves 40% faster.', glyph: '💨', mod: (m) => { m.bucketSpeed *= 1.4; } },
  { id: 'faded', name: 'Faded Bloom', desc: 'The bonus peg scores half.', glyph: '🥀', mod: (m) => { m.purpleMult *= 0.5; } },
  { id: 'thin', name: 'Thin Pockets', desc: 'Two balls fewer after every boss and elite.', glyph: '👝' },
];
/** The relics that count in a run: of each family only the highest tier (unknown ids are left out). */
function activeRelics(run: RunState): Relic[] {
  const out: Relic[] = [];
  for (const id of run.relics) {
    const r = relicById(id);
    if (!r) continue;
    if (r.family) {
      const i = out.findIndex((o) => o.family === r.family);
      if (i >= 0) { if ((r.tier ?? 1) > (out[i].tier ?? 1)) out[i] = r; continue; }
    }
    out.push(r);
  }
  return out;
}
/** A run's run-wide factors (relics, skills, Mastery): shop prices and score targets times these. */
function relicRun(run: RunState) {
  const fx = runFx(run);
  return { shop: fx.factor('shopPrices'), target: fx.factor('scoreTarget') };
}
/** The run takes a relic: a higher tier replaces the lower ones of its family. */
export function gainRelic(run: RunState, id: string) {
  const r = relicById(id);
  if (r?.family) {
    // a higher tier already there: nothing changes
    if (run.relics.some((x) => { const o = relicById(x); return !!o && o.family === r.family && (o.tier ?? 1) >= (r.tier ?? 1); })) return;
    run.relics = run.relics.filter((x) => relicById(x)?.family !== r.family);
  }
  run.relics.push(id);
}
export const curseById = (id: string) => CURSES.find((c) => c.id === id)!;

// ---------------- meta tree ----------------
// Four branches of eight skills grow from the Heartwood (see effects/catalog.ts). Mastery Tiers I–V sit in their own
// row above the tree: optional, harder runs for more Seeds.

/** A list of effects read as numbers: n sums a block's counts (or percents), factor multiplies the factors on one
 *  target, has: any block of the key. */
function fxOf(effects: readonly Effect[]) {
  return {
    n: (k: string) => effects.reduce((a, e) => a + (e.key === k ? e.n ?? e.pct ?? 0 : 0), 0),
    factor: (t: FactorTarget) => effects.reduce((a, e) => a * (e.key === 'factor' && e.target === t ? e.mult ?? 1 : 1), 1),
    has: (k: string) => effects.some((e) => e.key === k),
  };
}
const skillSources = (ids: string[]): EffectSource[] => ids.map(skillById).filter((s): s is Skill => !!s);
/** Everything a run carries, in this order: its skills, its relics (the highest tier of each) and its Mastery Tiers. */
function runSources(run: RunState): EffectSource[] {
  const power = heroById(run.hero).power;
  return [...skillSources(run.skills ?? []), ...activeRelics(run).map((r) => ({ name: r.name, effects: relicEffects(r, power) })),
    ...MASTERY_TIERS.slice(0, tierIndex(run.mastery) + 1)];
}
/** A relic's effects for a run with this hero. A relic for one power ('charged', or a power by id): its rewards
 *  inside a level count only while that power is in force (they carry it as `power`), its rewards outside a level only
 *  for a hero whose own power it is (a run with another hero, after a swap with Kindred or Twin Souls, keeps the relic
 *  but those do nothing). Its other effects change that power's own rules, so they need no limit. */
function relicEffects(r: Relic, power: PowerId): Effect[] {
  const f = r.fitsPower, list = r.effects ?? [];
  if (!f) return list;
  // Roxy counts as a hero with charges: her charge is a spin of the wheel
  const own = f === 'charged' ? charged(power) || power === 'luckyspin' : power === f;
  return list.flatMap((e) => {
    if (e.key !== 'reward') return [e];
    if ((LEVEL_TRIGGERS as readonly string[]).includes(e.when as string)) return [{ ...e, power: f }];
    return own ? [e] : [];
  });
}
const runEffects = (run: RunState): Effect[] => runSources(run).flatMap((s) => s.effects);
/** The book's skills (what a new run starts with). */
export const bookFx = (b: WildBook) => fxOf(skillSources(b.tree).flatMap((s) => s.effects));
export const runFx = (run: RunState) => fxOf(runEffects(run));
/** A run's rewards outside a level (see RunRewards). */
export const runRewards = (run: RunState) => new RunRewards(runSources(run));
/** Relics to take after a won level of this kind: one, plus every relicPicks effect that counts on this kind of level
 *  (normal level, elite or boss). */
export function levelPicks(run: RunState, kind: string): number {
  const extra = runEffects(run).reduce((a, e) => a + (e.key === 'relicPicks' && (kind === 'elite' ? e.elite : kind === 'boss' ? e.boss : e.stage) ? e.n ?? 0 : 0), 0);
  return Math.max(1, 1 + extra);
}
/** The name of the first skill or relic of a run with this effect (for the lines after a level). */
export function fxName(run: RunState, key: string, fallback: string) {
  return runSources(run).find((s) => s.effects.some((e) => e.key === key))?.name ?? fallback;
}
/** A stored Mastery tier (its number: 1 = Mastery I … 5 = Mastery V; 0 or none: off) as an index into MASTERY_TIERS
 *  (0 = Mastery I, -1 off). */
export const tierIndex = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.min(MASTERY_TIERS.length, Math.floor(n)) - 1 : -1);
/** Mastery Tier i (0 = Mastery I) can be chosen once the boss has fallen (Mastery I) or a run was won on the tier
 *  below it (`masteryWon` counts from 1 = Mastery I). */
export const masteryOpen = (b: WildBook, i: number) => (i === 0 ? b.wins > 0 : (b.masteryWon ?? 0) >= i);

// ---------------- the map ----------------
export type NodeKind = 'stage' | 'elite' | 'shop' | 'shrine' | 'boss';
export interface MapNode { kind: NodeKind; stage: number; next: number[]; target: number }
export const PROGRESS_STEPS = 10; // Progress steps: three seasons, a rest and the boss
export const NODE_INFO: Record<NodeKind, { name: string; glyph: string; desc: string }> = {
  stage: { name: 'Level', glyph: '⚑', desc: 'Reach the score target. Then pick a relic.' },
  elite: { name: 'Elite Level', glyph: '☠', desc: 'The season\'s gate: every trail leads through it. A higher target and shielded pegs; a rare relic, extra coins and a Seed of Light.' },
  shop: { name: 'Shop', glyph: '⚖', desc: 'Spend coins on relics, balls or cleansing.' },
  shrine: { name: 'Shrine', glyph: '⛩', desc: 'One thing per visit: rest for balls, wash away a curse, offer 4 balls for a rare relic, or accept a curse for a rare relic and 30 coins.' },
  boss: { name: 'Boss', glyph: '♛', desc: 'Defeat the boss to win the run.' },
};

/** Score target of a level at a Progress step (before relics and curses). */
const baseTarget = (progress: number, elite: boolean) => Math.round(((35000 + progress * 6000) * (elite ? 1.3 : 1)) / 500) * 500;

/** The steps of the three seasons with levels; the last step of each is its elite level, the only stop there, so
 * every trail leads through it. The fourth season (the Hollow Grove) is a rest (a shrine and a shop) and the boss. */
const SEASON_STEPS = [[0, 1, 2], [3, 4, 5], [6, 7]];
const GATES = SEASON_STEPS.map((steps) => steps[steps.length - 1]);

function makeMap(seed: number): MapNode[][] {
  const rnd = mulberry32(seed);
  const steps: MapNode[][] = [];
  const used: number[] = [];
  const pickLevel = (progress: number) => {
    // early steps draw from the gentler levels, later ones from the whole grove
    const hi = Math.min(LEVELS.length, 6 + progress * 2);
    let pick = Math.floor(rnd() * hi);
    for (let k = 0; k < 6 && used.includes(pick); k++) pick = Math.floor(rnd() * hi);
    used.push(pick);
    return pick;
  };
  const levelNode = (f: number, elite = false): MapNode => ({ kind: elite ? 'elite' : 'stage', stage: pickLevel(f), next: [], target: baseTarget(f, elite) });
  // each season has one step of levels only, so every trail plays at least one level before the season's elite:
  // the first step, one of the second season's two, and the third season's only one
  const mustAt = SEASON_STEPS.map((steps) => { const ok = steps.filter((f) => !GATES.includes(f)); return steps[0] === 0 ? 0 : ok[Math.floor(rnd() * ok.length)]; });
  // each season: one shrine between its start and its elite, on a step that is not the season's level-only one; where
  // the season has no such step (the third), the shrine waits at the rest before the boss
  const shrineAt = SEASON_STEPS.map((steps) => { const ok = steps.filter((f) => f > 0 && !GATES.includes(f) && !mustAt.includes(f)); return ok.length ? ok[Math.floor(rnd() * ok.length)] : PROGRESS_STEPS - 2; });
  for (let f = 0; f < PROGRESS_STEPS; f++) {
    let row: MapNode[];
    if (f === PROGRESS_STEPS - 1) row = [{ kind: 'boss', stage: BOSS_LEVELS[Math.floor(rnd() * BOSS_LEVELS.length)].id, next: [], target: 0 }];
    else if (GATES.includes(f)) row = [levelNode(f, true)];
    // the rest before the boss: a shop, and the third season's shrine joins it (below)
    else if (f === PROGRESS_STEPS - 2) row = [{ kind: 'shop', stage: -1, next: [], target: 0 }];
    else {
      const must = mustAt.includes(f);
      const n = f === 0 ? 3 : 2 + Math.floor(rnd() * 2);
      row = [];
      for (let i = 0; i < n; i++) {
        const r = rnd();
        // levels mostly, now and then a shop or a shrine; every row keeps at least one level
        // (one shrine per step at most: where the season's shrine stands, or one is there already, a shop instead)
        // (and one shop per step at most: a second one beside it offers nothing new, a level instead)
        const shrine = r >= 0.82 && !shrineAt.includes(f) && !row.some((x) => x.kind === 'shrine');
        const shop = !shrine && !row.some((x) => x.kind === 'shop');
        row.push(must || r < 0.62 || (!shrine && !shop) ? levelNode(f) : { kind: shrine ? 'shrine' : 'shop', stage: -1, next: [], target: 0 });
      }
      if (!row.some((x) => x.kind === 'stage')) row[0] = levelNode(f);
    }
    // the season's shrine, unless the step already has one (two of the same side by side offer nothing new)
    if (shrineAt.includes(f) && !row.some((x) => x.kind === 'shrine')) row.splice(Math.floor(rnd() * (row.length + 1)), 0, { kind: 'shrine', stage: -1, next: [], target: 0 });
    steps.push(row);
  }
  // paths: a staircase between neighbouring steps, so trails never cross and every node is reachable;
  // where both sides step at once, one more crossing-free link is sometimes added
  for (let f = 0; f < PROGRESS_STEPS - 1; f++) {
    const a = steps[f], b = steps[f + 1];
    let i = 0, j = 0;
    const link = (x: number, y: number) => { if (!a[x].next.includes(y)) a[x].next.push(y); };
    link(0, 0);
    while (i < a.length - 1 || j < b.length - 1) {
      const r = rnd();
      if (i < a.length - 1 && (j >= b.length - 1 || r < 0.33)) i++;
      else if (j < b.length - 1 && (i >= a.length - 1 || r < 0.66)) j++;
      else { if (rnd() < 0.25) { if (rnd() < 0.5) link(i, j + 1); else link(i + 1, j); } i++; j++; }
      link(i, j);
    }
    // the start: each of the three first stops leads to every stop above it
    if (f === 0) a.forEach((node) => { node.next = b.map((_, k) => k); });
    a.forEach((node) => node.next.sort((x, y) => x - y));
  }
  return steps;
}

// ---------------- the run ----------------
export interface RunState {
  seed: number;
  hero: string;
  map: MapNode[][];
  /** the Progress step (row of the map) and node the player is on (-1: before the first step) */
  progress: number;
  node: number;
  balls: number;
  coins: number;
  relics: string[];
  curses: string[];
  rerolls: number;
  secondWind: boolean;
  /** score of every level played, summed */
  score: number;
  stages: number;
  elites: number;
  /** a level is being played (resuming from the menu restarts it) */
  playing?: boolean;
  /** a reward still to be chosen (co-op `hold`: the choice is drawn once the partner's is known, so the two differ) */
  pending?: { kind: 'relic'; choices: string[]; rare: boolean; picks?: number; hold?: boolean } | { kind: 'keepsake'; choices: string[]; picks?: number };
  /** the shop the player stands in */
  shop?: { relics: string[]; sold: string[]; balls: number; seed?: boolean };
  /** the results of the last level, shown once */
  log: string[];
  /** the skills and the mastery tier the run started with (its number: 1 = Mastery I, 0 or none: off; until build
   *  208, structure 7, an index, -1 off; see tierIndex) */
  skills?: string[];
  mastery?: number;
  /** node index walked on each Progress step */
  path?: number[];
  /** Twin Souls: the other hero */
  hero2?: string;
  /** Purple Prize shards, Ash Charm still unused, Warm Hands waiting for the next level */
  shards?: number;
  ash?: boolean;
  warm?: boolean;
  /** Seeds of Light already gained on the way (elite and boss wins, bought in shops); they are in the book at once */
  found?: number;
  /** every level played on this run (since build 136), by Progress step: its score and the game's numbers */
  results?: Record<string, LevelRecord>;
}
/** What a played level left behind: shown on the map (score) and in the stop's dialog (all of it). */
export interface LevelRecord {
  /** the node on that Progress step */
  node: number;
  score: number;
  /** the score target then (0: the boss) */
  target: number;
  won: boolean;
  /** coins from gold pegs */
  coins: number;
  /** the game's numbers (GameStats: shots, pegs hit, biggest shot, …), numbers only */
  stats: Record<string, number>;
}

export interface WildBook { seeds: number; tree: string[]; runs: number; wins: number; bestProgress: number; bestScore: number; run: RunState | null;
  /** the mastery tier chosen for new runs and the highest one a run was won on, each as the tier's number (1 = Mastery
   *  I, … 5 = Mastery V; 0 or none: off / none yet). Until structure 6 (build 207) both were an index (0 = Mastery I),
   *  `mastery` until structure 7 (build 208), -1 off; see tierIndex */
  mastery?: number; masteryWon?: number;
  /** every relic once owned in a run (the Relic Collection); optional, so older saves without it simply start empty */
  found?: string[];
  /** a Wildwood co-op run with a friend (since build 144; optional, older builds keep it untouched) */
  coopRun?: CoopRun }
/** A co-op run: this player's own run, shared map and seed with the partner's. */
interface CoopRun {
  /** the run's id, the same on both devices (a new room with the same friend continues it) */
  id: string;
  /** the partner's name (shown only) */
  partner: string;
  /** this player's own run */
  run: RunState;
  /** this player's outcome of every Progress step so far (true: won, a shop or shrine, or saved) */
  ok: boolean[];
  /** the relics this player was offered after the last joint level (the partner's must differ) */
  ch?: { f: number; choices: string[] };
}
/** The co-op run's own run, when the book holds a readable one. */
export const coopRunOf = (b: WildBook): RunState | null => {
  const c = b.coopRun as CoopRun | undefined;
  return c && typeof c === 'object' && typeof c.id === 'string' && Array.isArray(c.ok) && c.run && typeof c.run === 'object' && Array.isArray(c.run.relics) && Array.isArray(c.run.map) ? c.run : null;
};
// each profile keeps its book in its own save
/** Seeds of Light a new grower starts with: enough for two first skills (3 + 4), never more. */
const START_SEEDS = 7;
export function loadWild(p: SaveSlot): WildBook {
  return { seeds: START_SEEDS, tree: [], runs: 0, wins: 0, bestProgress: 0, bestScore: 0, run: null, ...(p.wild as Partial<WildBook>) };
}
/** Relics the grower has owned so far: the ones noted in the book plus those of the run under way. */
export function foundRelics(b: WildBook): string[] {
  const out = Array.isArray(b.found) ? b.found.filter((x) => typeof x === 'string') : [];
  for (const id of [...(b.run?.relics ?? []), ...(coopRunOf(b)?.relics ?? [])]) if (typeof id === 'string' && !out.includes(id)) out.push(id);
  return out;
}
/** Notes the run's relics in the book; only adds, never removes (ids this build doesn't know stay too). */
export function noteFound(b: WildBook) {
  if (!b.run?.relics.length && !coopRunOf(b)?.relics.length) return;
  const all = foundRelics(b);
  if (all.length !== (b.found?.length ?? -1)) b.found = all;
}
export function saveWild(p: SaveSlot, b: WildBook) {
  noteFound(b);
  p.wild = b as unknown as Record<string, unknown>;
  saveProfile();
}

export const hasSkill = (b: WildBook, id: string) => b.tree.includes(id);
/** A skill can be lit once the one below it is (either one, where two lead to it). */
export const skillOpen = (b: WildBook, s: Skill) => !s.needs.length || (s.any ? s.needs.some((n) => hasSkill(b, n)) : s.needs.every((n) => hasSkill(b, n)));
export function canBuySkill(b: WildBook, s: Skill) {
  return !hasSkill(b, s.id) && skillOpen(b, s) && b.seeds >= s.cost;
}
/** A skill the run has (runs keep the skills they started with). */
const runHas = (run: RunState, id: string) => (run.skills ?? []).includes(id);
/** Skills that work during a run (in levels, shops, shrines and rewards): lit on the map, they join the run
 *  at once. The others give something when a run starts (balls, coins, rerolls, a relic, Twin Souls' second hero, a
 *  once-per-run effect), so lit on the way they count from the next run on. Before a run starts every skill counts. */
export const skillNow = (id: string) => !!skillById(id)?.now;
/** A skill lit on the map: it joins the run in progress if it works during a run. */
export function litOnTheWay(run: RunState, id: string) {
  if (skillNow(id) && !runHas(run, id)) (run.skills ??= []).push(id);
}
/** Balls resting at a shrine gives. */
export const shrineRestBalls = (run: RunState) => Math.max(1, 5 + runRewards(run).balls('rest').n);
/** Balls a level of this kind starts with on top (Thick Bark: elite levels), and who gives them. */
export function levelStartBalls(run: RunState, node: MapNode): RewardSum {
  if (node.kind !== 'stage' && node.kind !== 'elite' && node.kind !== 'boss') return { n: 0, names: [] };
  return runRewards(run).balls('levelStart', { elite: node.kind === 'elite' });
}
/** "1 ball", "3 balls". */
export const count = (n: number, word: string) => `${n} ${word}${Math.abs(n) === 1 ? '' : 's'}`;
/** "+1 ball", "−2 balls": what a reward adds or takes away. */
export const gain = (n: number, word: string) => `${n < 0 ? '−' : '+'}${count(Math.abs(n), word)}`;
/** A level of this kind is won: its rewards in this order: coins from tricks, coins, a share of the coins held (the
 *  shares summed, rounded down once), balls, then each peg kind lit in full. Returns the lines to show. */
export function wonRewards(run: RunState, kind: NodeKind, pay: LevelPayout | undefined): string[] {
  const lines: string[] = [], rw = runRewards(run), f = { kind: kind as LevelKind };
  for (const t of pay?.trickCoins ?? []) { run.coins += t.n; lines.push(`${t.label}: ${gain(t.n, 'coin')}`); }
  const flat = rw.coins('levelWon', f);
  if (flat.n) { run.coins += flat.n; lines.push(`${sourceName(flat, 'Relics')}: ${gain(flat.n, 'coin')}`); }
  const share = rw.coinShare('levelWon', f), k = Math.floor(run.coins * share.n / 100);
  if (k) { run.coins += k; lines.push(`${sourceName(share, 'Relics')}: ${gain(k, 'coin')}`); }
  const balls = rw.balls('levelWon', f);
  if (balls.n) { run.balls += balls.n; lines.push(`${sourceName(balls, 'Relics')}: ${gain(balls.n, 'ball')}`); }
  for (const color of pay?.cleared ?? []) {
    const b = rw.balls('colorCleared', { color }), c = rw.coins('colorCleared', { color });
    if (b.n) { run.balls += b.n; lines.push(`${sourceName(b, 'Relics')}: every ${color} peg lit, ${gain(b.n, 'ball')}`); }
    if (c.n) { run.coins += c.n; lines.push(`${sourceName(c, 'Relics')}: every ${color} peg lit, ${gain(c.n, 'coin')}`); }
  }
  return lines;
}
/** Resting at a shrine also powers up the next level (Warm Hands). */
export const shrineWarms = (run: RunState) => runRewards(run).from('rest', 'charges').join(' + ');
/** Where relics are offered: after a won level (and elite level), in a shop, at a shrine. */
export type ChoicePlace = 'level' | 'shop' | 'shrine';
/** How many relics a choice shows: 3, plus Wide Choice after a level (choiceExtra) or Extra Shelf in shops and at
 *  shrines (shopSlots), plus each choiceChance block (Wishing Star) that wins its roll. The roll depends on the stop
 *  and `salt` alone (not on rerolls), so the same stop always gives the same count. */
export function choiceCount(run: RunState, place: ChoicePlace, salt = 0): number {
  let n = 3 + runFx(run).n(place === 'level' ? 'choiceExtra' : 'shopSlots');
  const rnd = mulberry32(run.seed + run.progress * 977 + run.node * 131 + salt * 7919 + 6151);
  for (const e of runEffects(run)) if (e.key === 'choiceChance' && rnd() * 100 < (e.chance ?? 0)) n += e.n ?? 1;
  return n;
}

const START_BALLS = 15;
/** A fresh run's seed: the browser's own random source (where it has one), mixed with Math.random and the clock, so two
 *  runs never share a map or relic draws by chance of one weak source. Still a number below 1e9, as stored before. */
export function runSeed() {
  let x = Math.floor(Math.random() * 1e9) ^ (Date.now() % 1e9);
  try { x ^= crypto.getRandomValues(new Uint32Array(1))[0]; } catch { /* no crypto: Math.random and the clock alone */ }
  return Math.abs(x) % 1e9;
}
export function newRun(b: WildBook, hero: string, hero2?: string, seed = runSeed()): RunState {
  const fx = bookFx(b), rw = new RunRewards(skillSources(b.tree));
  const balls = START_BALLS + rw.balls('runStart').n;
  const masteryTier = tierIndex(b.mastery);
  const run: RunState = {
    seed, hero, map: makeMap(seed), progress: -1, node: -1, balls, coins: rw.coins('runStart').n,
    relics: [], curses: [], rerolls: fx.n('rerolls'), secondWind: rw.has('levelLost'),
    score: 0, stages: 0, elites: 0, log: [],
    skills: [...b.tree], mastery: masteryTier >= 0 && masteryOpen(b, masteryTier) ? masteryTier + 1 : 0, path: [], shards: 0, ash: fx.has('ashCharm'),
  };
  if (hero2) run.hero2 = hero2;
  if (fx.n('startRelic') > 0) run.pending = { kind: 'keepsake', choices: relicChoices(run, fx.n('startRelic'), false, 1) };
  return run;
}

/** The nodes the player can go to next. */
export function reachable(run: RunState): number[] {
  if (run.progress < 0) return run.map[0].map((_, i) => i);
  return run.map[run.progress]?.[run.node]?.next ?? [];
}

/** The run's rule changes: every relic and curse together (plus a level kind's own). */
export function runMods(run: RunState, node?: MapNode): Partial<Mods> {
  const m = fullMods();
  // every effect of the run's relics, skills and Mastery Tiers
  const at = { charged: charged(heroById(run.hero).power), elite: node?.kind === 'elite' };
  for (const e of runEffects(run)) applyEffect(m, e, at);
  // a rest at a shrine powers up this level (Warm Hands)
  if (run.warm) for (const e of runRewards(run).charges('rest')) levelStartGift(m, e, at);
  for (const id of run.curses) curseById(id)?.mod?.(m);
  const fx = runFx(run);
  const shields = fx.factor('eliteShields');
  if (node?.kind === 'elite') { m.shieldExtra += 5 * shields; m.ice += 2 * shields; }
  // the boss's own (Mastery V)
  if (node?.kind === 'boss') {
    // more hit points for the boss (every Mastery Tier: +6), before its factor; kept as part of that factor, so the
    // level's mods keep their shape (replays, co-op)
    const base = levelById(node.stage).pegs.reduce((a, p) => a + (p.boss?.hp ?? 0), 0), plus = fx.n('bossHpPlus');
    m.bossHp *= fx.factor('bossHp') * (base > 0 && plus > 0 ? (base + plus) / base : 1);
    if (fx.n('bossEvery') > 0) m.bossEvery = fx.n('bossEvery');
  }
  if (node && node.target) m.target = levelTarget(run, node);
  // levels and elites: a quarter more pegs than the Hero Trail level they use (the boss maps have their own)
  if (node?.kind === 'stage' || node?.kind === 'elite') m.morePegs = 0.25;
  return m;
}
export function levelTarget(run: RunState, node: MapNode) {
  let t = node.target;
  t *= relicRun(run).target;
  if (run.curses.includes('greedy')) t *= 1.2;
  return Math.round(t / 500) * 500;
}

/** the chance that a relic choice holds a Legendary relic: after a cleared level, and at a shrine */
export const LEGEND_CHANCE = RELIC_SETTINGS.legend.stage / 100, SHRINE_LEGEND_CHANCE = RELIC_SETTINGS.legend.shrine / 100;
/** how often a rarity is drawn: a normal choice (and shops) leans to the common ones, a rare one (elites, the shrine)
 *  draws Rare and Epic only (and the others only once those run out); Legendary only from the 5 % roll */
const WEIGHT = RELIC_SETTINGS.weights.normal, RARE_WEIGHT = RELIC_SETTINGS.weights.rare;

/** Relics to choose from: ones the run does not have yet and that help its hero; `rare` draws Rare or better.
 *  `legend`: the chance that one of them is Legendary (a cleared level's choice 2.5 %, a shrine's 5 %, else 0). That
 *  roll depends on the stop alone, so a reroll keeps it. */
export function relicChoices(run: RunState, n: number, rare: boolean, salt: number, legend = 0, exclude: readonly string[] = []) {
  const rnd = mulberry32(run.seed + run.progress * 977 + run.node * 131 + salt * 7919 + run.rerolls * 31);
  const power = heroById(run.hero).power;
  // a family's next tiers only; the relic's own modes (normal, Mastery Tiers) and its chance to be in the draw
  const owned = new Map<string, number>();
  for (const r of activeRelics(run)) if (r.family) owned.set(r.family, r.tier ?? 1);
  const masteryTier = tierIndex(run.mastery);
  const open = RELICS.filter((r) => !run.relics.includes(r.id) && !exclude.includes(r.id) && (!r.fits || r.fits(power))
    && (!r.family || (r.tier ?? 1) > (owned.get(r.family) ?? 0))
    && (!r.avail || (masteryTier < 0 ? r.avail.normal : r.avail.mastery.includes(masteryTier + 1)))
    && (!r.avail || r.avail.chance >= 100 || rnd() * 100 < r.avail.chance));
  // one tier of a family per choice
  const taken = (id: string) => { const f = relicById(id)?.family; return f ? open.filter((r) => r.family === f) : []; };
  const out: string[] = [];
  if (legend > 0) {
    const lr = mulberry32(run.seed + run.progress * 977 + run.node * 131 + 4243);
    const legends = open.filter((r) => r.rarity === 5);
    if (lr() < legend && legends.length) out.push(legends[Math.floor(lr() * legends.length)].id);
  }
  const draw = (pool: Relic[], weight: number[]) => {
    while (out.length < n && pool.length) {
      const w = pool.map((r) => weight[r.rarity]);
      let x = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
      while (x > w[i]) { x -= w[i]; i++; }
      const id = pool.splice(Math.min(i, pool.length - 1), 1)[0].id;
      out.push(id);
      for (const r of taken(id)) { const k = pool.indexOf(r); if (k >= 0) pool.splice(k, 1); }
    }
  };
  const fam = (r: Relic) => !!r.family && out.some((id) => relicById(id)?.family === r.family);
  const rest = open.filter((r) => r.rarity < 5 && !out.includes(r.id) && !fam(r));
  if (rare) draw(rest.filter((r) => r.rarity >= 3), RARE_WEIGHT);
  draw(rest.filter((r) => !out.includes(r.id) && !fam(r)), WEIGHT);
  return out;
}
export function randomCurse(run: RunState, salt: number) {
  const rnd = mulberry32(run.seed + salt * 4241 + run.progress * 17);
  const pool = CURSES.filter((c) => !run.curses.includes(c.id));
  return pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
}

export const relicPrice = (run: RunState, b: WildBook, r: Relic) => {
  let p = RELIC_SETTINGS.prices[r.rarity] ?? 0;
  p *= relicRun(run).shop;
  void b;
  return Math.round(p);
};
export const BALLS_PRICE = 20, CLEANSE_PRICE = 40;
/** a shop's supplies (balls, a Seed of Light, a cleansing) at this run's shop price (Merchant's Coin counts here too) */
export const supplyPrice = (run: RunState, base: number) => Math.round(base * relicRun(run).shop);
/** a Seed of Light in a shop: one per shop */
export const SEED_PRICE = 50;

/** Seeds of Light for a finished run. */
export function seedsFor(run: RunState, won: boolean) {
  const base = Math.max(1, run.stages + run.elites * 2 + Math.max(0, run.progress) + (won ? 10 : 0));
  const h = tierIndex(run.mastery);
  return Math.round(base * (1 + (h >= 0 ? MASTERY_TIERS[h].bonus : 0)));
}
