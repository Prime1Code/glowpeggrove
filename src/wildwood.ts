// Wildwood Run: a roguelike trek through the grove. A map of nodes (stages, elite stages, shops, springs,
// shrines), a boss at the end. Balls are your life and carry from stage to stage; each stage has a score target.
// Relics bend the rules in your favour, curses against you; coins buy things in shops. Seeds of Light, earned on
// every run, grow a small skill tree that only this mode uses.

import { STAGES } from './stages';
import { BOSS_STAGES } from './bosses';
import { HEROES, heroById, type PowerId } from './heroes';
import { CHARGED_POWERS } from './game/Game';
import { mods as fullMods, type Mods, type PegColor } from './game/mods';
import { saveProfile, type SaveSlot } from './storage';
import RELIC_DATA from './data/relics.json';
import SKILL_DATA from './data/skills.json';

// ---------------- relics and curses ----------------
// The relics live in src/data/relics.json (the relic editor's format, version 2): each one a list of effects. A
// family's tiers (I to V) replace each other: a run counts only its highest tier of a family and is offered only higher
// ones. Relics that are gone from the data stay below as retired ones, so runs that carry them keep them.
export interface RelicEffect {
  key: string;
  /** a peg kind ('any': every peg) */
  color?: string;
  n?: number;
  mult?: number;
  /** percent */
  pct?: number;
  at?: number;
  balls?: number;
  every?: number;
  same?: boolean;
  /** relicPicks: which won stages it counts on */
  stage?: boolean; elite?: boolean; boss?: boolean;
  points?: number;
}
export interface RelicAvail {
  /** offered in runs without a Mastery level */
  normal: boolean;
  /** offered in runs on these Mastery levels (1 to 5) */
  mastery: number[];
  /** the chance (percent) that it is in the draw at all, each time relics are offered */
  chance: number;
}
export interface Relic {
  id: string;
  name: string;
  desc: string;
  /** 1 Common, 2 Uncommon, 3 Rare, 4 Epic, 5 Legendary (legendary relics come only from the Legendary roll) */
  rarity: 1 | 2 | 3 | 4 | 5;
  glyph: string;
  /** tiers of one relic share a family; a higher tier replaces a lower one */
  family?: string;
  tier?: number;
  effects?: RelicEffect[];
  avail?: RelicAvail;
  /** only offered when it helps this hero */
  fits?: (power: PowerId) => boolean;
  /** no longer offered; runs that already carry it keep it, and it keeps working there */
  retired?: boolean;
  /** retired relics' own rule changes */
  mod?: (m: Mods) => void;
}
const charged = (p: PowerId) => CHARGED_POWERS.includes(p);
/** who a relic is for: heroes with charges ('charged'), or one power by its id ('vine' is the old name of Vine Chain) */
const fitsOf = (f: string) => (f === 'charged' ? charged : (p: PowerId) => p === (f === 'vine' ? 'vinechain' : f));
const PEG_KINDS = ['blue', 'orange', 'green', 'purple', 'gold', 'bomb', 'ice', 'portal', 'red'];

/** Peg kinds that a relic adds on every stage, and the mod that counts them. */
const STAGE_PEGS: Record<string, 'extraOrange' | 'extraGreen' | 'gold' | 'bomb' | 'ice' | 'portal'> =
  { orange: 'extraOrange', green: 'extraGreen', gold: 'gold', bomb: 'bomb', ice: 'ice', portal: 'portal' };
