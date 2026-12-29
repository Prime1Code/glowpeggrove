// Wildwood Run: a roguelike trek through the grove. A map of nodes (levels and elite levels, with Wayside Shops and
// Wayside Shrines beside the trails), a boss at the end. Balls are your life and carry from level to level; each
// level has a score target. Relics bend the rules in your favour, curses against you; coins buy things in shops.
// Seeds of Light, earned on every run, grow a small skill tree that only this mode uses.

import { LEVELS } from './levels';
import { wayPlacer, WAY_CLEAR, type Pt } from './wildgeom';
import { BOSS_LEVELS, levelById } from './bosses';
import { HEROES, heroById, type PowerId } from './heroes';
import { CHARGED_POWERS, mulberry32, type SideCurse } from './game/rules';
import { mods as fullMods, fieldPart, type FieldPart, type Mods } from './game/mods';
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
  { id: 'heavyair', name: 'Heavy Air', desc: 'Gravity 20% higher.', glyph: '⬇️', mod: (m) => { m.gravity *= 1.2; } },
  { id: 'iron', name: 'Iron Crystals', desc: 'Six more pegs wear crystal shields.', glyph: '🛡️', mod: (m) => { m.shieldExtra += 6; } },
  { id: 'leaky', name: 'Leaky Basket', desc: 'A bucket catch gives no free ball.', glyph: '🕳️', mod: (m) => { m.leakyBucket = true; } },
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
/** A Wayside Stop (since build 223): a shop, a shrine or (since build 267) a rival beside the trail to stop `to` of the next step. Where it stands
 *  on the map (x, y) and where its side path leaves the trail (ax, ay) are kept, so the map always looks the same.
 *  `or`: one of the two before the boss, where the player stops at one of them at most. */
export interface Wayside { to: number; kind: WaysideKind; x: number; y: number; ax: number; ay: number; or?: true; /** a rival: the hero */ hero?: string }
export type WaysideKind = 'shop' | 'shrine' | 'rival';
/** A stop on the map. Since build 223 every stop is a level (or the boss): shops and shrines stand beside the trails
 *  (`ways`); runs started before keep their 'shop' and 'shrine' stops. */
export interface MapNode { kind: NodeKind; stage: number; next: number[]; target: number; ways?: Wayside[] }
export const PROGRESS_STEPS = 10; // Progress steps: three seasons of levels and the boss
export const NODE_INFO: Record<NodeKind, { name: string; glyph: string; desc: string }> = {
  stage: { name: 'Level', glyph: '⚑', desc: 'Reach the score target. Then pick a relic.' },
  elite: { name: 'Elite Level', glyph: '☠', desc: 'The season\'s gate: every trail leads through it. A higher target and shielded pegs; a rare relic, extra coins and a Seed of Light.' },
  shop: { name: 'Shop', glyph: '⚖', desc: 'Spend coins on relics, balls or cleansing.' },
  shrine: { name: 'Shrine', glyph: '⛩', desc: 'One thing per visit: rest for balls, wash away a curse, offer 4 balls for a rare, epic or legendary relic, or accept a curse for one and 30 coins.' },
  boss: { name: 'Boss', glyph: '♛', desc: 'Defeat the boss to win the run.' },
};
export const WAYSIDE_INFO: Record<WaysideKind, { name: string; desc: string }> = {
  shop: { name: 'Wayside Shop', desc: 'Beside a trail: stop on your way or walk on. Spend coins on relics, balls or cleansing.' },
  shrine: { name: 'Wayside Shrine', desc: 'Beside a trail: stop on your way or walk on. One thing per visit: rest for balls, wash away a curse, offer 4 balls for a rare, epic or legendary relic, or accept a curse for one and 30 coins.' },
  rival: { name: 'Wayside Rival', desc: 'Beside a trail: a hero who wants a match, one round against the computer. Take the challenge or walk on.' },
};
/** a Wayside Stop's key in the run (`RunState.ways`, `RunState.stop`): its trail and kind */
export const wayKey = (f: number, i: number, w: Wayside) => `${f}:${i}>${w.to}:${w.kind}`;
/** the Wayside Stops beside the trail from stop i of step f (-1: the camp) to stop j of the next step, in the order
 *  the trail passes them */
