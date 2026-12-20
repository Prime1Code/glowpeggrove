// The rules of a game in numbers and shapes: peg and ball types, field sizes, physics constants, scoring steps,
// boss and red-peg tables, and what goes over the wire in an online duel. The Game class (Game.ts) plays by them.

import { World, type Body } from 'planck';
import { FIELD_H, FIELD_W, type BossAbility, type BossDef, type PegDef } from '../levels';
import { type PowerId } from '../heroes';
import { type Mods } from './mods';
export type PegKind = 'blue' | 'orange' | 'green' | 'purple' | 'gold' | 'bomb' | 'ice' | 'portal' | 'boss' | 'red';

/** Co-op red peg: its wheel picks a mod for the next shot (the partner's, as the players take turns). */
export type RedMod = 'stun' | 'bloom' | 'giant' | 'gift' | 'bigbucket' | 'spark' | 'clover' | 'breaker' | 'buddy' | 'magnet' | 'surge'
  | 'heal' | 'fog' | 'armor' | 'smallbucket' | 'shuffle' | 'racing' | 'leaky' | 'iron';
/** In wheel order (good and bad mixed); a good one comes up three times in four (see RED_GOOD), and always after a bad one. */
export const RED_MODS: { id: RedMod; name: string; short: string; good: boolean; desc: string }[] = [
  { id: 'stun', name: 'Boss Stun', short: 'Stun', good: true, desc: 'The boss stands frozen, its shields drop and every hit does double damage.' },
  { id: 'heal', name: 'Boss Heals', short: 'Heal', good: false, desc: 'The boss heals 3 hit points.' },
  { id: 'bloom', name: 'Orange Bloom', short: 'Bloom', good: true, desc: 'Three blue pegs blossom orange.' },
  { id: 'fog', name: 'Fog', short: 'Fog', good: false, desc: 'No aim line for this shot.' },
  { id: 'giant', name: 'Giant Ball', short: 'Giant', good: true, desc: 'A ball almost twice the size.' },
  { id: 'armor', name: 'Crystal Armor', short: 'Armor', good: false, desc: 'The boss wears a crystal shield: the first hit only breaks it.' },
  { id: 'gift', name: 'Gift', short: 'Gift', good: true, desc: 'One ball more.' },
  { id: 'smallbucket', name: 'Shrunken Bucket', short: 'Shrunk', good: false, desc: 'The bucket is half as wide.' },
  { id: 'bigbucket', name: 'Big Bucket', short: 'Bucket', good: true, desc: 'A bucket half as wide again.' },
  { id: 'shuffle', name: 'Orange Shuffle', short: 'Shuffle', good: false, desc: 'The orange pegs swap places with blue ones.' },
  { id: 'spark', name: 'Spark Storm', short: 'Sparks', good: true, desc: 'Every orange spark hurts the boss 3 times instead of 2.' },
  { id: 'racing', name: 'Racing Bucket', short: 'Racing', good: false, desc: 'The bucket moves much faster.' },
  { id: 'clover', name: 'Lucky Clover', short: 'Clover', good: true, desc: 'Every point of this shot counts double.' },
  { id: 'leaky', name: 'Leaky Bucket', short: 'Leaky', good: false, desc: 'A bucket catch gives no free ball.' },
  { id: 'breaker', name: 'Shield Breaker', short: 'Breaker', good: true, desc: 'Every crystal shield on the field shatters.' },
  { id: 'iron', name: 'Iron Crystals', short: 'Iron', good: false, desc: 'Six pegs grow crystal shields.' },
  { id: 'buddy', name: 'Orange Buddy', short: 'Buddy', good: true, desc: 'Every orange peg the ball touches sends a spark to another orange peg and lights it too.' },
  { id: 'magnet', name: 'Magnet Ball', short: 'Magnet', good: true, desc: 'The ball is drawn towards orange pegs and the boss.' },
  { id: 'surge', name: 'Multiplier Surge', short: 'Surge', good: true, desc: 'The multiplier is one step higher for this shot.' },
];
/** a mastery boss's curses on the next shot, as its banner says them */
export const CURSE_TEXT: Partial<Record<BossAbility, string>> = {
  fog: 'casts a fog over the next shot', shrink: 'shrinks the bucket for the next shot', racing: 'sets the bucket racing for the next shot', leaky: 'cracks the bucket: no free ball next shot',
};
/** every boss's skills: one per skill call (at each third of its health; with mastery also every few shots), in an
 *  order shuffled for each fight, none twice before all have come */
