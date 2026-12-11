// Wildwood Run: a roguelike trek through the grove. A map of nodes (stages, elite stages, shops, springs,
// shrines), a boss at the end. Balls are your life and carry from stage to stage; each stage has a score target.
// Relics bend the rules in your favour, curses against you; coins buy things in shops. Seeds of Light, earned on
// every run, grow a small skill tree that only this mode uses.

import { STAGES } from './stages';
import { BOSS_STAGES } from './bosses';
import { HEROES, heroById, type PowerId } from './heroes';
import { CHARGED_POWERS } from './game/Game';
import { mods as fullMods, type Mods } from './game/mods';
import { saveProfile, type SaveSlot } from './storage';

// ---------------- relics and curses ----------------
export interface Relic {
  id: string;
  name: string;
  desc: string;
  /** 1 Common, 2 Uncommon, 3 Rare, 4 Epic, 5 Legendary (legendary relics come only from the 5 % roll after a stage) */
  rarity: 1 | 2 | 3 | 4 | 5;
  glyph: string;
  mod?: (m: Mods) => void;
  /** only offered when it helps this hero */
  fits?: (power: PowerId) => boolean;
  /** no longer offered; runs that already carry it keep it, and it keeps working there */
  retired?: boolean;
}
const charged = (p: PowerId) => CHARGED_POWERS.includes(p);