/** One effect's rule change. Run-wide effects (shopMult, targetMult, ballsPerStage) are read by the run itself. */
export function applyEffect(m: Mods, e: RelicEffect) {
  const n = e.n ?? 0, mult = e.mult ?? 1, pct = e.pct ?? 0, c = e.color ?? 'any';
  switch (e.key) {
    case 'stagePegs':
      if (STAGE_PEGS[c]) m[STAGE_PEGS[c]] += n;
      else if (PEG_KINDS.includes(c)) { const k = c as PegColor; m.stagePegs[k] = (m.stagePegs[k] ?? 0) + n; }
      break;
    case 'shotPegs':
      if (c === 'purple') m.extraPurple += n;
      else if (PEG_KINDS.includes(c)) { const k = c as PegColor; m.shotPegs[k] = (m.shotPegs[k] ?? 0) + n; }
      break;
    case 'colorMult': { const k = c as keyof Mods['colorMult']; m.colorMult[k] = (m.colorMult[k] ?? 1) * mult; break; }
    case 'respawn':
      if (PEG_KINDS.includes(c))
        m.respawn.push({ color: c as PegColor, chance: pct / 100, every: Math.max(1, e.every ?? 1), same: !!e.same });
      break;
    case 'split': m.split.push({ color: c as Mods['split'][number]['color'], at: Math.max(1, e.at ?? 1), balls: e.balls ?? 1 }); break;
    case 'chargeOnHit': m.chargeOnHit.push({ color: c as PegColor | 'any', n }); break;
    case 'twinBalls': m.twinBalls.push({ color: c as PegColor | 'any', n }); break;
    case 'starfallOrange': m.starfallOrange += n; break;
    case 'arrowDirs': m.arrowDirs += n; break;
    case 'shadowRepeat': m.shadowRepeat += n; break;
    case 'redRemoveBad': m.redRemoveBad += n; break;
    case 'chargePoints': m.chargePoints = e.points ?? m.chargePoints; break;
    case 'bucketCharge': m.bucketCharge += n; break;
    case 'startCharges': m.startCharges += n; break;
    case 'bossDmg': m.bossDmg += n; break;
    case 'vineExtra': m.vineExtra += n; break;
    case 'goldCoins': m.goldCoins += n; break;
    case 'bucketSpeed': m.bucketSpeed *= mult; break;
    case 'gravity': m.gravity *= mult; break;
    case 'bucketScale': m.bucketScale *= mult; break;
    case 'shotBonus': m.shotBonus += pct / 100; break;
    case 'brittle': m.brittle = true; break;
    case 'lastSplit': m.lastSplit = true; break;
    case 'echo': m.echo = true; m.echoPoints = e.points ?? 5000; break;
    case 'noCoin': m.noCoin = true; break;
    // a sure win needs no random number (as the Four-Leaf Clover always did)
    case 'coinLuck': if (pct >= 100) m.luckyCoin = true; else m.coinLuck = 1 - (1 - m.coinLuck) * (1 - pct / 100); break;
  }
}

