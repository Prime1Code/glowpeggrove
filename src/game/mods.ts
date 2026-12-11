// Rule changes for a stage: relics and curses (Wildwood Run), the daily challenge's rule of the day and the boss
// fights all speak through this one set of numbers. Every value's neutral default leaves the game as it always was.

export interface Mods {
  /** every Nth ball is an Emberball (0 = never) */
  emberEvery: number;
  /** Vine Chain: each hit grows this many vines more, a little further */
  vineExtra: number;
  /** crystal shields shatter and their peg lights on the first touch */
  brittle: boolean;
  /** a bucket catch also adds this many power charges (instant powers: 2,500 points each instead) */
  bucketCharge: number;
  /** a bucket catch gives no free ball */
  leakyBucket: boolean;
  /** base points: orange 100, bonus (purple) 500, blue 10, times these */
  orangeMult: number;
  purpleMult: number;
  blueMult: number;
  /** power charges at the start of the stage (charged powers only) */
  startCharges: number;
  /** bucket sweep speed factor */
  bucketSpeed: number;
  /** gravity factor */
  gravity: number;
  /** this many extra pegs (round ones) wear a crystal shield */
  shieldExtra: number;
  /** this many more orange pegs */
  extraOrange: number;
  /** special pegs: gold (points + coins), bomb (blasts its neighbours), ice (two hits, big points), portal pairs */
  gold: number;
  bomb: number;
  ice: number;
  portal: number;
  /** the stage is cleared as soon as a shot ends with the score at or above this (0 = clear the orange pegs) */
  target: number;
  /** boss damage per ball contact, added to the base of 1 */
  bossDmg: number;
  /** a shot that touches nothing always wins its coin toss */
  luckyCoin: boolean;
  /** the plain aim guide is this much longer (0.6 = 60 % shorter) */
  guide: number;
  /** bucket width factor */
  bucketScale: number;
  /** once per stage the last ball splits in two on the first peg it hits */
  lastSplit: boolean;
  /** this many more green pegs */
  extraGreen: number;
  /** once per stage a green peg gives one more power charge (instant powers: 2,500 points) */
  echo: boolean;
  /** a shot that touches nothing never wins its coin toss */
  noCoin: boolean;
  /** boss hit points factor (Wildwood Mastery V, Wrath) */
  bossHp: number;
  /** the boss also uses a skill every this many shots (0: only when it rages) */
  bossEvery: number;
  /** this share of the stage's pegs more (0.25 = 25 %), as blue pegs set in the free gaps, mirrored (Wildwood Run) */
  morePegs: number;
  /** every peg's points (all kinds) times this (Heartwood Crown) */
  pegMult: number;
  /** a shot's first lit peg sends a second ball off in a random direction (Hydra) */
  hydra: boolean;
  /** every shot adds this share of its own points on top when it ends (Honeycomb: 0.05) */
  shotBonus: number;
  /** this many more purple bonus pegs on every turn (Violet Geode) */
  extraPurple: number;
}

export const NO_MODS: Mods = {
  emberEvery: 0, vineExtra: 0, brittle: false, bucketCharge: 0, leakyBucket: false,
  orangeMult: 1, purpleMult: 1, blueMult: 1, startCharges: 0, bucketSpeed: 1, gravity: 1,
  shieldExtra: 0, extraOrange: 0, gold: 0, bomb: 0, ice: 0, portal: 0, target: 0, bossDmg: 0,
  luckyCoin: false, guide: 1, bucketScale: 1, lastSplit: false, extraGreen: 0, echo: false, noCoin: false, bossHp: 1, bossEvery: 0, morePegs: 0,
  pegMult: 1, hydra: false, shotBonus: 0, extraPurple: 0,
};

/** A full set of mods from a partial one. */
export const mods = (m: Partial<Mods> = {}): Mods => ({ ...NO_MODS, ...m });

/** Only what differs from the defaults (to store or share). */
export function modDiff(m: Mods): Partial<Mods> {
  const out: Partial<Mods> = {};
  for (const k of Object.keys(NO_MODS) as (keyof Mods)[]) if (m[k] !== NO_MODS[k]) (out as Record<string, unknown>)[k] = m[k];
  return out;
}

/** Points for a peg kind before the multiplier. */
export const SPECIAL_POINTS = { gold: 250, bomb: 50, ice: 300, portal: 50 } as const;
/** coins (the Wildwood Run currency, stored as coins) for each gold peg */
export const GOLD_COINS = 3;