export function waysOn(run: RunState, f: number, i: number, j: number): Wayside[] {
  if (f < 0) return [];
  return (run.map[f]?.[i]?.ways ?? []).filter((w) => w.to === j).sort((a, b) => b.ay - a.ay);
}

/** Score target of a level at a Progress step (before relics and curses). */
const baseTarget = (progress: number, elite: boolean) => Math.round(((35000 + progress * 6000) * (elite ? 1.3 : 1)) / 500) * 500;

/** The steps of the three seasons; the last step of each is its elite level, the only stop there, so every trail
 * leads through it. The fourth season (the Hollow Grove) is the boss. */
const SEASON_STEPS = [[0, 1, 2], [3, 4, 5], [6, 7, 8]];
const GATES = SEASON_STEPS.map((steps) => steps[steps.length - 1]);
const LAST_GATE = GATES[GATES.length - 1];

/** A new map: maps are drawn until one keeps the rule that every path through every season passes a Wayside Stop
 *  (nearly always the first or second; the last one drawn is taken in any case). */
export function makeMap(seed: number): MapNode[][] {
  let map: MapNode[][] = [];
  for (let k = 0; k < 40; k++) {
    map = drawMap(seed, k);
    if (uncoveredPaths(map) === 0) break;
  }
  return map;
}

/** how many paths through a season pass no Wayside Stop (0: the map keeps the rule) */
export function uncoveredPaths(map: MapNode[][]) {
  let n = 0;
  SEASON_STEPS.forEach((ss, si) => {
    const gate = ss[ss.length - 1], from = si === 0 ? 0 : GATES[si - 1];
    const walk = (f: number, i: number, hit: boolean): void => {
      if (f === gate) { if (!hit) n++; return; }
      const node = map[f][i];
      for (const j of node.next) walk(f + 1, j, hit || !!node.ways?.some((w) => w.to === j));
    };
    map[from].forEach((_, i) => walk(from, i, false));
  });
  return n;
}

