// Rule changes for a level: relics and curses (Wildwood Run), the daily challenge's rule of the day and the boss
// fights all speak through this one set of numbers. Every value's neutral default leaves the game as it always was.

export interface Mods {
  /** every Nth ball is an Emberball (0 = never) */
  emberEvery: number;
  /** Vine Chain: each hit grows this many vines more, a little further */
  vineExtra: number;
  /** crystal shields shatter and their peg lights on the first touch */
  brittle: boolean;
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
  /** this many more green pegs */
  extraGreen: number;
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
  /** this many bad mods fewer on the red peg's wheel */
  redRemoveBad: number;
  /** a shot that touches nothing wins its coin toss with this chance even when the coin says no (0 to 1) */
  coinLuck: number;
  /** Starfall: this many stars more, each on an orange peg */
  starfallOrange: number;
  /** Piercing Arrow: the arrow flies in this many directions more, evenly spread round the circle */
  arrowDirs: number;
  /** Shadow Step: a charge brings the ball back this many times more in the same shot */
  shadowRepeat: number;
  /** Rumble Burst: the shockwave's reach, times this */
  rumbleRadius: number;
  /** Far Sight: it lasts this many shots more (Star Chart) */
  farsightExtra: number;
  /** Lily Leap: the lily pad bounces the ball back this many times more before it sinks (Lotus Bloom) */
  lilyExtra: number;
  /** every ball but the Emberball (and a Giant Ball): its size times this, ball clones too (Puffball) */
  ballRadius: number;
  /** every ball is drawn towards orange pegs and the boss with this share of the Magnet Ball's pull (0 to 1, Lodestone) */
  magnet: number;
  /** on every level, with `chance` percent (100: always), `n` blue pegs blossom orange (Blossom Seed); rolled from the
   *  level's seed */
  orangeChance: { n: number; chance: number }[];
  /** Emberball: its size, and so how wide it burns, times this (Wildfire) */
  emberRadius: number;
  /** Tide Paddles: paddles up to this much longer, where the level leaves room (Long Oars; see flipperGeom) */
  paddleLength: number;
  /** Captain's Wheel: the jackpot's points times this (Golden Jackpot) */
  jackpotMult: number;
  /** rewards inside a level: when something happens (a bucket catch, a lit peg, a trick, the last ball), give something */
  rewards: RewardRule[];
  /** the chance that the red peg's wheel lands on a bad mod, times this (0: never) */
  redBadMult: number;
  /** points at the start of the level */
  startPoints: number;
  /** a trick's points times this ('any': every trick) */
  trickMult: Partial<Record<TrickId | 'any', number>>;
}
/** Every peg kind a rule can name. */
export const PEG_KINDS = ['blue', 'orange', 'green', 'purple', 'gold', 'bomb', 'ice', 'portal', 'red'] as const;
export type PegColor = (typeof PEG_KINDS)[number];
interface Respawn { color: PegColor; chance: number; every: number; same: boolean }
/** Where a ball clone flies: a random way, mirrored to the ball's flight, or `degree` degrees turned from it. */
export const CLONE_DIRECTIONS = ['random', 'mirror', 'degree'] as const;
export type CloneDirection = (typeof CLONE_DIRECTIONS)[number];
/** The tricks: Long Shot, Bank Shot, Orange Rush and Whirlwind (Rush and Whirlwind count their steps from 1). */
export const TRICK_IDS = ['longShot', 'bankShot', 'orangeRush', 'whirlwind'] as const;
export type TrickId = (typeof TRICK_IDS)[number];
/** A reward inside a level. `when`:
 *  - 'shot': a shot leaves the cannon (charges it gives count from the next shot on);
 *  - 'power': the hero's power goes off (Roxy: the power her wheel stopped on), `power` checked against that power;
 *  - 'bucket': a bucket catch;
 *  - 'peg': a lit peg of `color` ('any': every peg), with `at` only the at-th such peg of a shot, with `finale` false
 *    not during the Grand Finale;
 *  - 'trick': a trick (`trick`, 'any': every one), Orange Rush and Whirlwind from step `step` on;
 *  - 'lastBall': the level's last ball (not a clone, not a power) on the first peg it lights.
 *  `perLevel`: at most this many times a level; `power`: only for heroes with that power; `every`: only every n-th time
 *  its trigger comes in a level; `chance`: only in this many percent of them (rolled alike on every device, see
 *  rewards.ts).
 *  `give`: power charges (powers that go off at once get `points` points instead with `instant` 'points', else
 *  nothing), points, coins (trick coins only when the level is won) or ball clones (`direction`, `degree`).
 *  `label` pops up (charges: "+n charges" without one). */
/** What a reward inside a level gives ('balls': free balls at the end of the shot, or with a negative n balls taken away). */
/** 'boss': a spark into the nearest boss (n hits); 'buddy': n other orange pegs lit; 'surge': the multiplier one step
 *  higher for this shot; 'double': every point of this shot counts double. */
export type RewardGift = 'charges' | 'points' | 'coins' | 'clones' | 'balls' | 'boss' | 'buddy' | 'surge' | 'double';
export interface RewardRule {
  when: 'shot' | 'bucket' | 'peg' | 'trick' | 'lastBall' | 'power';
  color?: PegColor | 'any';
  at?: number;
  perLevel?: number;
  every?: number;
  /** percent, 0 to 100 (left out: always) */
  chance?: number;
  finale?: boolean;
  trick?: TrickId | 'any';
  step?: number;
  power?: string;
  give: RewardGift;
  /** in `orPct` percent of the times it goes off (default 50) it gives this instead, `orN` of it (default 1) */
  orGive?: RewardGift;
  orN?: number;
  orPct?: number;
  n: number;
  instant?: 'points' | 'none';
  points?: number;
  direction?: CloneDirection;
  degree?: number;
  label?: string;
}

