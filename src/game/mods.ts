// Rule changes for a level: relics and curses (Wildwood Run), the daily challenge's rule of the day and the boss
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
  /** power charges at the start of the level (charged powers only) */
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
  /** the level is cleared as soon as a shot ends with the score at or above this (0 = clear the orange pegs) */
  target: number;
  /** boss damage per ball contact, added to the base of 1 */
  bossDmg: number;
  /** a shot that touches nothing always wins its coin toss */
  luckyCoin: boolean;
  /** the plain aim guide is this much longer (0.6 = 60 % shorter) */
  guide: number;
  /** bucket width factor */
  bucketScale: number;
  /** Last Light: once per level the last ball sends a ball clone off, mirrored, on the first peg it hits */
  lastLight: boolean;
  /** this many more green pegs */
  extraGreen: number;
  /** once per level a green peg gives one more power charge (instant powers: 2,500 points) */
  echo: boolean;
  /** Echo's points for heroes whose power goes off at once (old replays keep 2,500; runs since build 148: 5,000) */
  echoPoints: number;
  /** a shot that touches nothing never wins its coin toss */
  noCoin: boolean;
  /** boss hit points factor (Wildwood Mastery V, Wrath) */
  bossHp: number;
  /** the boss also uses a skill every this many shots (0: only when it rages) */
  bossEvery: number;
  /** this share of the level's pegs more (0.25 = 25 %), as blue pegs set in the free gaps, mirrored (Wildwood Run) */
  morePegs: number;
  /** every peg's points (all kinds) times this (Heartwood Crown) */
  pegMult: number;
  /** every shot adds this share of its own points on top when it ends (Honeycomb: 0.05) */
  shotBonus: number;
  /** this many more purple bonus pegs on every turn (Violet Geode) */
  extraPurple: number;
  /** points for each power charge an instant power cannot store (a bucket catch's charge, Echo) */
  chargePoints: number;
  /** a peg kind's points times this ('any': every peg); on top of the older factors above */
  colorMult: Partial<Record<PegColor | 'any', number>>;
  /** on every turn this many blue pegs become this kind (for good) */
  shotPegs: Partial<Record<PegColor, number>>;
  /** on every level this many more pegs of these kinds (the kinds without a field of their own above: purple stays
   *  purple, red adds a red peg with its wheel, blue changes nothing) */
  stagePegs: Partial<Record<PegColor, number>>;
  /** pegs of a kind coming back after they are gone: every `every` shots with this chance one of them returns, on
   *  its own place (`same`) or on the place of any peg already gone */
  respawn: Respawn[];
  /** ball clones: a lit peg of a kind sends more balls off (Hydra, Twin Flame) */
  ballClones: BallCloneRule[];
  /** this many bad mods fewer on the red peg's wheel */
  redRemoveBad: number;
  /** a shot that touches nothing wins its coin toss with this chance even when the coin says no (0 to 1) */
  coinLuck: number;
  /** coins more for every gold peg */
  goldCoins: number;
  /** powers with charges: this many charges more for every lit peg of a kind (green: each time the power goes off) */
  chargeOnHit: { color: PegColor | 'any'; n: number }[];
  /** Starfall: this many stars more, each on an orange peg */
  starfallOrange: number;
  /** Piercing Arrow: the arrow flies in this many directions more, evenly spread round the circle */
  arrowDirs: number;
  /** Shadow Step: a charge brings the ball back this many times more in the same shot */
  shadowRepeat: number;
  /** Rumble Burst: the shockwave's reach, times this */
  rumbleRadius: number;
}
export type PegColor = 'blue' | 'orange' | 'green' | 'purple' | 'gold' | 'bomb' | 'ice' | 'portal' | 'red';
interface Respawn { color: PegColor; chance: number; every: number; same: boolean }
/** Where a ball clone flies: a random way, mirrored to the ball's flight, or `degree` degrees turned from it. */
export type CloneDirection = 'random' | 'mirror' | 'degree';
/** A lit peg of `color` ('any': every peg) sends `n` ball clones off: on every such peg, or with `at` only on the
 *  at-th one in a shot; with `power` only for heroes with that power. `label` pops up over the peg. */
export interface BallCloneRule { color: PegColor | 'any'; n: number; at?: number; direction: CloneDirection; degree?: number; power?: string; label: string }

const NO_MODS: Mods = {
  emberEvery: 0, vineExtra: 0, brittle: false, bucketCharge: 0, leakyBucket: false,
  orangeMult: 1, purpleMult: 1, blueMult: 1, startCharges: 0, bucketSpeed: 1, gravity: 1,
  shieldExtra: 0, extraOrange: 0, gold: 0, bomb: 0, ice: 0, portal: 0, target: 0, bossDmg: 0,
  luckyCoin: false, guide: 1, bucketScale: 1, lastLight: false, extraGreen: 0, echo: false, echoPoints: 2500, noCoin: false, bossHp: 1, bossEvery: 0, morePegs: 0,
  pegMult: 1, shotBonus: 0, extraPurple: 0,
  chargePoints: 2500, colorMult: {}, shotPegs: {}, respawn: [], ballClones: [], redRemoveBad: 0, coinLuck: 0, goldCoins: 0,
  stagePegs: {}, chargeOnHit: [], starfallOrange: 0, arrowDirs: 0, shadowRepeat: 0, rumbleRadius: 1,
};

/** A full set of mods from a partial one. */
export const mods = (m: Partial<Mods> = {}): Mods => {
  const out = { ...NO_MODS, ...m };
  // own copies of the objects and lists, so a relic changing them never changes the defaults or a stored set
  out.colorMult = { ...out.colorMult }; out.shotPegs = { ...out.shotPegs }; out.stagePegs = { ...out.stagePegs };
  out.chargeOnHit = out.chargeOnHit.map((x) => ({ ...x }));
  out.respawn = out.respawn.map((r) => ({ ...r })); out.ballClones = out.ballClones.map((x) => ({ ...x }));
  return out;
};

/** Only what differs from the defaults (to store or share). */
export function modDiff(m: Mods): Partial<Mods> {
  const out: Partial<Mods> = {};
  for (const k of Object.keys(NO_MODS) as (keyof Mods)[]) if (JSON.stringify(m[k]) !== JSON.stringify(NO_MODS[k])) (out as Record<string, unknown>)[k] = m[k];
  return out;
}

/** Points for a peg kind before the multiplier. */
export const SPECIAL_POINTS = { gold: 250, bomb: 50, ice: 300, portal: 50 } as const;
/** coins (the Wildwood Run currency, stored as coins) for each gold peg */
export const GOLD_COINS = 3;
