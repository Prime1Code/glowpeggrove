// What an effect block changes inside a level: it turns into Mods (the rule changes a Game reads). The blocks that
// act on the run itself (rewards outside a level, shop prices, score targets, relic picks …) are read by RunRewards and
// wildwood.ts; here they change nothing.

import { PEG_KINDS, type Mods, type PegColor, type RewardRule } from '../game/mods';
import { LEVEL_TRIGGERS, type BoostPower, type Effect, type LevelTrigger } from './types';

const isKind = (c: unknown): c is PegColor => PEG_KINDS.includes(c as PegColor);

/** Peg kinds that come on every level through a field of their own. */
const LEVEL_PEGS: Partial<Record<PegColor, 'extraOrange' | 'extraGreen' | 'gold' | 'bomb' | 'ice' | 'portal'>> =
  { orange: 'extraOrange', green: 'extraGreen', gold: 'gold', bomb: 'bomb', ice: 'ice', portal: 'portal' };
/** The mod each strengthened power raises. */
const BOOST: Record<BoostPower, 'starfallOrange' | 'arrowDirs' | 'shadowRepeat' | 'vineExtra' | 'farsightExtra' | 'lilyExtra'> =
  { starfall: 'starfallOrange', arrow: 'arrowDirs', shadowstep: 'shadowRepeat', vinechain: 'vineExtra', farsight: 'farsightExtra', lilypad: 'lilyExtra' };
/** Factors that change a level's own numbers. */
const LEVEL_FACTORS = { bucketSpeed: 'bucketSpeed', bucketScale: 'bucketScale', gravity: 'gravity', rumbleRadius: 'rumbleRadius',
  emberRadius: 'emberRadius', paddleLength: 'paddleLength', jackpot: 'jackpotMult', redChance: 'redBadMult', ballSize: 'ballRadius' } as const;
/** What a reward inside a level can give. */
const LEVEL_GIFTS: readonly string[] = ['charges', 'points', 'coins', 'clones', 'balls', 'boss', 'buddy', 'surge', 'double'];

/** The level the effects are for: whether the run's hero has a power that keeps charges, whether it is an elite. */
export interface LevelContext { charged: boolean; elite: boolean }

/** A reward that goes off inside a level, as the Game reads it (only the settings its trigger and gift use). */
export function levelRule(e: Effect): RewardRule | null {
  if (!LEVEL_TRIGGERS.includes(e.when as LevelTrigger)) return null;
  if (!e.give || !LEVEL_GIFTS.includes(e.give)) return null;
  const r: RewardRule = { when: e.when as LevelTrigger, give: e.give as RewardRule['give'], n: e.n ?? 0 };
  if (e.when === 'peg') {
    r.color = e.color ?? 'any';
    if (e.at) r.at = Math.max(1, e.at);
    if (e.finale === false) r.finale = false;
  }
  if (e.when === 'power' && e.finale === false) r.finale = false;
  if (e.when === 'trick') { r.trick = e.trick ?? 'any'; if (e.step && e.step > 1) r.step = e.step; }
  if (e.perLevel) r.perLevel = e.perLevel;
  if (e.every && e.every > 1) r.every = Math.floor(e.every);
  if (e.chance !== undefined && e.chance < 100) r.chance = Math.max(0, e.chance);
  if (e.power) r.power = e.power;
  if (e.give === 'charges' && e.instant === 'points') { r.instant = 'points'; r.points = e.points ?? 0; }
  if (e.give === 'clones') { r.direction = e.direction ?? 'random'; if (r.direction === 'degree') r.degree = e.degree ?? 0; }
  if (e.orGive && e.orGive !== e.give) { r.orGive = e.orGive; r.orN = e.orN ?? 1; if (e.orPct !== undefined && e.orPct !== 50) r.orPct = e.orPct; }
  if (e.label) r.label = e.label;
  return r;
}

/** A reward at the start of a level (also a shrine rest's charges, which wait for the next level): points, or power
 *  charges (heroes whose power goes off at once: a green peg more, points or nothing, as the reward says). */
export function levelStartGift(m: Mods, e: Effect, at: LevelContext) {
  const n = e.n ?? 0;
  if (e.give === 'points') m.startPoints += n;
  else if (e.give === 'charges') {
    if (at.charged) m.startCharges += n;
    else if (e.instant === 'green') m.extraGreen += n;
    else if (e.instant === 'points') m.startPoints += e.points ?? 0;
  }
}

/** One effect's rule changes for a level. */
export function applyEffect(m: Mods, e: Effect, at: LevelContext) {
  const n = e.n ?? 0, mult = e.mult ?? 1, pct = e.pct ?? 0, c = e.color ?? 'any';
  switch (e.key) {
    case 'reward': {
      const r = levelRule(e);
      if (r) { m.rewards.push(r); break; }
      // a level starts (elite levels only, if so set): charges, or what heroes whose power goes off at once get, or points
      if (e.when === 'levelStart' && !(e.elite && !at.elite)) levelStartGift(m, e, at);
      break;
    }
    case 'pegs':
      if (!isKind(c)) break;
      if (e.per === 'shot') { if (c === 'purple') m.extraPurple += n; else m.shotPegs[c] = (m.shotPegs[c] ?? 0) + n; }
      // orange pegs per level (Blossom Seed): blue pegs blossom orange, with a chance rolled by the Game from the level's
      // seed (none: always); the Game knows them, so the player sees them blossom
      else if (c === 'orange') { const ch = e.chance ?? 100; if (ch > 0 && n > 0) m.orangeChance.push({ n, chance: Math.min(100, ch) }); }
      else if (LEVEL_PEGS[c]) m[LEVEL_PEGS[c]!] += n;
      else m.stagePegs[c] = (m.stagePegs[c] ?? 0) + n;
      break;
    case 'factor':
      if (e.target === 'pegPoints') { const k = c as keyof Mods['colorMult']; m.colorMult[k] = (m.colorMult[k] ?? 1) * mult; }
      else if (e.target === 'trickPoints') { const k = e.trick ?? 'any'; m.trickMult[k] = (m.trickMult[k] ?? 1) * mult; }
      else if (e.target && e.target in LEVEL_FACTORS) m[LEVEL_FACTORS[e.target as keyof typeof LEVEL_FACTORS]] *= mult;
      break;
    case 'powerBoost': { const k = BOOST[e.power as BoostPower]; if (k) m[k] += n; break; }
    // +100 %: always wins (no random number, as the Four-Leaf Clover always did); −100 %: never; between: a chance
    case 'coinToss':
      if (pct >= 100) m.luckyCoin = true;
      else if (pct <= -100) m.noCoin = true;
      else if (pct > 0) m.coinLuck = 1 - (1 - m.coinLuck) * (1 - pct / 100);
      break;
    case 'respawn':
      if (isKind(c)) m.respawn.push({ color: c, chance: pct / 100, every: Math.max(1, e.every ?? 1), same: !!e.same });
      break;
    case 'redRemoveBad': m.redRemoveBad += n; break;
    case 'bossDmg': m.bossDmg += n; break;
    case 'magnet': m.magnet = Math.min(1, m.magnet + Math.max(0, pct) / 100); break;
    case 'shotBonus': m.shotBonus += pct / 100; break;
    case 'brittle': m.brittle = true; break;
  }
}