export const BOSS_SKILLS: BossAbility[] = ['shields', 'regrow', 'armor', 'shuffle', 'heal', 'fog', 'shrink', 'racing', 'leaky', 'crystals'];
/** red wheel mods that only touch a boss: left off the wheel on levels without one (a relic's red pegs) */
export const BOSS_ONLY: RedMod[] = ['stun', 'heal', 'armor', 'spark'];
/** chance that the red wheel lands on a good mod (mastery: two in three, see Game.redGood) */
export const RED_GOOD = 3 / 4;
/** mods on one fight's wheel: two thirds of them good */
export const RED_POOL = 7;
export const redMod = (id: RedMod) => RED_MODS.find((m) => m.id === id)!;
/** Giant Ball radius, Big Bucket half width */
export const GIANT_R = 0.34;
export const BIG_BUCKET_HALF = 3.2;
export const SMALL_BUCKET_HALF = 1.1;
/** Racing Bucket: how much faster it sweeps; Magnet Ball: its pull (field units / s²) */
export const RACING = 1.7;
export const MAGNET = 6;
/** powers that are stored as charges for later shots (the others act at once) */
export const CHARGED_POWERS: PowerId[] = ['farsight', 'emberball', 'lilypad', 'vinechain', 'shadowstep', 'flippers', 'arrow'];

export interface Peg {
  id: number;
  def: PegDef;
  kind: PegKind;
  body: Body | null;
  x: number;
  y: number;
  angle: number;
  lit: boolean;
  litAt: number;
  removed: boolean;
  removing: number; // >0 while dissolve anim plays
  touchCount: number;
  /** 1 while the crystal shield is intact (shield pegs only) */
  shield: number;
  /** wears a crystal shield (from the level, a curse, an ice peg or a boss's rage) */
  shielded: boolean;
  /** portal: the id of the other end */
  partner?: number;
  /** purple from a relic: stays purple instead of moving on every turn */
  fixed?: boolean;
}

export interface Ball {
  body: Body;
  fire: boolean;
  alive: boolean;
  slowTime: number;
  age: number;
  /** its age when it last lit a peg or hurt a boss */
  lastNew?: number;
  /** noclip fallback: drifted too long without lighting anything, it falls through the pegs to the bottom */
  noclip?: boolean;
  /** a ball clone (Twin Spark, Fork Shot, Hydra, Twin Flame): it glows, and Fork Shot's last-ball split does not go off for it */
  clone: boolean;
  lastHitX: number;
  lastHitY: number;
  hasHit: boolean;
  /** has bounced off a flipper (its speed is capped from then on) */
  flipped?: boolean;
  /** touched a wall since its last peg hit (for bank shots) */
  banked?: boolean;
  /** carries a charged Piercing Arrow, loosed at its first peg contact */
  arrow?: boolean;
  /** Giant Ball, or an Emberball grown by Wildfire: its radius (else the usual one, FIRE_R for an Emberball) */
  r?: number;
  /** game time of its last bounce off the lily pad (a quick second touch is the same bounce) */
  lilyAt?: number;
  /** game time of its last boss hit (a contact hurts the boss once, not every step) */
  bossAt?: number;
  /** position before the latest physics step (for render interpolation) */
  prevX: number;
  prevY: number;
}

/** A boss on the field: its peg, its kind, hit points, rage thirds reached, last hit and rages still due. */
export interface Boss { peg: Peg; def: BossDef; hp: number; max: number; phase: number; flash: number; rage: number; /** skill calls made so far */ turn: number; /** its skills in this fight's order */ abilities: BossAbility[] }

export type GameState = 'aim' | 'shot' | 'clearing' | 'finale' | 'won' | 'lost';