type RelicJson = Omit<Relic, 'fits' | 'rarity'> & { rarity: number; fits?: string };
export const RELIC_SETTINGS = RELIC_DATA.settings as { weights: { normal: number[]; rare: number[] }; prices: number[]; legend: { stage: number; shrine: number } };
export const RELICS: Relic[] = [
  ...(RELIC_DATA.relics as RelicJson[]).map((r): Relic => ({
    ...r, rarity: Math.min(5, Math.max(1, r.rarity)) as Relic['rarity'], fits: r.fits ? fitsOf(r.fits) : undefined,
  })),
  // retired: runs that carry them keep them
  { id: 'frostbite', name: 'Frostbite Charm', desc: 'Three ice pegs on every stage (two hits, 300 points).', rarity: 1, glyph: '❄', mod: (m) => { m.ice += 3; }, retired: true },
  { id: 'goldbucket', name: 'Golden Bucket', desc: 'The bucket is 40% wider.', rarity: 4, glyph: '🪣', mod: (m) => { m.bucketScale *= 1.4; }, retired: true },
  { id: 'emberheart', name: 'Ember Heart', desc: 'Every 5th ball is an Emberball.', rarity: 3, glyph: '🔥', mod: (m) => { m.emberEvery = 5; }, retired: true },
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
/** The relics that count in a run: of each family only the highest tier (unknown ids are left out). */
export function activeRelics(run: RunState): Relic[] {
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
/** A run's run-wide effects (relics, skills, Mastery): shop prices and score targets times these, balls after every cleared stage. */
export function relicRun(run: RunState) {
  const fx = runFx(run);
  return { shop: fx.mult('shopMult'), target: fx.mult('targetMult'), balls: fx.n('ballsPerStage') };
}
/** The run takes a relic: a higher tier replaces the lower ones of its family. */
export function gainRelic(run: RunState, id: string) {
  const r = relicById(id);
  if (r?.family) {
    // a higher tier already there: nothing changes
    if (run.relics.some((x) => { const o = relicById(x); return o?.family === r.family && (o.tier ?? 1) >= (r.tier ?? 1); })) return;
    run.relics = run.relics.filter((x) => relicById(x)?.family !== r.family);
  }
  run.relics.push(id);
}
export const curseById = (id: string) => CURSES.find((c) => c.id === id)!;

// ---------------- meta tree ----------------
// Four branches of eight skills grow from the Heartwood: two steps, a fork, a joint (either side of the fork
// leads to it), a second fork and a crown (again either side). Mastery levels I–V sit in their own row above the tree:
// optional, harder runs for more Seeds. Skills, branches and Mastery levels live in src/data/skills.json (the skill
// editor's format): each a list of effects, the same blocks as the relics' (see runFx).
export interface Skill {
  id: string; name: string; desc: string;
  /** Seeds of Light */
  cost: number;
  /** its place in the tree: branch 0–3, slot 0–7 */
  branch: number; slot: number;
  /** the skills it grows from: all of them, or (any) one of them */
  needs: string[]; any?: boolean;
  /** works during a run: lit on the map it joins the run at once (the others count from the next run on) */
  now?: boolean;
  effects: RelicEffect[];
}
export interface Branch { name: string; theme: string; peg: 'blue' | 'purple' | 'gold' | 'green'; hex: string; icon: string }
export const BRANCHES = SKILL_DATA.branches as Branch[];
export const SKILLS = SKILL_DATA.skills as Skill[];
export const skillById = (id: string) => SKILLS.find((s) => s.id === id);

export interface MasteryLevel { name: string; title: string; desc: string; bonus: number; effects: RelicEffect[] }
export const MASTERY = SKILL_DATA.mastery as MasteryLevel[];

/** A list of effects read as numbers: n sums counts (or percents), mult multiplies factors, has: any of the key. */
export function fxOf(effects: RelicEffect[]) {
  return {
    n: (k: string) => effects.reduce((a, e) => a + (e.key === k ? e.n ?? e.pct ?? 0 : 0), 0),
    mult: (k: string) => effects.reduce((a, e) => a * (e.key === k ? e.mult ?? 1 : 1), 1),
    has: (k: string) => effects.some((e) => e.key === k),
  };
}
const skillEffects = (ids: string[]) => ids.flatMap((id) => skillById(id)?.effects ?? []);
/** The book's skills (what a new run starts with). */
export const bookFx = (b: WildBook) => fxOf(skillEffects(b.tree));
/** Everything a run carries: its skills, its relics (the highest tier of each) and its Mastery levels. */
export function runEffects(run: RunState): RelicEffect[] {
  return [...skillEffects(run.skills ?? []), ...activeRelics(run).flatMap((r) => r.effects ?? []),
    ...MASTERY.slice(0, (run.mastery ?? -1) + 1).flatMap((m) => m.effects ?? [])];
}
export const runFx = (run: RunState) => fxOf(runEffects(run));
/** Relics to take after a won stage of this kind: one, plus Twin Treasure on elites, plus every relicPicks effect that
 *  counts on this kind of stage (normal stage, elite or boss). */
export function stagePicks(run: RunState, kind: string): number {
  const fx = runEffects(run);
  const extra = fx.reduce((a, e) => a + (e.key === 'relicPicks' && (kind === 'elite' ? e.elite : kind === 'boss' ? e.boss : e.stage) ? e.n ?? 0 : 0), 0);
  return Math.max(1, 1 + (kind === 'elite' ? fxOf(fx).n('elitePicks') : 0) + extra);
}
/** The name of the first skill or relic of a run with this effect (for the lines after a stage). */
export function fxName(run: RunState, key: string, fallback: string) {
  const has = (l?: RelicEffect[]) => !!l?.some((e) => e.key === key);
  return (run.skills ?? []).map(skillById).find((x) => has(x?.effects))?.name ?? activeRelics(run).find((x) => has(x.effects))?.name ?? fallback;
}
/** Mastery level i can be chosen once the boss has fallen (Mastery I) or a run was won on the level below it. */
export const masteryOpen = (b: WildBook, i: number) => (i === 0 ? b.wins > 0 : (b.masteryWon ?? -1) >= i - 1);

// ---------------- the map ----------------
export type NodeKind = 'stage' | 'elite' | 'shop' | 'spring' | 'shrine' | 'boss';
export interface MapNode { kind: NodeKind; stage: number; next: number[]; target: number }
export const PROGRESS_STEPS = 10; // Progress steps: three seasons, a rest and the boss
export const NODE_INFO: Record<NodeKind, { name: string; glyph: string; desc: string }> = {
  stage: { name: 'Stage', glyph: '⚑', desc: 'Reach the score target. Then pick a relic.' },
  elite: { name: 'Elite Stage', glyph: '☠', desc: 'The season\'s gate: every trail leads through it. A higher target and shielded pegs; a rare relic, extra coins and a Seed of Light.' },
  shop: { name: 'Shop', glyph: '⚖', desc: 'Spend coins on relics, balls or cleansing.' },
  // springs and shrines are one stop since build 133: older runs keep 'spring' nodes, which open the same shrine
  spring: { name: 'Shrine', glyph: '⛩', desc: 'One thing per visit: rest for balls, wash away a curse, offer 4 balls for a rare relic, or accept a curse for a rare relic and 30 coins.' },
  shrine: { name: 'Shrine', glyph: '⛩', desc: 'One thing per visit: rest for balls, wash away a curse, offer 4 balls for a rare relic, or accept a curse for a rare relic and 30 coins.' },
  boss: { name: 'Boss', glyph: '♛', desc: 'Defeat the boss to win the run.' },
};

function rngOf(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Score target of a stage at a Progress step (before relics and curses). */
const baseTarget = (progress: number, elite: boolean) => Math.round(((35000 + progress * 6000) * (elite ? 1.3 : 1)) / 500) * 500;

/** The steps of the three seasons with stages; the last step of each is its elite stage, the only stop there, so
 * every trail leads through it. The fourth season (the Hollow Grove) is a rest (a shrine and a shop) and the boss. */
export const SEASON_STEPS = [[0, 1, 2], [3, 4, 5], [6, 7]];
export const GATES = SEASON_STEPS.map((fl) => fl[fl.length - 1]);

export function makeMap(seed: number): MapNode[][] {
  const rnd = rngOf(seed);
  const steps: MapNode[][] = [];
  const used: number[] = [];
  const pickStage = (progress: number) => {
    // early steps draw from the gentler stages, later ones from the whole grove
    const hi = Math.min(STAGES.length, 6 + progress * 2);
    let pick = Math.floor(rnd() * hi);
    for (let k = 0; k < 6 && used.includes(pick); k++) pick = Math.floor(rnd() * hi);
    used.push(pick);
    return pick;
  };
  const stageNode = (f: number, elite = false): MapNode => ({ kind: elite ? 'elite' : 'stage', stage: pickStage(f), next: [], target: baseTarget(f, elite) });
  // each season has one step of stages only, so every trail plays at least one stage before the season's elite:
  // the first step, one of the second season's two, and the third season's only one
  const mustAt = SEASON_STEPS.map((fl) => { const ok = fl.filter((f) => !GATES.includes(f)); return fl[0] === 0 ? 0 : ok[Math.floor(rnd() * ok.length)]; });
  // each season: one shrine between its start and its elite, on a step that is not the season's stage-only one; where
  // the season has no such step (the third), the shrine waits at the rest before the boss
  const shrineAt = SEASON_STEPS.map((fl) => { const ok = fl.filter((f) => f > 0 && !GATES.includes(f) && !mustAt.includes(f)); return ok.length ? ok[Math.floor(rnd() * ok.length)] : PROGRESS_STEPS - 2; });
  for (let f = 0; f < PROGRESS_STEPS; f++) {
    let row: MapNode[];
    if (f === PROGRESS_STEPS - 1) row = [{ kind: 'boss', stage: BOSS_STAGES[Math.floor(rnd() * BOSS_STAGES.length)].id, next: [], target: 0 }];
    else if (GATES.includes(f)) row = [stageNode(f, true)];
    // the rest before the boss: a shop, and the third season's shrine joins it (below)
    else if (f === PROGRESS_STEPS - 2) row = [{ kind: 'shop', stage: -1, next: [], target: 0 }];
    else {
      const must = mustAt.includes(f);
      const n = f === 0 ? 3 : 2 + Math.floor(rnd() * 2);
      row = [];
      for (let i = 0; i < n; i++) {
        const r = rnd();
        // stages mostly, now and then a shop or a shrine; every row keeps at least one stage
        // (one shrine per step at most: where the season's shrine stands, or one is there already, a shop instead)
        // (and one shop per step at most: a second one beside it offers nothing new, a stage instead)
        const shrine = r >= 0.82 && !shrineAt.includes(f) && !row.some((x) => x.kind === 'shrine');
        const shop = !shrine && !row.some((x) => x.kind === 'shop');
        row.push(must || r < 0.62 || (!shrine && !shop) ? stageNode(f) : { kind: shrine ? 'shrine' : 'shop', stage: -1, next: [], target: 0 });
      }
      if (!row.some((x) => x.kind === 'stage')) row[0] = stageNode(f);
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
  /** score of every stage played, summed */
  score: number;
  stages: number;
  elites: number;
  /** a stage is being played (resuming from the menu restarts it) */
  playing?: boolean;
  /** a reward still to be chosen (co-op `hold`: the choice is drawn once the partner's is known, so the two differ) */
  pending?: { kind: 'relic'; choices: string[]; rare: boolean; picks?: number; hold?: boolean } | { kind: 'keepsake'; choices: string[]; picks?: number };
  /** the shop the player stands in */
  shop?: { relics: string[]; sold: string[]; balls: number; seed?: boolean };
  /** the results of the last stage, shown once */
  log: string[];
  /** the skills and the mastery level (index, -1 none) the run started with */
  skills?: string[];
  mastery?: number;
  /** node index walked on each Progress step */
  path?: number[];
  /** Twin Souls: the other hero */
  hero2?: string;
  /** Purple Prize shards, Ash Charm still unused, Warm Hands waiting for the next stage */
  shards?: number;
  ash?: boolean;
  warm?: boolean;
  /** Seeds of Light already gained on the way (elite and boss wins, bought in shops); they are in the book at once */
  found?: number;
  /** every stage played on this run (since build 136), by Progress step: its score and the game's numbers */
  results?: Record<string, StageRecord>;
}
/** What a played stage left behind: shown on the map (score) and in the stop's dialog (all of it). */
export interface StageRecord {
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
  /** the mastery level chosen for new runs (-1 none) and the highest one a run was won on */
  mastery?: number; masteryWon?: number;
  /** every relic once owned in a run (the Relic Collection); optional, so older saves without it simply start empty */
  found?: string[];
  /** a Wildwood co-op run with a friend (since build 144; optional, older builds keep it untouched) */
  coopRun?: CoopRun }
/** A co-op run: this player's own run, shared map and seed with the partner's. */
export interface CoopRun {
  /** the run's id, the same on both devices (a new room with the same friend continues it) */
  id: string;
  /** the partner's name (shown only) */
  partner: string;
  /** this player's own run */
  run: RunState;
  /** this player's outcome of every Progress step so far (true: won, a shop or shrine, or saved) */
  ok: boolean[];
  /** the relics this player was offered after the last joint stage (the partner's must differ) */
  ch?: { f: number; choices: string[] };
}
/** The co-op run's own run, when the book holds a readable one. */
export const coopRunOf = (b: WildBook): RunState | null => {
  const c = b.coopRun as CoopRun | undefined;
  return c && typeof c === 'object' && typeof c.id === 'string' && Array.isArray(c.ok) && c.run && typeof c.run === 'object' && Array.isArray(c.run.relics) && Array.isArray(c.run.map) ? c.run : null;
};
// each profile keeps its book in its own save
/** Seeds of Light a new grower starts with: enough for two first skills (3 + 4), never more. */
export const START_SEEDS = 7;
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
export const runHas = (run: RunState, id: string) => (run.skills ?? []).includes(id);
/** Skills that work during a run (in stages, shops, springs, shrines and rewards): lit on the map, they join the run
 *  at once. The others give something when a run starts (balls, coins, rerolls, a relic, Twin Souls' second hero, a
 *  once-per-run effect), so lit on the way they count from the next run on. Before a run starts every skill counts. */
export const skillNow = (id: string) => !!skillById(id)?.now;
/** A skill lit on the map: it joins the run in progress if it works during a run. */
export function litOnTheWay(run: RunState, id: string) {
  if (skillNow(id) && !runHas(run, id)) (run.skills ??= []).push(id);
}
/** Mastery level i is part of this run (each level includes those below it). */
export const runMastery = (run: RunState, i: number) => (run.mastery ?? -1) >= i;
/** Balls resting at a shrine gives. */
export const springBalls = (run: RunState) => Math.max(1, 5 + runFx(run).n('restBalls'));
/** Relics a reward shows. */
export const choiceCount = (run: RunState) => 3 + runFx(run).n('choiceExtra');

export const START_BALLS = 15;
/** A fresh run's seed: the browser's own random source (where it has one), mixed with Math.random and the clock, so two
 *  runs never share a map or relic draws by chance of one weak source. Still a number below 1e9, as stored before. */
export function runSeed() {
  let x = Math.floor(Math.random() * 1e9) ^ (Date.now() % 1e9);
  try { x ^= crypto.getRandomValues(new Uint32Array(1))[0]; } catch { /* no crypto: Math.random and the clock alone */ }
  return Math.abs(x) % 1e9;
}
export function newRun(b: WildBook, hero: string, hero2?: string, seed = runSeed()): RunState {
  const fx = bookFx(b);
  const balls = START_BALLS + fx.n('startBalls');
  const mastery = b.mastery ?? -1;
  const run: RunState = {
    seed, hero, map: makeMap(seed), progress: -1, node: -1, balls, coins: fx.n('startCoins'),
    relics: [], curses: [], rerolls: fx.n('rerolls'), secondWind: fx.has('secondWind'),
    score: 0, stages: 0, elites: 0, log: [],
    skills: [...b.tree], mastery: mastery >= 0 && masteryOpen(b, mastery) ? mastery : -1, path: [], shards: 0, ash: fx.has('ashCharm'),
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

/** The run's rule changes: every relic and curse together (plus a stage kind's own). */
export function runMods(run: RunState, node?: MapNode): Partial<Mods> {
  const m = fullMods();
  // retired relics' own changes, then every effect of the run's relics, skills and Mastery levels
  for (const r of activeRelics(run)) r.mod?.(m);
  for (const e of runEffects(run)) applyEffect(m, e);
  for (const id of run.curses) curseById(id)?.mod?.(m);
  const fx = runFx(run);
  const shields = fx.mult('eliteShields');
  if (node?.kind === 'elite') { m.shieldExtra += 5 * shields; m.ice += 2 * shields; }
  // a power charge on every stage (heroes whose power goes off at once: a green peg more); Warm Hands: the next one
  const ups = fx.n('powerUp') + (run.warm ? Math.max(1, fx.n('warmHands')) : 0);
  if (charged(heroById(run.hero).power)) m.startCharges += ups; else m.extraGreen += ups;
  // the boss's own (Mastery V)
  if (node?.kind === 'boss') { m.bossHp *= fx.mult('bossHp'); if (fx.n('bossEvery') > 0) m.bossEvery = fx.n('bossEvery'); }
  if (node && node.target) m.target = stageTarget(run, node);
  // stages and elites: a quarter more pegs than the Hero Trail stage they use (the boss maps have their own)
  if (node?.kind === 'stage' || node?.kind === 'elite') m.morePegs = 0.25;
  return m;
}
export function stageTarget(run: RunState, node: MapNode) {
  let t = node.target;
  t *= relicRun(run).target;
  if (run.curses.includes('greedy')) t *= 1.2;
  return Math.round(t / 500) * 500;
}

/** the chance that a relic choice holds a Legendary relic: after a cleared stage, and at a shrine */
export const LEGEND_CHANCE = RELIC_SETTINGS.legend.stage / 100, SHRINE_LEGEND_CHANCE = RELIC_SETTINGS.legend.shrine / 100;
/** how often a rarity is drawn: a normal choice (and shops) leans to the common ones, a rare one (elites, the shrine)
 *  draws Rare and Epic only (and the others only once those run out); Legendary only from the 5 % roll */
const WEIGHT = RELIC_SETTINGS.weights.normal, RARE_WEIGHT = RELIC_SETTINGS.weights.rare;

/** Relics to choose from: ones the run does not have yet and that help its hero; `rare` draws Rare or better.
 *  `legend`: the chance that one of them is Legendary (a cleared stage's choice 2.5 %, a shrine's 5 %, else 0). That
 *  roll depends on the stop alone, so a reroll keeps it. */
export function relicChoices(run: RunState, n: number, rare: boolean, salt: number, legend = 0, exclude: readonly string[] = []) {
  const rnd = rngOf(run.seed + run.progress * 977 + run.node * 131 + salt * 7919 + run.rerolls * 31);
  const power = heroById(run.hero).power;
  // a family's next tiers only; the relic's own modes (normal, Mastery levels) and its chance to be in the draw
  const owned = new Map<string, number>();
  for (const r of activeRelics(run)) if (r.family) owned.set(r.family, r.tier ?? 1);
  const level = run.mastery ?? -1;
  const open = RELICS.filter((r) => !r.retired && !run.relics.includes(r.id) && !exclude.includes(r.id) && (!r.fits || r.fits(power))
    && (!r.family || (r.tier ?? 1) > (owned.get(r.family) ?? 0))
    && (!r.avail || (level < 0 ? r.avail.normal : r.avail.mastery.includes(level + 1)))
    && (!r.avail || r.avail.chance >= 100 || rnd() * 100 < r.avail.chance));
  // one tier of a family per choice
  const taken = (id: string) => { const f = relicById(id)?.family; return f ? open.filter((r) => r.family === f) : []; };
  const out: string[] = [];
  if (legend > 0) {
    const lr = rngOf(run.seed + run.progress * 977 + run.node * 131 + 4243);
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
  const rnd = rngOf(run.seed + salt * 4241 + run.progress * 17);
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
  const h = run.mastery ?? -1;
  return Math.round(base * (1 + (h >= 0 ? MASTERY[h].bonus : 0)));
}

export const heroesFor = (unlocked: (id: string) => boolean) => HEROES.filter((h) => unlocked(h.id));