function drawMap(seed: number, attempt: number): MapNode[][] {
  const rnd = mulberry32(seed + attempt * 104729);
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
  // the score targets climb as they did on the shorter map (until build 222): the last elite asks what it did then
  const levelNode = (f: number, elite = false): MapNode => ({ kind: elite ? 'elite' : 'stage', stage: pickLevel(f), next: [], target: baseTarget((f * 7) / LAST_GATE, elite) });
  for (let f = 0; f < PROGRESS_STEPS; f++) {
    if (f === PROGRESS_STEPS - 1) steps.push([{ kind: 'boss', stage: BOSS_LEVELS[Math.floor(rnd() * BOSS_LEVELS.length)].id, next: [], target: 0 }]);
    else if (GATES.includes(f)) steps.push([levelNode(f, true)]);
    else { const n = f === 0 ? 3 : 2 + Math.floor(rnd() * 2); steps.push(Array.from({ length: n }, () => levelNode(f))); }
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
  placeWaysides(steps, seed, rnd);
  return steps;
}

/** Wayside Stops: in each season a Wayside Shrine and a Wayside Shop beside trails picked at random; then more (mostly
 *  shops, two shrines a season at most) until every path through the season passes one. Now and then a trail gets
 *  the other kind beside its stop too. Never on the trails out of the camp. Before the boss: a shrine or a shop. A
 *  stop only stands where it keeps clear of the other trails, stops and labels. */
function placeWaysides(steps: MapNode[][], seed: number, rnd: () => number) {
  const P = wayPlacer(steps, seed);
  const placed: Pt[] = [];
  const key = (f: number, i: number, j: number) => `${f}:${i}>${j}`;
  const has = (f: number, i: number, j: number) => !!steps[f][i].ways?.some((w) => w.to === j);
  const put = (f: number, i: number, j: number, kind: WaysideKind, fixed?: { side: number; t: number }) => {
    const s = P.place(f, i, j, placed, fixed);
    if (!fixed && s.score < WAY_CLEAR) return false;
    const r = (v: number) => Math.round(v * 10) / 10;
    const w: Wayside = { to: j, kind, x: r(s.p.x), y: r(s.p.y), ax: r(s.anchor.x), ay: r(s.anchor.y) };
    if (fixed) w.or = true;
    (steps[f][i].ways ??= []).push(w);
    placed.push(s.p);
    return true;
  };
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  SEASON_STEPS.forEach((ss, si) => {
    const gate = ss[ss.length - 1], from = si === 0 ? 0 : GATES[si - 1];
    const edges: [number, number, number][] = [];
    for (let f = from; f < gate; f++) steps[f].forEach((n, i) => n.next.forEach((j) => edges.push([f, i, j])));
    // every path through the season, as the trails it uses
    const paths: string[][] = [];
    const walk = (f: number, i: number, acc: string[]) => { if (f === gate) { paths.push(acc); return; } for (const j of steps[f][i].next) walk(f + 1, j, [...acc, key(f, i, j)]); };
    steps[from].forEach((_, i) => walk(from, i, []));
    const covered = (p: string[]) => p.some((k) => edges.some((e) => key(...e) === k && has(...e)));
    const shrines = () => edges.reduce((n, [f, i, j]) => n + (steps[f][i].ways?.filter((w) => w.to === j && w.kind === 'shrine').length ?? 0), 0);
    const freeEdges = () => edges.filter((e) => !has(...e) && P.place(e[0], e[1], e[2], placed).score >= WAY_CLEAR);
    for (const kind of ['shrine', 'shop'] as const) { const fe = freeEdges(); if (fe.length) { const e = pick(fe); put(e[0], e[1], e[2], kind); } }
    for (let guard = 0; guard < 20; guard++) {
      const open = paths.filter((p) => !covered(p));
      if (!open.length) break;
      // the trail that most open paths share (ties: by chance)
      const score = (e: [number, number, number]) => open.filter((p) => p.includes(key(...e))).length;
      const cand = freeEdges().filter((e) => score(e) > 0);
      if (!cand.length) break; // no trail of the open paths has room: this map is drawn again
      const top = Math.max(...cand.map(score)), e = pick(cand.filter((x) => score(x) === top));
      put(e[0], e[1], e[2], shrines() < 2 && rnd() < 0.3 ? 'shrine' : 'shop');
    }
    // now and then a trail with two: its stop gets the other kind beside it
    for (const [f, i, j] of edges) {
      const on = steps[f][i].ways?.filter((w) => w.to === j) ?? [];
      if (on.length !== 1 || rnd() >= 0.12) continue;
      put(f, i, j, on[0].kind === 'shop' ? 'shrine' : 'shop');
    }
  });
  // before the boss: a Wayside Shrine on the left, a Wayside Shop on the right, the player stops at one of them
  put(LAST_GATE, 0, 0, 'shrine', { side: -1, t: 0.5 });
  put(LAST_GATE, 0, 0, 'shop', { side: 1, t: 0.5 });
}

// ---------------- rivals on the way (since build 267, only in a run played alone) ----------------
/** the balls each player has in a match */
export const RIVAL_BALLS = 3;
/** By the rival's strength (Easy, Medium, Hard; see `rivalStrength`): the stake in balls, and the chance of a Legendary in
 *  the relic choice after a win. The stronger the rival, the more there is to lose and to win. */
const RIVAL_STAKES = [3, 4, 5], RIVAL_LEGENDS = [0.2, 0.3, 0.4];
export const rivalStake = (strength: number) => RIVAL_STAKES[strength] ?? RIVAL_STAKES[0];
export const rivalLegend = (strength: number) => RIVAL_LEGENDS[strength] ?? RIVAL_LEGENDS[0];
/** the balls a player must own to be asked: the stake and two more */
export const rivalNeeds = (strength: number) => rivalStake(strength) + 2;
/** the relic choice after a match won: Rare or better, one Legendary with `rivalLegend`; its draws have salts of their own */
export const RIVAL_LEGEND_SALT = 2, RIVAL_SALT = 21;
/** the chance of an ambush on a trail without a Wayside Stop (at most one in a run) */
const AMBUSH_CHANCE = 0.1;
/** the player can be asked for a match on the way to step `f`: enough balls for the stake, and a relic to lose */
export const rivalReady = (run: RunState, f: number) => run.balls >= rivalNeeds(rivalStrength(f)) && run.relics.some((id) => relicById(id));
/** How strong a rival is on the way to step `f`: Easy, Medium, Hard by season (index of STRENGTHS in rivals.ts). */
export const rivalStrength = (f: number) => Math.min(2, Math.max(0, SEASON_STEPS.findIndex((ss) => ss.includes(f))));
/** `RunState.match.strength` keeps the scale of builds 267 and 268 (0 to 4, their Seedling to Ancient): Easy, Medium and
 *  Hard are stored as 2, 3 and 4, so a match saved by either build is read right by the other. */
export const storeStrength = (i: number) => i + 2;
export const readStrength = (n: unknown) => (typeof n === 'number' ? Math.min(2, Math.max(0, Math.floor(n) - 2)) : 0);
/** with a Mastery Tier the rival has a ball more than the player */
export const rivalBalls = (run: RunState) => RIVAL_BALLS + (tierIndex(run.mastery) >= 0 ? 1 : 0);
/** One rival beside a trail in each season, where there is room (never on a trail with another Wayside Stop). Drawn with
 *  dice of their own after the map is made, so the map itself is the same as before. */
export function placeRivals(map: MapNode[][], seed: number, own: readonly string[]) {
  const rnd = mulberry32((seed ^ 0x51a7) >>> 0), P = wayPlacer(map, seed);
  const placed: Pt[] = map.flat().flatMap((n) => (n.ways ?? []).map((w) => ({ x: w.x, y: w.y })));
  const heroes = HEROES.map((x) => x.id).filter((id) => !own.includes(id));
  SEASON_STEPS.forEach((ss, si) => {
    const gate = ss[ss.length - 1], spots: { f: number; i: number; j: number; s: ReturnType<typeof P.place> }[] = [];
    for (let f = si === 0 ? 0 : GATES[si - 1]; f < gate; f++) map[f].forEach((n, i) => n.next.forEach((j) => {
      if (n.ways?.some((w) => w.to === j)) return;
      const s = P.place(f, i, j, placed);
      if (s.score >= WAY_CLEAR) spots.push({ f, i, j, s });
    }));
    const hero = heroes.splice(Math.floor(rnd() * heroes.length), 1)[0], at = spots[Math.floor(rnd() * spots.length)];
    if (!at || !hero) return;
    const r = (v: number) => Math.round(v * 10) / 10;
    (map[at.f][at.i].ways ??= []).push({ to: at.j, kind: 'rival', hero, x: r(at.s.p.x), y: r(at.s.p.y), ax: r(at.s.anchor.x), ay: r(at.s.anchor.y) });
    placed.push(at.s.p);
  });
}
/** a trail's key, for the ambush on it */
export const trailKey = (f: number, i: number, j: number) => `${f}:${i}>${j}`;
/** The rival who steps onto the trail from the player's stop to stop `j`, or null. The roll belongs to the trail, so it
 *  comes out the same however often it is asked. */
export function ambushOn(run: RunState, j: number): string | null {
  if (run.ambush || run.progress < 0 || !rivalReady(run, run.progress + 1) || waysOn(run, run.progress, run.node, j).length) return null;
  const rnd = mulberry32((run.seed ^ 0x3c6e) + run.progress * 977 + run.node * 131 + j * 17);
  if (rnd() >= AMBUSH_CHANCE) return null;
  const heroes = HEROES.map((x) => x.id).filter((id) => id !== run.hero && id !== run.hero2);
  return heroes[Math.floor(rnd() * heroes.length)];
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
  pending?: { kind: 'relic'; choices: string[]; rare: boolean; picks?: number; hold?: boolean; /** won from a rival */ rival?: boolean } | { kind: 'keepsake'; choices: string[]; picks?: number };
  /** the shop the player stands in */
  shop?: { relics: string[]; sold: string[]; balls: number; seed?: boolean };
  /** Wayside Stops met on the way (since build 223), by wayKey: 1 stopped at, 0 walked past */
  ways?: Record<string, 0 | 1>;
  /** on the trail to stop `i` of step `f`, where Wayside Stops wait (the walk goes on from the last one met) */
  trail?: { f: number; i: number };
  /** the Wayside Stop the player stands at (its wayKey): its shop (`shop`) or shrine */
  stop?: string;
  /** the match against a rival not settled yet (since build 267; its stake is paid): the rival, how strong (see
   *  storeStrength), the level; `lost`: the relic is still to be given up */
  match?: { hero: string; strength: number; level: number; lost?: boolean };
  /** the trail of this run's one ambush (trailKey) */
  ambush?: string;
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
export function newRun(b: WildBook, hero: string, hero2?: string, seed = runSeed(), alone = true): RunState {
  const masteryTier = tierIndex(b.mastery), tierOn = masteryTier >= 0 && masteryOpen(b, masteryTier);
  // the run's start: its skills and (since build 234, Mastery I's balls fewer) its Mastery Tiers; never below 1 ball
  const fx = bookFx(b), rw = new RunRewards([...skillSources(b.tree), ...(tierOn ? MASTERY_TIERS.slice(0, masteryTier + 1) : [])]);
  const balls = Math.max(1, START_BALLS + rw.balls('runStart').n);
  const run: RunState = {
    seed, hero, map: makeMap(seed), progress: -1, node: -1, balls, coins: rw.coins('runStart').n,
    relics: [], curses: [], rerolls: fx.n('rerolls'), secondWind: rw.has('levelLost'),
    score: 0, stages: 0, elites: 0, log: [],
    skills: [...b.tree], mastery: tierOn ? masteryTier + 1 : 0, path: [], shards: 0, ash: fx.has('ashCharm'),
  };
  if (hero2) run.hero2 = hero2;
  if (alone) placeRivals(run.map, seed, [hero, hero2 ?? '']);
  if (fx.n('startRelic') > 0) run.pending = { kind: 'keepsake', choices: relicChoices(run, fx.n('startRelic'), false, 1) };
  return run;
}

/** The nodes the player can go to next. */
export function reachable(run: RunState): number[] {
  if (run.progress < 0) return run.map[0].map((_, i) => i);
  return run.map[run.progress]?.[run.node]?.next ?? [];
}

/** One relic's or skill's part of a co-op level's field (see FIELD_PARTS): `id` names the relic family or the skill, so
 *  that the same one of both players counts once (the higher tier). */
export interface FieldSource { id: string; tier: number; part: FieldPart }
/** What this run's skills and relics (each relic family's highest tier) put on the field of a level played together,
 *  for this player's hero (a green peg instead of a charge only for heroes whose power goes off at once) and its rest
 *  at a shrine (Warm Hands). Mastery is not part of it: the shared field has the run's tier already. */
export function fieldSources(run: RunState, node?: MapNode): FieldSource[] {
  const power = heroById(run.hero).power, at = { charged: charged(power), elite: node?.kind === 'elite' };
  const out: FieldSource[] = [];
  const add = (id: string, tier: number, effects: readonly Effect[]) => {
    const m = fullMods();
    for (const e of effects) {
      applyEffect(m, e, at);
      if (run.warm && e.key === 'reward' && e.when === 'rest' && e.give === 'charges') levelStartGift(m, e, at);
    }
    const part = fieldPart(m);
    if (Object.keys(part).length) out.push({ id, tier, part });
  };
  for (const s of skillSources(run.skills ?? [])) add(`skill:${(s as Skill).id}`, 1, s.effects);
  for (const r of activeRelics(run)) add(`relic:${r.family ?? r.id}`, r.tier ?? 1, relicEffects(r, power));
  return out;
}
/** What this run's curses do to the field of a level played together: they count on this player's own turns only
 *  (the bucket's speed factor, crystal shields; see Game.startDuel). */
export function curseField(run: RunState): SideCurse {
  const m = fullMods();
  for (const id of run.curses ?? []) curseById(id)?.mod?.(m);
  return { ...(m.bucketSpeed !== 1 ? { bucketSpeed: m.bucketSpeed } : {}), ...(m.shieldExtra > 0 ? { shieldExtra: m.shieldExtra } : {}) };
}
/** Both players' field parts as one list: the same relic family or skill once (the higher tier), different ones each. */
export function mergeFieldSources(...lists: FieldSource[][]): FieldSource[] {
  const out: FieldSource[] = [];
  for (const s of lists.flat()) {
    const i = out.findIndex((o) => o.id === s.id);
    if (i < 0) out.push(s); else if (s.tier > out[i].tier) out[i] = s;
  }
  return out;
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
/** the shrine's Legendary roll has a salt of its own (relicChoices' `legendSalt`): a Wayside Shrine stands at the level
 *  just cleared (same Progress step and stop), so with the level's salt it would reuse that level's roll (since build 227) */
export const SHRINE_LEGEND_SALT = 1;
/** each rarity's share of the cards (since build 266 per rarity, however many relics it holds; before, per relic):
 *  a normal choice (and shops) draws Common and Uncommon, a rare one (elites, the shrine) Rare and Epic only (and the others only once those run out); Legendary only from the 5 % roll */
const WEIGHT = RELIC_SETTINGS.weights.normal, RARE_WEIGHT = RELIC_SETTINGS.weights.rare;

/** Relics to choose from: ones the run does not have yet and that help its hero; `rare` draws Rare or better.
 *  `legend`: the chance that one of them is Legendary (a cleared level's choice 3 %, a shrine's 10 %, else 0). That
 *  roll depends on the stop and `legendSalt` alone (not on `salt`), so a reroll keeps it; the shrine passes
 *  SHRINE_LEGEND_SALT, so its roll is not the one of the level it stands at. */
export function relicChoices(run: RunState, n: number, rare: boolean, salt: number, legend = 0, exclude: readonly string[] = [], legendSalt = 0) {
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
    const lr = mulberry32(run.seed + run.progress * 977 + run.node * 131 + 4243 + legendSalt * 6007);
    const legends = open.filter((r) => r.rarity === 5);
    if (lr() < legend && legends.length) out.push(legends[Math.floor(lr() * legends.length)].id);
  }
  const draw = (pool: Relic[], weight: number[]) => {
    while (out.length < n && pool.length) {
      // first the rarity, by its weight, among those with a relic left; then any relic of it
      const there = [1, 2, 3, 4, 5].filter((k) => pool.some((r) => r.rarity === k)), drawn = there.filter((k) => weight[k] > 0);
      let rarity = there[0]; // only rarities of weight 0 left: the lowest, so a choice is never short of cards
      if (drawn.length) {
        let x = rnd() * drawn.reduce((a, k) => a + weight[k], 0), i = 0;
        while (i < drawn.length - 1 && x >= weight[drawn[i]]) x -= weight[drawn[i++]];
        rarity = drawn[i];
      }
      const same = pool.filter((r) => r.rarity === rarity), id = same[Math.floor(rnd() * same.length)].id;
      pool.splice(pool.findIndex((r) => r.id === id), 1);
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