export interface GameEvents {
  pegHit(peg: Peg, points: number, hitIndex: number): void;
  pegRemoved(peg: Peg): void;
  shoot(x: number, y: number, angle: number): void;
  freeBall(reason: string, x: number, y: number): void;
  power(id: PowerId, x: number, y: number): void;
  popup(text: string, x: number, y: number, color: string, big?: boolean): void;
  grandFinale(peg: Peg): void;
  finaleBowl(points: number, bowlIndex: number): void;
  /** a trick (Orange Rush, Whirlwind ...) */
  trickShot(name: string, points: number, x: number, y: number): void;
  slowMo(on: boolean, x: number, y: number): void;
  turnStart(): void;
  won(): void;
  lost(): void;
  bucketCatch(x: number, y: number): void;
  ballOut(x: number): void;
  /** The shot touched no peg: a coin is tossed for a free ball (result already decided). */
  /** clover: the Four-Leaf Clover decides this toss (it is always won) */
  coinFlip(win: boolean, clover?: boolean): void;
  wallBounce(x: number, y: number, speed: number): void;
  /** A ball cracked a peg's crystal shield (the peg itself is not lit yet). */
  shieldBreak(peg: Peg): void;
  /** Captain's Wheel: the wheel starts turning and will stop on LUCKY_WHEEL[index]. */
  luckySpin(index: number, x: number, y: number): void;
  /** a red peg: its wheel starts turning and will stop on RED_MODS[index] */
  redSpin?(index: number, x: number, y: number): void;
  /** a red peg's mod takes effect: for the turn now starting */
  modStart?(mod: RedMod): void;
  /** pegs changed colour, or came back in a colour (see Game.kindWatch): each with the kind it showed before. `why`:
   *  'wheel' (the red wheel's mod for this turn), 'boss' (a boss's skill, a co-op wave, new orange pegs), 'relic'
   *  (relics and skills: pegs that come back or turn each turn) */
  pegsTurned?(list: { peg: Peg; from: PegKind }[], why: 'wheel' | 'boss' | 'relic'): void;
  /** Every peg was hit before the Grand Finale: bonus points. */
  acedBonus(points: number): void;
  /** level cleared with only a few balls: the Sharpshooter bonus */
  sharpshooter(points: number, shots: number): void;
  flipper(): void;
  /** online duel: the watcher's replay differed from the shooter's game and was corrected */
  resynced?(): void;
  /** the boss took damage (points already scored) */
  bossHit?(dmg: number, hp: number, max: number, x: number, y: number, points: number, index: number): void;
  /** the boss lost another third of its hit points and does something about it */
  bossRage?(text: string, x: number, y: number, kicker?: string): void;
  /** a special peg went off: a bomb blast, a portal jump, gold */
  special?(kind: 'gold' | 'bomb' | 'portal', x: number, y: number, x2?: number, y2?: number): void;
}

export const BALL_R = 0.19;
/** Emberball: a big meteor that can burn through several pegs side by side */
export const FIRE_R = 0.42;
/** Piercing Arrow flight speed (field units per second) */
export const ARROW_SPEED = 28;
export const PEG_R = 0.24;
export const BRICK_T = 0.3;
export type LinkKind = 'vine' | 'star' | 'arrow' | 'spark' | 'blast' | 'buddy';
export const CANNON = { x: FIELD_W / 2, y: FIELD_H - 0.3 };
/** Aim limit either side of straight down: a little above horizontal, so the top corners are reachable. */
export const AIM_MAX = 1.68;
export const LAUNCH_SPEED = 15.5;
export const GRAVITY = 12.5;
export const BUCKET_Y = 0.42;
/** top of the bucket's rim posts */
export const BUCKET_TOP = 0.97;
export const BUCKET_HALF = 2.1;
/** The bucket's top speed (its normal sweep peaks at about 3.9): it glides aside for the flippers and back. */
export const BUCKET_MAX_V = 6;
/** Size of the launcher sprites; the barrel's muzzle sits 1.5 * LAUNCHER_SCALE from the pivot. */
export const LAUNCHER_SCALE = 1.15;
export const FINALE_BOWLS = [10000, 25000, 100000, 25000, 10000];
/** Captain Brine's Tide Paddles: tapering paddles in the bottom corners, pivot right on the side wall (so no ball can
 *  rest in a pocket next to it); angles of the left one (the right is mirrored). Height and length are worked out per
 *  level (see flipperGeom) so the paddles never cover a peg, not even at the top of their swing. */
