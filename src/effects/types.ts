// The effect blocks that relics, skills and Mastery Tiers are made of (src/data/relics.json, skills.json and
// mastery.json; the relic editor writes the same blocks). Each entry carries a list of effects; effects of one entry,
// and of all entries a run has, stack: counts add up, factors multiply, rewards each go off on their own.

import type { CloneDirection, PegColor, TrickId } from '../game/mods';

/** When a reward goes off. In the run: a run starts, a level starts, a level is won or lost, the player rests at a
 *  shrine, a won level had a colour lit in full. In a level: a shot, a bucket catch, a lit peg, a trick, the last ball. */
export type RunTrigger = 'runStart' | 'levelStart' | 'levelWon' | 'levelLost' | 'rest' | 'colorCleared';
export type LevelTrigger = 'shot' | 'bucket' | 'peg' | 'trick' | 'lastBall';
export const LEVEL_TRIGGERS: readonly LevelTrigger[] = ['shot', 'bucket', 'peg', 'trick', 'lastBall'];
export type Trigger = RunTrigger | LevelTrigger;
/** What a reward gives. */
export type Gift = 'balls' | 'coins' | 'charges' | 'points' | 'clones';
/** What heroes whose power goes off at once get instead of power charges. */
export type Instant = 'points' | 'green' | 'none';
/** The kinds of level a won level counts as. */
export const LEVEL_KINDS = ['stage', 'elite', 'boss'] as const;
export type LevelKind = (typeof LEVEL_KINDS)[number];
/** What a factor changes. */
export type FactorTarget = 'pegPoints' | 'trickPoints' | 'bucketSpeed' | 'bucketScale' | 'gravity' | 'shopPrices' | 'scoreTarget'
  | 'rumbleRadius' | 'eliteShields' | 'bossHp' | 'redChance';
/** The powers a relic can strengthen, and the mod each one raises. */
export type BoostPower = 'starfall' | 'arrow' | 'shadowstep' | 'vinechain';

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
   *  always). `every` (below, shared with respawn): only every n-th time, counted per level. */
  chance?: number;
  /** peg: also during the Grand Finale (default yes) */
  finale?: boolean;
  /** trick: which one ('any': every one), Orange Rush and Whirlwind from this step on */
  trick?: TrickId | 'any';
  step?: number;
  /** only for heroes with this power */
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
  /** clones: where they fly (direction 'degree': turned this far) */
  direction?: CloneDirection;
  degree?: number;
  /** the text that pops up */
  label?: string;
  // pegs, factor, powerBoost, relicPicks, respawn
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
  'startRelic', 'rerolls', 'choiceExtra', 'purplePrize', 'ballBag', 'shopSlots', 'pawn', 'bossEvery',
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
  shot: ['charges', 'points', 'coins', 'clones'],
  bucket: ['charges', 'points', 'coins'],
  peg: ['charges', 'points', 'coins', 'clones'],
  trick: ['coins', 'points', 'charges', 'clones'],
  lastBall: ['clones', 'charges', 'points'],
};
/** What heroes whose power goes off at once can get instead of charges: a green peg more only where a level starts. */
export const INSTANT_OF: Partial<Record<Trigger, readonly Instant[]>> = {
  levelStart: ['points', 'green', 'none'], rest: ['points', 'green', 'none'],
  shot: ['points', 'none'], bucket: ['points', 'none'], peg: ['points', 'none'], trick: ['points', 'none'], lastBall: ['points', 'none'],
};
export const FACTOR_TARGETS: readonly FactorTarget[] = ['pegPoints', 'trickPoints', 'bucketSpeed', 'bucketScale', 'gravity', 'shopPrices',
  'scoreTarget', 'rumbleRadius', 'eliteShields', 'bossHp', 'redChance'];
export const BOOST_POWERS: readonly BoostPower[] = ['starfall', 'arrow', 'shadowstep', 'vinechain'];
