// The effect blocks that relics, skills and Mastery Tiers are made of (src/data/relics.json, skills.json and
// mastery.json; the relic editor writes the same blocks). Each entry carries a list of effects; effects of one entry,
// and of all entries a run has, stack: counts add up, factors multiply, rewards each go off on their own.

import type { CloneDirection, PegColor, RewardGift, TrickId } from '../game/mods';

/** When a reward goes off. In the run: a run starts, a level starts, a level is won or lost, the player rests at a
 *  shrine, a won level had a colour lit in full. In a level: a shot, a bucket catch, a lit peg, a trick, the last ball,
 *  the hero's power going off. */
export type RunTrigger = 'runStart' | 'levelStart' | 'levelWon' | 'levelLost' | 'rest' | 'colorCleared';
export type LevelTrigger = 'shot' | 'bucket' | 'peg' | 'trick' | 'lastBall' | 'power';
export const LEVEL_TRIGGERS: readonly LevelTrigger[] = ['shot', 'bucket', 'peg', 'trick', 'lastBall', 'power'];
export type Trigger = RunTrigger | LevelTrigger;
/** What a reward gives. Inside a level also: 'boss' (a spark that hurts the nearest boss `n` times), 'buddy' (lights `n`
 *  other orange pegs, as Orange Buddy does), 'surge' (the multiplier one step higher for this shot) and 'double' (every
 *  point of this shot counts double). */
export type Gift = 'balls' | 'coins' | 'charges' | 'points' | 'clones' | 'boss' | 'buddy' | 'surge' | 'double';
/** What heroes whose power goes off at once get instead of power charges. */
export type Instant = 'points' | 'green' | 'none';
/** The kinds of level a won level counts as. */
export const LEVEL_KINDS = ['stage', 'elite', 'boss'] as const;
export type LevelKind = (typeof LEVEL_KINDS)[number];
/** What a factor changes. */
export type FactorTarget = 'pegPoints' | 'trickPoints' | 'bucketSpeed' | 'bucketScale' | 'gravity' | 'shopPrices' | 'scoreTarget'
  | 'rumbleRadius' | 'emberRadius' | 'paddleLength' | 'jackpot' | 'eliteShields' | 'bossHp' | 'redChance' | 'ballSize';
/** The powers a relic can strengthen, and the mod each one raises. */
export type BoostPower = 'starfall' | 'arrow' | 'shadowstep' | 'vinechain' | 'farsight' | 'lilypad';

/** One effect block. `key` names the block; the other fields are its settings (which ones a block reads: see
 *  EFFECT_KEYS below and applyEffect / RunRewards). */
export interface Effect {
  key: string;
  // reward: when (and its settings) …
  when?: Trigger;
  /** a peg kind ('any': every peg) */
  color?: PegColor | 'any';
  /** peg: only the at-th such peg of a shot */
  at?: number;
  /** shot, peg, lastBall, bucket, trick: at most this many times a level */
  perLevel?: number;
  /** shot, peg, lastBall, bucket, trick: only in this many percent of the times its trigger comes (0 to 100; left out:
   *  always). `every` (below, shared with respawn): only every n-th time, counted per level.
   *  choiceChance: the chance (0 to 100) that a relic choice shows `n` (default 1) relics more.
   *  pegs (orange, per level): the chance (0 to 100) that a level gets the `n` orange pegs more (left out: always). */
  chance?: number;
  /** peg: also during the Grand Finale (default yes) */
  finale?: boolean;
  /** trick: which one ('any': every one), Orange Rush and Whirlwind from this step on */
  trick?: TrickId | 'any';
  step?: number;
  /** only while this power is in force ('charged': one that keeps charges). Not set in the data: a relic's `fits`
   *  puts it on its rewards inside a level (see relicEffects in wildwood.ts) */
  power?: string;
  /** levelWon: on these kinds of level (default all); levelStart: elite levels only */
  kinds?: LevelKind[];
  elite?: boolean;
  // … what it gives
  give?: Gift;
  n?: number;
  /** coins: a share (percent) of the coins held, instead of n */
  pct?: number;
  /** charges: for heroes whose power goes off at once */
  instant?: Instant;
  points?: number;
  /** inside a level: in `orPct` percent of the times (default 50) give `orN` (default 1) of `orGive` instead */
  orGive?: RewardGift;
  orN?: number;
  orPct?: number;
  /** clones: where they fly (direction 'degree': turned this far) */
  direction?: CloneDirection;
  degree?: number;
  /** the text that pops up */
  label?: string;
  // pegs, factor, powerBoost, relicPicks, respawn, magnet (pct: its pull, a share of the Magnet Ball's)
  per?: 'level' | 'shot';
  target?: FactorTarget;
  mult?: number;
  every?: number;
  same?: boolean;
  stage?: boolean; boss?: boolean;
}

/** Every effect block the game knows. Data with any other key is refused by the importer (tools/import-effects.mjs). */
export const EFFECT_KEYS = [
  'reward', 'pegs', 'factor', 'powerBoost', 'coinToss', 'relicPicks',
  'respawn', 'redRemoveBad', 'bossDmg', 'brittle', 'shotBonus', 'heroSwap', 'shrineCleanse', 'ashCharm', 'twinSouls',
  'startRelic', 'rerolls', 'choiceExtra', 'choiceChance', 'purplePrize', 'ballBag', 'shopSlots', 'pawn', 'bossEvery', 'bossHpPlus',
  'magnet',
] as const;
export type EffectKey = (typeof EFFECT_KEYS)[number];

/** What each trigger may give (the editor offers only these; the importer refuses others). */
export const REWARD_GIFTS: Record<Trigger, readonly Gift[]> = {
  runStart: ['balls', 'coins'],
  levelStart: ['balls', 'charges', 'points'],
  levelWon: ['balls', 'coins'],
  levelLost: ['balls'],
  rest: ['balls', 'charges'],
  colorCleared: ['balls', 'coins'],
  shot: ['charges', 'points', 'coins', 'clones', 'balls', 'surge', 'double'],
  bucket: ['charges', 'points', 'coins', 'balls'],
  peg: ['charges', 'points', 'coins', 'clones', 'balls', 'boss', 'buddy'],
  trick: ['coins', 'points', 'charges', 'clones', 'balls'],
  lastBall: ['clones', 'charges', 'points', 'balls'],
  power: ['charges', 'points', 'coins', 'clones', 'balls'],
};
/** What heroes whose power goes off at once can get instead of charges: a green peg more only where a level starts. */
export const INSTANT_OF: Partial<Record<Trigger, readonly Instant[]>> = {
  levelStart: ['points', 'green', 'none'], rest: ['points', 'green', 'none'],
  shot: ['points', 'none'], power: ['points', 'none'], bucket: ['points', 'none'], peg: ['points', 'none'], trick: ['points', 'none'], lastBall: ['points', 'none'],
};
export const FACTOR_TARGETS: readonly FactorTarget[] = ['pegPoints', 'trickPoints', 'bucketSpeed', 'bucketScale', 'gravity', 'shopPrices',
  'scoreTarget', 'rumbleRadius', 'emberRadius', 'paddleLength', 'jackpot', 'eliteShields', 'bossHp', 'redChance', 'ballSize'];
export const BOOST_POWERS: readonly BoostPower[] = ['starfall', 'arrow', 'shadowstep', 'vinechain', 'farsight', 'lilypad'];