export const FLIPPER = { px: 0, r0: 0.3, r1: 0.14, rest: -0.12, up: 0.36 };
export type FlipperGeom = typeof FLIPPER & { py: number; len: number; /** the bucket keeps its centre this far from the walls */ bucketMin: number };
/** Captain's Wheel wheel, clockwise from the top. */
export type LuckyOutcome = PowerId | 'freeball' | 'jackpot';
/** A place on the field (a peg, or where the bucket caught a ball): where a Captain's Wheel starts and its power goes off. */
export interface Spot { x: number; y: number }
export const LUCKY_WHEEL: LuckyOutcome[] = ['twinspark', 'jackpot', 'rumble', 'farsight', 'starfall', 'freeball', 'arrow', 'emberball', 'vinechain', 'flippers', 'shadowstep'];
export const LUCKY_JACKPOT = 25000;
/** Shadow Step: each further return in a shot (another charge or Night Veil) leaves the rift turned this much more
 *  (radians, 12°), by turns one way and the other. */
export const SHADOW_TURN = (12 * Math.PI) / 180;
/** Brine's flippers swing at most this many times per shot. */
export const MAX_FLIPS = 5;
/** Many orange pegs in one shot (any way they light); each step pays its own bonus once per shot.
 *  In random play 5+ oranges happen in about 4% of shots, 7+ in 0.8%, 10+ in 0.1%. */
export const ORANGE_RUSH = [
  { n: 5, name: 'Orange Rush', pts: 10000 },
  { n: 7, name: 'Orange Frenzy', pts: 15000 },
  { n: 10, name: 'Orange Avalanche', pts: 25000 },
];
/** Many pegs hit by the ball itself within a blink (whirling through a wheel, rattling down a
 *  column); powers and the fireball do not count. 5 hits in the window happen in under 1% of shots. */
export const WHIRL_WINDOW = 0.45;
export const WHIRLWIND = [
  { n: 5, name: 'Whirlwind', pts: 7500 },
  { n: 7, name: 'Tornado', pts: 12500 },
  { n: 9, name: 'Hurricane', pts: 20000 },
];
/** Length of the plain aim guide (field units; the field is 20 × 15). */
export const GUIDE_LEN = 5;
/** Bonus for hitting every peg before the Grand Finale lights the rest. */
export const ACED_BONUS = 50000;
/** Vine Chain: each peg the ball hits sprouts 2 to 4 vines (at random) */
/** Rumble Burst: pegs this close to the green peg light up (relics scale it, `Mods.rumbleRadius`) */
export const RUMBLE_RADIUS = 2.7;
export const VINE_PER_HIT: [number, number] = [2, 4];
/** Sharpshooter bonus by balls shot to clear a level (1 ball, 2 balls, ...) */
export const SHARPSHOOTER = [120000, 60000, 30000, 15000, 5000];
/** physics step (game seconds) */
export const DT = 1 / 120;
/** co-op: the field grows back by WAVE_SIZE of its pegs once fewer than WAVE_BELOW of them are left */
export const WAVE_BELOW = 0.2, WAVE_SIZE = 0.3;

export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BodyState = { x: number; y: number; a: number; vx: number; vy: number; w: number };
/** Everything that moves on its own (bucket, moving pegs) at one instant. */
export type KinState = { time: number; bucket: { x: number; y: number; vx: number; vy: number }; pegs: Map<number, BodyState>; lag: number };
/** Online duel: what the device whose turn it is did, stamped with the physics step it happened at. */
export type NetEvent =
  | { t: 'shoot'; s: number; a: number; st: WireKin }
  | { t: 'flip'; s: number; h: boolean }
  | { t: 'spin'; s: number }
  | { t: 'shotEnd'; s: number; d: Digest }
  | { t: 'end'; s: number; d: Digest }
  | { t: 'ck'; s: number; b: number[][]; f: number[] };