export const RELICS: Relic[] = [
  // Common
  { id: 'amethyst', name: 'Amethyst Lens', desc: 'The bonus peg scores double.', rarity: 1, glyph: '💜', mod: (m) => { m.purpleMult *= 2; } },
  { id: 'foxgate', name: 'Fox Gate', desc: 'A pair of portal pegs on every stage.', rarity: 1, glyph: '🌀', mod: (m) => { m.portal += 1; } },
  { id: 'lazyriver', name: 'Lazy River', desc: 'The bucket moves 35% slower.', rarity: 1, glyph: '🛶', mod: (m) => { m.bucketSpeed *= 0.65; } },
  { id: 'feather', name: 'Featherfall', desc: 'Gravity 15% lower: longer, floatier shots.', rarity: 1, glyph: '🪶', mod: (m) => { m.gravity *= 0.85; } },
  { id: 'merchant', name: "Merchant's Coin", desc: '20% off in shops.', rarity: 1, glyph: '🪙' },
  { id: 'frostbite', name: 'Frostbite Charm', desc: 'Three ice pegs on every stage (two hits, 300 points).', rarity: 1, glyph: '❄', mod: (m) => { m.ice += 3; } },
  // Uncommon
  { id: 'deepbasket', name: 'Deep Basket', desc: 'A bucket catch adds a power charge (instant powers: 2,500 points).', rarity: 2, glyph: '🧺', mod: (m) => { m.bucketCharge += 1; } },
  { id: 'sparkpouch', name: 'Spark Pouch', desc: 'Start every stage with a power charge.', rarity: 2, glyph: '✨', mod: (m) => { m.startCharges += 1; }, fits: charged },
  { id: 'powder', name: 'Powder Burr', desc: 'Two bomb pegs on every stage.', rarity: 2, glyph: '💣', mod: (m) => { m.bomb += 2; } },
  { id: 'clover', name: 'Four-Leaf Clover', desc: 'A shot that touches nothing always wins its coin toss.', rarity: 2, glyph: '🍀', mod: (m) => { m.luckyCoin = true; } },
  { id: 'midas', name: 'Midas Moth', desc: 'Three gold pegs on every stage (points and coins).', rarity: 2, glyph: '🦋', mod: (m) => { m.gold += 3; } },
  { id: 'honeycomb', name: 'Honeycomb', desc: 'Every shot adds 5% of its own points on top.', rarity: 2, glyph: '🍯', mod: (m) => { m.shotBonus += 0.05; } },
  // Rare
  { id: 'acorns', name: 'Acorn Cache', desc: '+1 ball after every cleared stage.', rarity: 3, glyph: '🌰' },
  { id: 'slayer', name: 'Giant Slayer', desc: 'Every ball contact hurts a boss once more.', rarity: 3, glyph: '⚔', mod: (m) => { m.bossDmg += 1; } },
  { id: 'glasshammer', name: 'Glass Hammer', desc: 'Crystal shields shatter and light their peg at once.', rarity: 3, glyph: '🔨', mod: (m) => { m.brittle = true; } },
  { id: 'thornvine', name: 'Thornvine Seed', desc: 'Vine Chain grows one more vine per hit, a little further.', rarity: 3, glyph: '🌿', mod: (m) => { m.vineExtra += 1; }, fits: (p) => p === 'vinechain' },
  { id: 'geode', name: 'Violet Geode', desc: 'One more purple bonus peg on every turn.', rarity: 3, glyph: '🔮', mod: (m) => { m.extraPurple += 1; } },
  // Epic
  { id: 'moonwell', name: 'Moonwell', desc: 'Score targets 12% lower.', rarity: 4, glyph: '🌙' },
  { id: 'sunstone', name: 'Sunstone', desc: 'Orange pegs score 50% more.', rarity: 4, glyph: '☀', mod: (m) => { m.orangeMult *= 1.5; } },
  { id: 'goldbucket', name: 'Golden Bucket', desc: 'The bucket is 40% wider.', rarity: 4, glyph: '🪣', mod: (m) => { m.bucketScale *= 1.4; } },
  { id: 'thickmoss', name: 'Thick Moss', desc: 'One more green peg on every stage.', rarity: 4, glyph: '🍃', mod: (m) => { m.extraGreen += 1; } },
  // Legendary
  { id: 'crown', name: 'Heartwood Crown', desc: 'Every peg scores double.', rarity: 5, glyph: '👑', mod: (m) => { m.pegMult *= 2; } },
  { id: 'hydra', name: 'Hydra', desc: 'The first peg each shot lights sends a second ball off in a random direction.', rarity: 5, glyph: '🐉', mod: (m) => { m.hydra = true; } },
  // retired in build 136 (Hydra took its place): runs that carry it keep it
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
export const curseById = (id: string) => CURSES.find((c) => c.id === id)!;

// ---------------- meta tree ----------------
// Four branches of eight skills grow from the Heartwood: two steps, a fork, a joint (either side of the fork
// leads to it), a second fork and a crown (again either side). Mastery levels I–V sit in their own row above the tree: optional, harder runs for more Seeds.
export interface Skill { id: string; name: string; desc: string; cost: number; branch: number; slot: number; needs: string[]; any?: boolean }
export interface Branch { name: string; theme: string; peg: 'blue' | 'purple' | 'gold' | 'green'; hex: string; icon: string }
export const BRANCHES: Branch[] = [
  { name: 'Deep Pockets', theme: 'balls & survival', peg: 'blue', hex: '#49b4ff', icon: 'ball' },
  { name: 'Fortune', theme: 'relics & curses', peg: 'purple', hex: '#b05cff', icon: 'gem' },
  { name: 'Merchant', theme: 'coins & shops', peg: 'gold', hex: '#ffd23a', icon: 'coin' },
  { name: 'Kindred', theme: 'heroes & powers', peg: 'green', hex: '#4fe04a', icon: 'flame' },
];
const BRANCH_SKILLS: [string, string, string, number][][] = [
  [['pockets1', 'Deep Pockets I', '+2 starting balls.', 3], ['pockets2', 'Deep Pockets II', '+2 more starting balls.', 7],
    ['pockets3', 'Deep Pockets III', '+3 more starting balls.', 14], ['bigbucket', 'Big Bucket', 'The bucket is 25% wider: more free balls.', 9],
    ['bark', 'Thick Bark', 'Start every elite stage with 2 extra balls.', 10],
    ['springsong', 'Spring Song', 'Resting at a shrine gives 3 balls more.', 9], ['secondwind', 'Second Wind', 'Once per run, failing a stage leaves you 3 balls and moves you on.', 15],
    ['lastlight', 'Last Light', 'Once per stage your last ball splits in two on the first peg it hits, blue pegs too.', 22]],
  [['reroll1', 'Second Look', 'Reroll a relic choice once per run.', 4], ['reroll2', 'Third Look', 'One more reroll per run.', 9],
    ['keepsake', 'Keepsake', 'Start each run with a relic (1 of 3).', 12], ['ashcharm', 'Ash Charm', 'The first curse of each run fizzles.', 6],
    ['purpleprize', 'Purple Prize', 'Each stage you light the purple bonus peg gives a relic shard. Three shards: one more relic.', 11],
    ['widechoice', 'Wide Choice', 'Relic rewards show 4 relics instead of 3.', 12], ['rite', 'Shrine Rite', 'Shrines also lift a curse, for free: it does not use up your visit.', 9],
    ['twintreasure', 'Twin Treasure', 'Elite stages let you take 2 relics.', 22]],
  [['satchel', 'Coin Purse', 'Start each run with 25 coins.', 4], ['haggler', 'Haggler', 'Shop prices 15% lower.', 8],
    ['shelf', 'Extra Shelf', 'Shops stock one more relic.', 10], ['longshot', 'Long Shot Tips', 'Every long shot pays 5 coins.', 9],
    ['pawn', 'Pawnbroker', 'Sell relics in shops, for half their price.', 9],
    ['ballbag', 'Ball Bag', 'Any relic reward can be swapped for 3 balls.', 12], ['goldvein', 'Gold Vein', 'Two more gold pegs on every stage (points and coins).', 10],
    ['hoard', 'Golden Hoard', 'After every cleared stage, gain 10% of the coins you hold.', 20]],
  [['kindred', 'Kindred', 'Swap your hero at shrines.', 6], ['warmhands', 'Warm Hands', 'Resting at a shrine powers up your next stage: a power charge (instant powers: one more green peg).', 10],
    ['echo', 'Echo', 'Once per stage a green peg gives one charge more (instant powers: 2,500 points).', 14], ['encore', 'Encore', 'Light every green peg of a stage: +2 balls.', 12],
    ['bloom', 'Green Bloom', 'One more green peg on every stage.', 18],
    ['spark', 'First Spark', 'Start every stage with a power charge (instant powers: one more green peg).', 24], ['deepwell', 'Deep Well', 'A bucket catch also gives a power charge (instant powers: 2,500 points).', 16],
    ['twinsouls', 'Twin Souls', 'Bring a second hero and switch between them on the map.', 28]],
];
export const SKILLS: Skill[] = BRANCH_SKILLS.flatMap((list, branch) => list.map(([id, name, desc, cost], slot) => {
  const at = (k: number) => list[k][0];
  const needs = [[], [at(0)], [at(1)], [at(1)], [at(2), at(3)], [at(4)], [at(4)], [at(5), at(6)]][slot];
  return { id, name, desc, cost, branch, slot, needs, any: slot === 4 || slot === 7 };
}));
export const skillById = (id: string) => SKILLS.find((s) => s.id === id);

export interface MasteryLevel { name: string; title: string; desc: string; bonus: number }
export const MASTERY: MasteryLevel[] = [
  { name: 'Mastery I', title: 'Bad Luck', desc: 'A shot that touches nothing never wins its coin toss.', bonus: 0.25 },
  { name: 'Mastery II', title: 'Greedy Roots', desc: 'Score targets 15% higher.', bonus: 0.5 },
  { name: 'Mastery III', title: 'Iron Bark', desc: 'Elite stages carry twice the crystal shields.', bonus: 0.8 },
  { name: 'Mastery IV', title: 'Dry Springs', desc: 'Resting at a shrine gives 2 balls less.', bonus: 1.2 },
  { name: 'Mastery V', title: 'Wrath', desc: 'The boss has 30% more hit points and also uses a skill every 3rd shot.', bonus: 2 },
];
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
  /** a reward still to be chosen */
  pending?: { kind: 'relic'; choices: string[]; rare: boolean; picks?: number } | { kind: 'keepsake'; choices: string[]; picks?: number };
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
  mastery?: number; masteryWon?: number }