const NO_MODS: Mods = {
  emberEvery: 0, vineExtra: 0, brittle: false, leakyBucket: false,
  orangeMult: 1, purpleMult: 1, blueMult: 1, startCharges: 0, bucketSpeed: 1, gravity: 1,
  shieldExtra: 0, extraOrange: 0, gold: 0, bomb: 0, ice: 0, portal: 0, target: 0, bossDmg: 0,
  luckyCoin: false, guide: 1, bucketScale: 1, extraGreen: 0, noCoin: false, bossHp: 1, bossEvery: 0, morePegs: 0,
  pegMult: 1, shotBonus: 0, extraPurple: 0,
  colorMult: {}, shotPegs: {}, respawn: [], redRemoveBad: 0, coinLuck: 0,
  stagePegs: {}, starfallOrange: 0, arrowDirs: 0, shadowRepeat: 0, rumbleRadius: 1,
  farsightExtra: 0, lilyExtra: 0, ballRadius: 1, magnet: 0, orangeChance: [], emberRadius: 1, paddleLength: 1, jackpotMult: 1, rewards: [], redBadMult: 1, startPoints: 0, trickMult: {},
};

/** A full set of mods from a partial one. */
export const mods = (m: Partial<Mods> = {}): Mods => {
  const out = { ...NO_MODS, ...m };
  // own copies of the objects and lists, so a relic changing them never changes the defaults or a stored set
  out.colorMult = { ...out.colorMult }; out.trickMult = { ...out.trickMult }; out.shotPegs = { ...out.shotPegs }; out.stagePegs = { ...out.stagePegs };
  out.respawn = out.respawn.map((r) => ({ ...r })); out.orangeChance = out.orangeChance.map((r) => ({ ...r })); out.rewards = out.rewards.map((x) => ({ ...x }));
  return out;
};

/** Only what differs from the defaults (to store or share). */
export function modDiff(m: Mods): Partial<Mods> {
  const out: Partial<Mods> = {};
  for (const k of Object.keys(NO_MODS) as (keyof Mods)[]) if (JSON.stringify(m[k]) !== JSON.stringify(NO_MODS[k])) (out as Record<string, unknown>)[k] = m[k];
  return out;
}

/** What relics and skills change on the field itself (pegs, the bucket): in a co-op level these come from both
 *  players onto the one field (see fieldSources in wildwood.ts); everything else counts for its owner's shots only. */
export const FIELD_PARTS = ['extraOrange', 'orangeChance', 'extraGreen', 'gold', 'bomb', 'ice', 'portal', 'extraPurple', 'shotPegs', 'stagePegs',
  'respawn', 'redRemoveBad', 'bucketSpeed', 'bucketScale'] as const;
export type FieldPart = Partial<Pick<Mods, (typeof FIELD_PARTS)[number]>>;

/** The field part of a set of mods: only what differs from the defaults. */
export function fieldPart(m: Mods): FieldPart {
  const out: Record<string, unknown> = {};
  for (const k of FIELD_PARTS) if (JSON.stringify(m[k]) !== JSON.stringify(NO_MODS[k])) out[k] = JSON.parse(JSON.stringify(m[k]));
  return out as FieldPart;
}

/** Adds a field part (one relic's or skill's, possibly sent by the other device) to `into`: counts add up, factors
 *  (default 1) multiply, per-kind counts add up, lists join. Anything that is not of the right shape is left out, so a
 *  broken part never takes pegs or the bucket away. */
export function addFieldPart(into: Partial<Mods>, part: unknown) {
  if (!part || typeof part !== 'object' || Array.isArray(part)) return;
  const p = part as Record<string, unknown>, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const kind = (k: unknown): k is PegColor => (PEG_KINDS as readonly unknown[]).includes(k);
  const m = into as unknown as Record<string, unknown>;
  for (const k of FIELD_PARTS) {
    const v = p[k], d = NO_MODS[k];
    if (v === undefined) continue;
    if (m[k] === undefined) m[k] = JSON.parse(JSON.stringify(d));
    if (typeof d === 'number') {
      if (!num(v)) continue;
      if (d === 1) { if (v > 0 && v < 10) m[k] = (m[k] as number) * v; }
      else m[k] = (m[k] as number) + Math.max(0, Math.min(50, Math.floor(v)));
    } else if (k === 'shotPegs' || k === 'stagePegs') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rec = m[k] as Partial<Record<PegColor, number>>;
      for (const [c, n] of Object.entries(v)) if (kind(c) && num(n) && n > 0) rec[c] = (rec[c] ?? 0) + Math.min(50, Math.floor(n));
    } else if (k === 'orangeChance' && Array.isArray(v)) {
      for (const r of v) if (num(r?.n) && num(r?.chance) && r.n > 0 && r.chance > 0) (m[k] as Mods['orangeChance']).push({ n: Math.min(50, Math.floor(r.n)), chance: Math.min(100, r.chance) });
    } else if (k === 'respawn' && Array.isArray(v)) {
      for (const r of v) if (kind(r?.color) && num(r?.chance) && num(r?.every)) (m[k] as Mods['respawn']).push({ color: r.color, chance: Math.max(0, Math.min(1, r.chance)), every: Math.max(1, Math.floor(r.every)), same: !!r.same });
    }
  }
}

/** Points for a peg kind before the multiplier. */
export const SPECIAL_POINTS = { gold: 250, bomb: 50, ice: 300, portal: 50 } as const;
/** coins (the Wildwood Run currency, stored as coins) for each gold peg */
export const GOLD_COINS = 3;