/** The moving parts of a KinState as they travel (static pegs are the same on both devices). */
export type WireKin = { time: number; bucket: [number, number, number, number]; pegs: number[][]; lag?: number };
/** Everything a turn decides, to check both devices agree (and to fix the watcher if not). */
export type Digest = {
  sides: DuelSide[]; lit: number[]; removed: number[]; broken: number[]; state: GameState;
  /** the Grand Finale has started */
  finale: boolean;
  /** solo games (replays): the player's own values */
  solo?: { score: number; balls: number; charges: number; spun: PowerId | null; chain?: { power: PowerId; n: number }[]; stats: GameStats; coins: number };
  /** boss hit points, pegs that wear a shield */
  boss?: number; shielded?: number[];
  /** each boss's hit points (a level with more than one boss) */
  bosses?: number[];
  /** each player's reward counts (rules with `every` or `chance`, see rewards.ts) */
  rw?: { t: number[]; c: number[] }[];
  /** red pegs: still to come, the mod won, the mod in force, the bosses' lag (ms) */
  red?: [number, string, string, number, number, number?];
  /** co-op mastery: each boss's next ability, and where the orange pegs are (bosses shuffle and shed them) */
  bt?: number[]; orange?: number[];
  /** co-op mastery: the boss's curses cast (for the next shot) and in force */
  cu?: [string, string];
  /** co-op: where the green pegs are and how often the field has grown back */
  gr?: number[]; wv?: number;
  /** co-op without red pegs: how far the bucket is shifted (ms of its path; its speed changes with the player) */
  bo?: number;
};
/**
 * Online duel: the device whose turn it is plays as usual and reports what it does; the other replays it
 * step for step a moment later (same seed, same physics), so both show the same game.
 */
export interface NetLink {
  /** the other player is shooting: this device replays their turn */
  readonly watching: boolean;
  /** watcher: the step to be at by now (follows the shooter at a short delay) */
  target(): number;
  /** watcher: run whatever the shooter did at this step (before the next step) */
  due(step: number): void;
  /** shooter: report something that happened */
  local(e: NetEvent): void;
}
export type BuiltWorld = { world: World; bucket: Body; bodies: Map<Peg, Body>; movers: [PegDef, Body][]; lily: Body | null; flippers: Body[] };

export type Tag = { type: 'peg'; peg: Peg } | { type: 'ball'; ball: Ball } | { type: 'wall' } | { type: 'bucket' } | { type: 'bucketSensor' } | { type: 'lily' } | { type: 'flipper' };

export const newStats = () => ({
  pegsHit: 0, longShots: 0, freeBalls: 0, biggestShot: 0, powers: 0, ballBonus: 0,
  shots: 0, bucket: 0, coinWins: 0, purple: 0, maxCombo: 0, bankShots: 0, bowl: 0,
  /** green pegs lit, and how many the level had */
  greens: 0, greenTotal: 0,
  shields: 0, perfect: 0, sharpshooter: 0, rushes: 0, whirls: 0,
  /** orange pegs this player lit (Duel: drives their own multiplier) */
  orange: 0,
  /** damage dealt to a boss, gold pegs, bombs set off */
  boss: 0, gold: 0, bombs: 0,
});
export type GameStats = ReturnType<typeof newStats>;

/** Duel: one side of the table. The active side's values live in the Game's own fields. */
export interface DuelSide {
  heroId: string;
  score: number;
  balls: number;
  charges: number;
  spun: PowerId | null;
  /** Captain's Wheel: charged powers waiting their turn (Game.spunChain), only while there are any */
  chain?: { power: PowerId; n: number }[];
  lily: boolean;
  stats: GameStats;
  /** Wildwood co-op: coins this player picked up */
  coins?: number;
}
/** Wildwood co-op: what a player's curses do to the field, on that player's own turns only: the bucket's speed
 *  factor (Racing Bucket) and how many pegs wear their crystal shields (Iron Crystals). */
export interface SideCurse { bucketSpeed?: number; shieldExtra?: number }
/** Wildwood co-op: rule changes that belong to the field, the same for both players (the rest follow whoever shoots). */
export const FIELD_MODS: (keyof Mods)[] = ['target', 'morePegs', 'shieldExtra', 'extraOrange', 'orangeChance', 'extraGreen', 'gold', 'bomb', 'ice', 'portal',
  'extraPurple', 'shotPegs', 'stagePegs', 'respawn', 'redRemoveBad', 'bossHp', 'bossEvery', 'bucketSpeed', 'bucketScale'];