// each profile keeps its book in its own save
/** Seeds of Light a new grower starts with: enough for two first skills (3 + 4), never more. */
export const START_SEEDS = 7;
export function loadWild(p: SaveSlot): WildBook {
  return { seeds: START_SEEDS, tree: [], runs: 0, wins: 0, bestProgress: 0, bestScore: 0, run: null, ...(p.wild as Partial<WildBook>) };
}
export function saveWild(p: SaveSlot, b: WildBook) {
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
const SKILLS_NOW = new Set(['bigbucket', 'bark', 'springsong', 'lastlight', 'purpleprize', 'widechoice', 'rite', 'twintreasure',
  'haggler', 'shelf', 'longshot', 'pawn', 'ballbag', 'goldvein', 'hoard', 'kindred', 'warmhands', 'echo', 'encore', 'bloom', 'spark', 'deepwell']);
export const skillNow = (id: string) => SKILLS_NOW.has(id);
/** A skill lit on the map: it joins the run in progress if it works during a run. */
export function litOnTheWay(run: RunState, id: string) {
  if (skillNow(id) && !runHas(run, id)) (run.skills ??= []).push(id);
}
/** Mastery level i is part of this run (each level includes those below it). */
export const runMastery = (run: RunState, i: number) => (run.mastery ?? -1) >= i;
/** Balls resting at a shrine gives. */
export const springBalls = (run: RunState) => Math.max(1, 5 + (runHas(run, 'springsong') ? 3 : 0) - (runMastery(run, 3) ? 2 : 0));
/** Relics a reward shows. */
export const choiceCount = (run: RunState) => (runHas(run, 'widechoice') ? 4 : 3);

export const START_BALLS = 15;
/** A fresh run's seed: the browser's own random source (where it has one), mixed with Math.random and the clock, so two
 *  runs never share a map or relic draws by chance of one weak source. Still a number below 1e9, as stored before. */
export function runSeed() {
  let x = Math.floor(Math.random() * 1e9) ^ (Date.now() % 1e9);
  try { x ^= crypto.getRandomValues(new Uint32Array(1))[0]; } catch { /* no crypto: Math.random and the clock alone */ }
  return Math.abs(x) % 1e9;
}
export function newRun(b: WildBook, hero: string, hero2?: string, seed = runSeed()): RunState {
  const balls = START_BALLS + (hasSkill(b, 'pockets1') ? 2 : 0) + (hasSkill(b, 'pockets2') ? 2 : 0) + (hasSkill(b, 'pockets3') ? 3 : 0);
  const mastery = b.mastery ?? -1;
  const run: RunState = {
    seed, hero, map: makeMap(seed), progress: -1, node: -1, balls, coins: hasSkill(b, 'satchel') ? 25 : 0,
    relics: [], curses: [], rerolls: (hasSkill(b, 'reroll1') ? 1 : 0) + (hasSkill(b, 'reroll2') ? 1 : 0), secondWind: hasSkill(b, 'secondwind'),
    score: 0, stages: 0, elites: 0, log: [],
    skills: [...b.tree], mastery: mastery >= 0 && masteryOpen(b, mastery) ? mastery : -1, path: [], shards: 0, ash: hasSkill(b, 'ashcharm'),
  };
  if (hero2) run.hero2 = hero2;
  if (hasSkill(b, 'keepsake')) run.pending = { kind: 'keepsake', choices: relicChoices(run, 3, false, 1) };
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
  for (const id of run.relics) relicById(id)?.mod?.(m);
  for (const id of run.curses) curseById(id)?.mod?.(m);
  const shields = runMastery(run, 2) ? 2 : 1;
  if (node?.kind === 'elite') { m.shieldExtra += 5 * shields; m.ice += 2 * shields; }
  // skills
  const chargedHero = charged(heroById(run.hero).power);
  const powerUp = () => { if (chargedHero) m.startCharges += 1; else m.extraGreen += 1; };
  if (runHas(run, 'bigbucket')) m.bucketScale *= 1.25;
  if (runHas(run, 'lastlight')) m.lastSplit = true;
  if (runHas(run, 'echo')) m.echo = true;
  if (runHas(run, 'bloom')) m.extraGreen += 1;
  if (runHas(run, 'spark')) powerUp();
  if (run.warm) powerUp();
  if (runHas(run, 'deepwell')) m.bucketCharge += 1;
  if (runHas(run, 'goldvein')) m.gold += 2;
  // mastery
  if (runMastery(run, 0)) m.noCoin = true;
  if (runMastery(run, 4) && node?.kind === 'boss') { m.bossHp *= 1.3; m.bossEvery = 3; }
  if (node && node.target) m.target = stageTarget(run, node);
  // stages and elites: a quarter more pegs than the Hero Trail stage they use (the boss maps have their own)
  if (node?.kind === 'stage' || node?.kind === 'elite') m.morePegs = 0.25;
  return m;
}
export function stageTarget(run: RunState, node: MapNode) {
  let t = node.target;
  if (run.relics.includes('moonwell')) t *= 0.88;
  if (run.curses.includes('greedy')) t *= 1.2;
  if (runMastery(run, 1)) t *= 1.15;
  return Math.round(t / 500) * 500;
}

/** the chance that a relic choice holds a Legendary relic: after a cleared stage, and at a shrine */
export const LEGEND_CHANCE = 0.025, SHRINE_LEGEND_CHANCE = 0.05;
/** how often a rarity is drawn: a normal choice (and shops) leans to the common ones, a rare one (elites, the shrine)
 *  draws Rare and Epic only (and the others only once those run out); Legendary only from the 5 % roll */
const WEIGHT = [0, 3, 2, 1, 0.5, 0], RARE_WEIGHT = [0, 0, 0, 3, 1.5, 0];

/** Relics to choose from: ones the run does not have yet and that help its hero; `rare` draws Rare or better.
 *  `legend`: the chance that one of them is Legendary (a cleared stage's choice 2.5 %, a shrine's 5 %, else 0). That
 *  roll depends on the stop alone, so a reroll keeps it. */
export function relicChoices(run: RunState, n: number, rare: boolean, salt: number, legend = 0) {
  const rnd = rngOf(run.seed + run.progress * 977 + run.node * 131 + salt * 7919 + run.rerolls * 31);
  const power = heroById(run.hero).power;
  const open = RELICS.filter((r) => !r.retired && !run.relics.includes(r.id) && (!r.fits || r.fits(power)));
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
      out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0].id);
    }
  };
  const rest = open.filter((r) => r.rarity < 5 && !out.includes(r.id));
  if (rare) draw(rest.filter((r) => r.rarity >= 3), RARE_WEIGHT);
  draw(rest.filter((r) => !out.includes(r.id)), WEIGHT);
  return out;
}
export function randomCurse(run: RunState, salt: number) {
  const rnd = rngOf(run.seed + salt * 4241 + run.progress * 17);
  const pool = CURSES.filter((c) => !run.curses.includes(c.id));
  return pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
}

export const relicPrice = (run: RunState, b: WildBook, r: Relic) => {
  let p = [0, 40, 60, 85, 120, 160][r.rarity];
  if (run.relics.includes('merchant')) p *= 0.8;
  if (hasSkill(b, 'haggler')) p *= 0.85;
  return Math.round(p);
};
export const BALLS_PRICE = 20, CLEANSE_PRICE = 40;
/** a Seed of Light in a shop: one per shop */
export const SEED_PRICE = 50;

/** Seeds of Light for a finished run. */
export function seedsFor(run: RunState, won: boolean) {
  const base = Math.max(1, run.stages + run.elites * 2 + Math.max(0, run.progress) + (won ? 10 : 0));
  const h = run.mastery ?? -1;
  return Math.round(base * (1 + (h >= 0 ? MASTERY[h].bonus : 0)));
}

export const heroesFor = (unlocked: (id: string) => boolean) => HEROES.filter((h) => unlocked(h.id));
