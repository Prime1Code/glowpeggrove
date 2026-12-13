import { World, Vec2, Circle, Box, Edge, Polygon, type Body, type Fixture, type Contact } from 'planck';
import { FIELD_H, FIELD_W, type BossAbility, type BossDef, type LevelDef, type PegDef } from '../levels';
import { heroById, type Hero, type PowerId } from '../heroes';
import type { LevelSnapshot } from '../storage';
import { GOLD_COINS, SPECIAL_POINTS, mods as fullMods, type Mods, type PegColor } from './mods';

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
const CURSE_TEXT: Partial<Record<BossAbility, string>> = {
  fog: 'casts a fog over the next shot', shrink: 'shrinks the bucket for the next shot', racing: 'sets the bucket racing for the next shot', leaky: 'cracks the bucket: no free ball next shot',
};
/** every boss's skills: one per skill call (at each third of its health; with mastery also every few shots), in an
 *  order shuffled for each fight, none twice before all have come */
export const BOSS_SKILLS: BossAbility[] = ['shields', 'regrow', 'armor', 'shuffle', 'heal', 'fog', 'shrink', 'racing', 'leaky', 'crystals'];
/** names of the boss abilities (mastery sheet, README) */
export const ABILITY_NAMES: Record<BossAbility, string> = {
  shields: 'crystal shields', regrow: 'regrowing pegs', armor: 'crystal armor', shuffle: 'orange shuffle',
  heal: 'healing (when it rages)', fog: 'fog on the next shot', shrink: 'a shrunken bucket', racing: 'a racing bucket', leaky: 'a leaky bucket', crystals: 'crystals all over the field',
};
/** red wheel mods that only touch a boss: left off the wheel on levels without one (a relic's red pegs) */
const BOSS_ONLY: RedMod[] = ['stun', 'heal', 'armor', 'spark'];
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
const RACING = 1.7;
const MAGNET = 6;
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
  wisp: boolean;
  lastHitX: number;
  lastHitY: number;
  hasHit: boolean;
  /** has bounced off a flipper (its speed is capped from then on) */
  flipped?: boolean;
  /** touched a wall since its last peg hit (for bank shots) */
  banked?: boolean;
  /** carries a charged Piercing Arrow, loosed at its first peg contact */
  arrow?: boolean;
  /** Giant Ball: its radius (else the usual one) */
  r?: number;
  /** game time of its last boss hit (a contact hurts the boss once, not every step) */
  bossAt?: number;
  /** position before the latest physics step (for render interpolation) */
  prevX: number;
  prevY: number;
}

/** A boss on the field: its peg, its kind, hit points, rage thirds reached, last hit and rages still due. */
export interface Boss { peg: Peg; def: BossDef; hp: number; max: number; phase: number; flash: number; rage: number; /** skill calls made so far */ turn: number; /** its skills in this fight's order */ abilities: BossAbility[] }

export type GameState = 'aim' | 'shot' | 'clearing' | 'fever' | 'won' | 'lost';

export interface GameEvents {
  pegHit(peg: Peg, points: number, hitIndex: number): void;
  pegRemoved(peg: Peg): void;
  shoot(x: number, y: number, angle: number): void;
  freeBall(reason: string, x: number, y: number): void;
  power(id: PowerId, x: number, y: number): void;
  popup(text: string, x: number, y: number, color: string, big?: boolean): void;
  extremeFever(peg: Peg): void;
  feverBowl(points: number, bowlIndex: number): void;
  /** a style shot (Orange Rush, Whirlwind ...) */
  styleShot(name: string, points: number, x: number, y: number): void;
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
  /** Lucky Spin: the wheel starts turning and will stop on LUCKY_WHEEL[index]. */
  luckySpin(index: number, x: number, y: number): void;
  /** a red peg: its wheel starts turning and will stop on RED_MODS[index] */
  redSpin?(index: number, x: number, y: number): void;
  /** a red peg's mod takes effect: for the turn now starting */
  modStart?(mod: RedMod): void;
  /** Every peg was hit before the fever celebration: bonus points. */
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
const BUCKET_MAX_V = 6;
/** Size of the launcher sprites; the barrel's muzzle sits 1.5 * LAUNCHER_SCALE from the pivot. */
export const LAUNCHER_SCALE = 1.15;
export const FEVER_BOWLS = [10000, 25000, 100000, 25000, 10000];
/** Captain Brine's flippers: tapering paddles in the bottom corners, pivot right on the side wall (so no ball can
 *  rest in a pocket next to it); angles of the left one (the right is mirrored). Height and length are worked out per
 *  level (see flipperGeom) so the paddles never cover a peg, not even at the top of their swing. */
export const FLIPPER = { px: 0, r0: 0.3, r1: 0.14, rest: -0.12, up: 0.36 };
export type FlipperGeom = typeof FLIPPER & { py: number; len: number; /** the bucket keeps its centre this far from the walls */ bucketMin: number };
/** Lucky Spin wheel, clockwise from the top. */
export type LuckyOutcome = PowerId | 'freeball' | 'jackpot';
export const LUCKY_WHEEL: LuckyOutcome[] = ['twinspark', 'jackpot', 'rumble', 'farsight', 'starfall', 'freeball', 'arrow', 'emberball', 'vinechain', 'flippers'];
export const LUCKY_JACKPOT = 25000;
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
/** Bonus for hitting every peg before the fever celebration lights the rest. */
export const ACED_BONUS = 50000;
/** Vine Chain: each peg the ball hits sprouts 2 to 4 vines (at random) */
export const VINE_PER_HIT: [number, number] = [2, 4];
/** Sharpshooter bonus by balls shot to clear a level (1 ball, 2 balls, ...) */
export const SHARPSHOOTER = [120000, 60000, 30000, 15000, 5000];
/** physics step (game seconds) */
export const DT = 1 / 120;
/** co-op: the field grows back by WAVE_SIZE of its pegs once fewer than WAVE_BELOW of them are left */
export const WAVE_BELOW = 0.2, WAVE_SIZE = 0.3;

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type BodyState = { x: number; y: number; a: number; vx: number; vy: number; w: number };
/** Everything that moves on its own (bucket, moving pegs) at one instant. */
type KinState = { time: number; bucket: { x: number; y: number; vx: number; vy: number }; pegs: Map<number, BodyState>; lag: number };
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
  sides: DuelSide[]; lit: number[]; removed: number[]; broken: number[]; state: GameState; fever: boolean;
  /** solo games (replays): the player's own values */
  solo?: { score: number; balls: number; charges: number; spun: PowerId | null; stats: GameStats; coins: number };
  /** boss hit points, pegs that wear a shield */
  boss?: number; shielded?: number[];
  /** each boss's hit points (a level with more than one boss) */
  bosses?: number[];
  /** red pegs: still to come, the mod won, the mod in force, the bosses' lag (ms) */
  red?: [number, string, string, number, number, number?];
  /** co-op mastery: each boss's next ability, and where the orange pegs are (bosses shuffle and shed them) */
  bt?: number[]; orange?: number[];
  /** co-op mastery: the boss's curses cast (for the next shot) and in force */
  cu?: [string, string];
  /** co-op: where the green pegs are and how often the field has grown back */
  gr?: number[]; wv?: number;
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
type BuiltWorld = { world: World; bucket: Body; bodies: Map<Peg, Body>; movers: [PegDef, Body][]; lily: Body | null; flippers: Body[] };

type Tag = { type: 'peg'; peg: Peg } | { type: 'ball'; ball: Ball } | { type: 'wall' } | { type: 'bucket' } | { type: 'bucketSensor' } | { type: 'lily' } | { type: 'flipper' };

const newStats = () => ({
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
  lily: boolean;
  stats: GameStats;
  /** Wildwood co-op: coins this player picked up */
  coins?: number;
}
/** Wildwood co-op: rule changes that belong to the field, the same for both players (the rest follow whoever shoots). */
const FIELD_MODS: (keyof Mods)[] = ['target', 'morePegs', 'shieldExtra', 'extraOrange', 'extraGreen', 'gold', 'bomb', 'ice', 'portal',
  'extraPurple', 'shotPegs', 'stagePegs', 'respawn', 'redRemoveBad', 'bossHp', 'bossEvery', 'bucketSpeed', 'bucketScale'];

export class Game {
  world!: World;
  level: LevelDef;
  hero: Hero;
  pegs: Peg[] = [];
  balls: Ball[] = [];
  state: GameState = 'aim';
  aimAngle = 0; // 0 = straight down, +right
  ballsLeft: number;
  score = 0;
  shotScore = 0;
  shotHits = 0;
  /** this shot: oranges lit, ball hits in the last blink, style steps already paid */
  private shotOrange = 0;
  /** a boss level: an orange peg sent its spark this shot, so a purple peg hit later in the shot hurts the boss too */
  private shotSpark = false;
  private rapid: number[] = [];
  private rushStep = 0;
  private whirlStep = 0;
  shotIndex = 0;
  time = 0;
  timeScale = 1;
  /** fraction of a physics step elapsed since the last one, for render interpolation */
  interp = 0;
  private feverHold = 0;
  bucketPrevX = FIELD_W / 2;
  /** interpolated draw position of a ball */
  ballDrawPos(b: Ball) {
    const q = b.body.getPosition(), k = this.interp;
    return { x: b.prevX + (q.x - b.prevX) * k, y: b.prevY + (q.y - b.prevY) * k };
  }
  get bucketDrawX() { return this.bucketPrevX + (this.bucketX - this.bucketPrevX) * this.interp; }
  orangeTotal: number;
  bucketX = FIELD_W / 2;
  bucketBody!: Body;
  lilyBody: Body | null = null;
  lilyActive = false;
  powerCharges = 0; // generic charge counter per hero
  /** Lucky Spin: the power the charges currently belong to (null = the hero's own power) */
  spunPower: PowerId | null = null;
  /** the power that `powerCharges` counts */
  get chargePower(): PowerId { return this.spunPower ?? this.hero.power; }
  /** flippers are up for the current shot */
  flippersOn = false;
  flipperBodies: Body[] = [];
  /** this level's flipper size and position */
  readonly flip: FlipperGeom;
  /** player holds the flip button */
  flipHeld = false;
  /** flips left in this shot (the flippers swing at most MAX_FLIPS times per shot) */
  flipsLeft = MAX_FLIPS;
  /** Lucky Spin: real seconds the wheel still turns (the game nearly stands still meanwhile) */
  spinHold = 0;
  private spinPending: { outcome: LuckyOutcome; peg: Peg; ball: Ball | null } | null = null;
  /** Endless mode: balls left after a cleared level carry over instead of being cashed in */
  carryBalls = false;
  activePowerShot: PowerId | null = null;
  slowMoActive = false;
  slowMoTarget: Peg | null = null;
  freeBallThresholdsHit = 0;
  feverActive = false;
  feverBowlHit = -1;
  /** Wildwood skills that work once per level */
  private lastSplitUsed = false;
  /** Hydra has sent its second ball this shot */
  private hydraUsed = false;
  /** Shadow Step returns left in this shot without a charge (a relic) */
  private shadowFree = 0;
  /** per split relic: hits of its kind in this shot */
  private splitCount: number[] = [];
  private echoUsed = false;
  stats: GameStats = newStats();
  /** Duel mode: two players take turns on one field (null in every other mode) */
  duel: { sides: DuelSide[]; turn: number } | null = null;
  /** every peg was hit before the fever celebration lit the rest */
  aced = false;
  /** Balls still to be cashed in after a won level (GameView animates the tally). */
  ballBonusLeft = 0;
  static readonly BALL_BONUS = 10000;
  private shotTouches = 0;
  private coinHold = 0;
  private coinWin = false;
  private rng: () => number;
  /** the level's random seed (orange pegs, coin tosses ...): a replay starts from the same one */
  readonly seed: number;
  private acc = 0;
  private toDestroy: Body[] = [];
  private removeQueue: Peg[] = [];
  private removeTimer = 0;
  private pendingFreeBalls: { reason: string; x: number; y: number }[] = [];
  private shotEndTimer = 0;
  settingsSlowMo = true;
  /** physics steps since the level began (the online duel's clock) */
  step = 0;
  /** online duel link (null offline) */
  net: NetLink | null = null;
  /** sees everything that happens, this device's own shots and the other player's as they are replayed (a replay recording) */
  tap: ((e: NetEvent) => void) | null = null;
  /** This device did something: tell the other device (online) and the recording. */
  private report(e: NetEvent) {
    this.net?.local(e);
    this.tap?.(e);
  }
  private wasWatching = false;
  private shotEnded = false;
  /** rule changes (relics, curses, the rule of the day); all neutral by default */
  mods: Mods;
  /** Wildwood co-op: each player's own rule changes (their relics, skills and curses), in force on their own turns */
  sideMods: Mods[] | null = null;
  /** Wildwood Run currency picked up in this level (gold pegs) */
  coins = 0;
  /** the bosses of a boss level (their pegs are in `pegs` as kind 'boss'); most have one, a twin map two */
  bosses: Boss[] = [];
  /** the boss: the first one still standing (once all have fallen, the last one) */
  get boss(): Boss | null {
    return this.bosses.find((b) => b.hp > 0) ?? this.bosses[this.bosses.length - 1] ?? null;
  }
  /** all bosses' hit points together, and their total */
  get bossHp() { return this.bosses.reduce((a, b) => a + b.hp, 0); }
  get bossMax() { return this.bosses.reduce((a, b) => a + b.max, 0); }
  /** the bosses' names: "The Sun Warden & The Moon Warden" */
  get bossName() { return this.bosses.map((b) => b.def.name).join(' & '); }
  /** the standing boss closest to a point (where an orange peg's spark flies) */
  private nearBoss(x: number, y: number) {
    let best: Boss | null = null, d = Infinity;
    for (const b of this.bosses) {
      if (b.hp <= 0) continue;
      const e = Math.hypot(b.peg.x - x, b.peg.y - y);
      if (e < d) { d = e; best = b; }
    }
    return best;
  }
  /** Co-op: both players fight the same boss and win or lose together */
  coop = false;
  /** red pegs still to appear (one at a time, it moves every turn like the purple one) */
  redLeft = 0;
  /** the last red peg wheel of this fight landed on a bad mod: the next one lands on a good one */
  redLastBad = false;
  /** this fight's red wheel (see pickRedPool) */
  redPool: RedMod[];
  /** co-op: how many times the field has grown back */
  waves = 0;
  /** a red peg's mod: won this turn (for the next one), and in force this turn */
  nextMod: RedMod | null = null;
  mod: RedMod | null = null;
  private redPending: { mod: RedMod; peg: Peg } | null = null;
  /** Boss Stun: how many seconds the bosses' motion is behind the clock (it catches up afterwards) */
  bossLag = 0;
  /** the bucket's half width (Big Bucket makes it wider) */
  get bucketHalf() {
    const big = this.mod === 'bigbucket', small = this.mod === 'smallbucket' || this.curses.includes('shrink');
    return (big && !small ? BIG_BUCKET_HALF : small && !big ? SMALL_BUCKET_HALF : BUCKET_HALF) * this.mods.bucketScale;
  }
  /** a mastery boss's curses: cast this turn (for the next shot), and in force this shot */
  nextCurses: BossAbility[] = [];
  curses: BossAbility[] = [];
  /** chance that a red wheel lands on a good mod (fairer odds against a mastery boss) */
  get redGood() { return this.level.masteryTier ? 2 / 3 : RED_GOOD; }
  /** how far in from the walls the bucket's centre swings (0 = the usual) */
  private bucketMin(flippers: boolean) {
    const extra = this.bucketHalf - BUCKET_HALF;
    return flippers ? this.flip.bucketMin + extra : extra !== 0 ? this.bucketHalf + 0.15 : 0;
  }
  /** the bucket's sweep: its speed, and a time offset that keeps it in place when the speed changes (Racing Bucket) */
  private bucketOff = 0;
  private bucketSpeedFor(m: RedMod | null, c: readonly BossAbility[]) { return this.mods.bucketSpeed * (m === 'racing' || c.includes('racing') ? RACING : 1); }
  get bucketSpeed() { return this.bucketSpeedFor(this.mod, this.curses); }
  /** the aim line is hidden (Fog) */
  get fogged() { return this.mod === 'fog' || this.curses.includes('fog'); }
  /** a Wildwood Run level ended because the score target was reached */
  targetMet = false;

  constructor(level: LevelDef, heroId: string, private ev: GameEvents, snapshot?: LevelSnapshot, seed?: number, mods?: Partial<Mods>) {
    this.mods = fullMods(mods);
    // Wildwood Run: more pegs, set into the level's free gaps before anything else looks at its pegs
    if (this.mods.morePegs > 0) level = Game.withMorePegs(level, this.mods.morePegs);
    this.level = level;
    this.hero = heroById(heroId);
    this.flip = Game.flipperGeom(level);
    this.seed = snapshot?.seed ?? seed ?? Math.floor(Math.random() * 1e9);
    this.rng = mulberry32(this.seed);
    this.ballsLeft = level.balls;
    this.redLeft = level.red ?? 0;

    // Pegs (anything that could ever touch the launcher's swing area is excluded)
    Game.playablePegs(level).forEach((def, id) => {
      const shielded = !!def.shield && def.shape === 'round' && !def.boss;
      const peg: Peg = { id, def, kind: def.boss ? 'boss' : 'blue', body: null, x: def.x, y: def.y, angle: def.angle ?? 0, lit: false, litAt: 0, removed: false, removing: 0, touchCount: 0, shield: shielded ? 1 : 0, shielded };
      this.pegs.push(peg);
      if (def.boss) { const hp = Math.round(def.boss.hp * this.mods.bossHp); this.bosses.push({ peg, def: def.boss, hp, max: hp, phase: 0, flash: -9, rage: 0, turn: 0, abilities: [] }); }
    });
    this.bosses.forEach((B, i) => { B.abilities = Game.bossSkills(this.seed, i); });
    this.redPool = level.red ? this.makeRedPool() : [];

    // Assign colours (or restore them from a snapshot)
    if (snapshot) {
      snapshot.orangeIds.forEach((i) => this.pegs[i] && (this.pegs[i].kind = 'orange'));
      snapshot.greenIds.forEach((i) => this.pegs[i] && (this.pegs[i].kind = 'green'));
      snapshot.removedPegs.forEach((i) => this.pegs[i] && (this.pegs[i].removed = true));
      snapshot.brokenShields?.forEach((i) => this.pegs[i] && (this.pegs[i].shield = 0));
      this.spunPower = (snapshot.spunPower as PowerId | undefined) ?? null;
      this.score = snapshot.score;
      this.ballsLeft = snapshot.balls;
      this.powerCharges = snapshot.powerCharges;
      this.shotIndex = snapshot.shotIndex;
      this.time = snapshot.time;
      this.rng = mulberry32(this.seed + this.shotIndex * 7919);
    } else {
      const idx = this.shuffle(this.pegs.filter((p) => !p.def.boss).map((p) => p.id));
      const nGreen = 2 + this.mods.extraGreen + (level.green ?? 0), nOrange = Math.min(idx.length - nGreen, level.orangeCount + this.mods.extraOrange);
      idx.slice(0, nOrange).forEach((i) => (this.pegs[i].kind = 'orange'));
      idx.slice(nOrange, nOrange + nGreen).forEach((i) => (this.pegs[i].kind = 'green'));
      this.assignSpecials();
      if (CHARGED_POWERS.includes(this.hero.power)) this.powerCharges = this.mods.startCharges;
    }
    this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
    this.stats.greenTotal = this.pegs.filter((p) => p.kind === 'green').length;

    this.bucketX = this.bucketPrevX = Game.bucketTargetX(this.time * this.mods.bucketSpeed);
    this.updateMovingPegs(0, true);
    const ws = this.buildWorld(this.captureState(), false);
    this.world = ws.world;
    this.bucketBody = ws.bucket;
    this.adoptWorld(ws);
    if (!snapshot) this.turnPegs();
    this.pickPurple();
    this.pickRed();
  }

  private static moreMemo = new Map<LevelDef, Map<number, LevelDef>>();
  /** The level with `share` of its pegs more: blue round pegs in the widest free gaps, in mirrored pairs (one on
   *  the middle line counts alone), each with room for a ball to pass on every side, clear of moving pegs' whole
   *  path, the cannon, the bucket's lane and the top rail. The same level and share always give the same pegs
   *  (replays and online games agree). */
  static withMorePegs(level: LevelDef, share: number): LevelDef {
    let byShare = Game.moreMemo.get(level);
    if (!byShare) Game.moreMemo.set(level, (byShare = new Map()));
    const hit = byShare.get(share);
    if (hit) return hit;
    // every point a peg of the level ever covers, with its radius
    const pts: number[][] = [];
    for (const def of Game.playablePegs(level)) {
      const m = def.motion, samples = m ? 36 : 1;
      for (let k = 0; k < samples; k++) {
        let cx = def.x, cy = def.y, rot = def.angle ?? 0;
        if (m?.type === 'orbit') {
          const a = (k / samples) * Math.PI * 2, dx = def.x - m.cx, dy = def.y - m.cy;
          cx = m.cx + dx * Math.cos(a) - dy * Math.sin(a); cy = m.cy + dx * Math.sin(a) + dy * Math.cos(a); rot += a;
        } else if (m?.type === 'slide') {
          const t = Math.sin((k / samples) * Math.PI * 2); cx += m.dx * t; cy += m.dy * t;
        }
        if (def.shape !== 'brick') { pts.push([cx, cy, def.boss ? def.boss.r : PEG_R]); continue; }
        const len = def.len ?? 0.8, bend = def.bend ?? 0, c = Math.cos(rot), sn = Math.sin(rot);
        for (let u = -len / 2; u <= len / 2 + 1e-6; u += 0.15) {
          const lx = bend ? bend * Math.sin(u / bend) : u, ly = bend ? bend - bend * Math.cos(u / bend) : 0;
          pts.push([cx + lx * c - ly * sn, cy + lx * sn + ly * c, BRICK_T / 2]);
        }
      }
    }
    // what is further than CAP away does not matter: a coarse grid of cells finds the near points fast
    const CAP = 2, CELL = 0.5, R = Math.ceil(CAP / CELL) + 1, cells = new Map<number, number[][]>(), key = (cx: number, cy: number) => (cx + 50) * 1000 + cy + 50;
    for (const q of pts) { const k = key(Math.floor(q[0] / CELL), Math.floor(q[1] / CELL)); let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(q); }
    const near = (x: number, y: number) => {
      let d = CAP;
      const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
      for (let cx = gx - R; cx <= gx + R; cx++) for (let cy = gy - R; cy <= gy + R; cy++) {
        for (const [px, py, r] of cells.get(key(cx, cy)) ?? []) d = Math.min(d, Math.hypot(x - px, y - py) - r);
      }
      return d;
    };
    const ROOM = BALL_R * 2 + 0.2; // a ball fits between any two pegs
    const W = FIELD_W, cand: { x: number; y: number; d: number }[] = [];
    for (let x = 0.8; x <= W / 2 + 1e-6; x += 0.25) {
      for (let y = 2.3; y <= FIELD_H - 1.4; y += 0.25) {
        const mid = Math.abs(x - W / 2) < 1e-6;
        if (!mid && x > W / 2 - (PEG_R + ROOM / 2)) continue;
        if (Math.hypot(x - CANNON.x, y - CANNON.y) - PEG_R < Game.CANNON_CLEAR + 0.5) continue;
        cand.push({ x, y, d: Math.min(near(x, y), near(W - x, y)) });
      }
    }
    const want = Math.round(level.pegs.length * share), added: PegDef[] = [];
    const need = PEG_R + ROOM;
    while (added.length < want) {
      let best: (typeof cand)[number] | null = null;
      for (const q of cand) if (q.d >= need && (!best || q.d > best.d + 1e-9)) best = q;
      if (!best) break;
      const mid = Math.abs(best.x - W / 2) < 1e-6;
      const xs = mid ? [best.x] : [best.x, W - best.x];
      for (const x of xs) {
        added.push({ x, y: best.y, shape: 'round' });
        for (const q of cand) q.d = Math.min(q.d, Math.hypot(q.x - x, q.y - best.y) - PEG_R, Math.hypot(W - q.x - x, q.y - best.y) - PEG_R);
      }
    }
    const out: LevelDef = { ...level, pegs: [...level.pegs, ...added] };
    byShare.set(share, out);
    return out;
  }

  /** Radius around the cannon pivot that no peg may ever enter (barrel + ball + margin). */
  static readonly CANNON_CLEAR = 2.3;

  /** Level pegs minus those whose (possibly moving) path enters the cannon zone. */
  static playablePegs(level: LevelDef): PegDef[] {
    return level.pegs.filter((def) => {
      const ext = def.shape === 'brick' ? (def.len ?? 0.8) / 2 + BRICK_T / 2 : def.boss ? def.boss.r : PEG_R;
      const samples = def.motion ? 96 : 1;
      for (let i = 0; i < samples; i++) {
        let x = def.x, y = def.y;
        const m = def.motion;
        if (m?.type === 'orbit') {
          const a = (i / samples) * Math.PI * 2;
          const dx = def.x - m.cx, dy = def.y - m.cy;
          x = m.cx + dx * Math.cos(a) - dy * Math.sin(a);
          y = m.cy + dx * Math.sin(a) + dy * Math.cos(a);
        } else if (m?.type === 'slide') {
          const s = Math.sin((i / samples) * Math.PI * 2);
          x += m.dx * s; y += m.dy * s;
        }
        if (Math.hypot(x - CANNON.x, y - CANNON.y) - ext < Game.CANNON_CLEAR) return false;
        if (y + ext > FIELD_H - 0.2) return false; // keep the top rail clear
      }
      return true;
    });
  }

  private shuffle<T>(arr: T[]) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /** Flipper height and length for a level: as long and as high as possible in the bottom corners while
   *  staying clear of every peg (moving ones over their whole path) through the full swing. */
  static flipperGeom(level: LevelDef): FlipperGeom {
    const memo = Game.flipMemo.get(level);
    if (memo) return memo;
    const F = FLIPPER, pts: [number, number, number][] = [];
    for (const def of Game.playablePegs(level)) {
      const m = def.motion, n = m ? 64 : 1;
      for (let i = 0; i < n; i++) {
        const t = !m ? 0 : m.type === 'orbit' ? ((i / n) * Math.PI * 2) / Math.max(1e-3, Math.abs(m.speed)) : (i / n) * m.period;
        const q = Game.pegPose(def, t);
        const add = (x: number, y: number, r: number) => { pts.push([x, y, r], [FIELD_W - x, y, r]); };
        if (def.shape === 'round') add(q.x, q.y, def.boss ? def.boss.r : PEG_R);
        else {
          const len = def.len ?? 0.8;
          for (let u = -len / 2; u <= len / 2 + 1e-6; u += 0.15) add(q.x + Math.cos(q.a) * u, q.y + Math.sin(q.a) * u, BRICK_T / 2 + (def.bend ? 0.08 : 0));
        }
      }
    }
    const clear = (len: number, py: number, up: number) => {
      for (let a = F.rest; a <= up + 1e-6; a += 0.04) {
        const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
        for (const [x, y, r] of pts) {
          if (x > len + 1.5 || y > py + len) continue;
          const u = Math.max(0, Math.min(1, ((x - F.px) * dx + (y - py) * dy) / (len * len)));
          if (Math.hypot(x - (F.px + dx * u), y - (py + dy * u)) < F.r0 + (F.r1 - F.r0) * u + r + 0.12) return false;
        }
      }
      return true;
    };
    // the paddles always hang above the bucket: even the tip of a resting paddle clears its rim
    const lowest = (len: number) => BUCKET_TOP + 0.1 + Math.max(F.r0, F.r1 - Math.sin(F.rest) * len);
    const LENS = [3.4, 3.1, 2.8, 2.5, 2.2, 1.9, 1.6];
    let best = { len: LENS[LENS.length - 1], py: lowest(LENS[LENS.length - 1]), up: 0.24 };
    // longest paddle first; where pegs sit close above, a shorter swing keeps it long
    search: for (const len of LENS)
      for (const up of [F.up, 0.3, 0.24])
        for (let k = 0; k <= 12; k++) {
          const py = lowest(len) + k * 0.05;
          if (clear(len, py, up)) { best = { len, py, up }; break search; }
        }
    const tipX = F.px + best.len * Math.max(Math.cos(F.rest), Math.cos(F.up)) + F.r1;
    // the bucket sweeps in until its rim is right under the paddle's tip
    const g: FlipperGeom = { ...F, ...best, bucketMin: tipX + BUCKET_HALF + 0.12 };
    Game.flipMemo.set(level, g);
    return g;
  }
  private static flipMemo = new WeakMap<LevelDef, FlipperGeom>();

  /** Bucket x position at game time t (it sweeps side to side). */
  static bucketTargetX(t: number, min = BUCKET_HALF + 0.15) {
    // it swings right up to the walls: the gap left there (0.15 minus the rim) is far too narrow
    // for the ball to drop through. With flippers up it swings the same way, only between their tips.
    return FIELD_W / 2 + Math.sin(t * 0.55) * (FIELD_W / 2 - min);
  }

  /** Bucket walls (shared by the real world and the aim-preview world). */
  private static addBucketFixtures(body: Body, half = BUCKET_HALF) {
    const rim = { restitution: 0.5, friction: 0.1, userData: { type: 'bucket' } as Tag };
    body.createFixture(new Box(0.12, 0.5, new Vec2(-half, 0.05), 0), rim);
    body.createFixture(new Box(0.12, 0.5, new Vec2(half, 0.05), 0), rim);
  }

  /** Position and angle of a (possibly moving) peg at game time t. */
  static pegPose(def: PegDef, t: number) {
    const m = def.motion;
    let x = def.x, y = def.y, a = def.angle ?? 0;
    if (m?.type === 'orbit') {
      const r = m.speed * t, dx = def.x - m.cx, dy = def.y - m.cy;
      x = m.cx + dx * Math.cos(r) - dy * Math.sin(r);
      y = m.cy + dx * Math.sin(r) + dy * Math.cos(r);
      a += r;
    } else if (m) {
      const k = Math.sin((t / m.period) * Math.PI * 2 + (m.phase ?? 0));
      x += m.dx * k;
      y += m.dy * k;
    }
    return { x, y, a };
  }

  /** Side walls and ceiling (shared by the real world and the aim-preview world). */
  private static addWalls(world: World) {
    const walls = world.createBody();
    const wf = { restitution: 0.85, friction: 0.02, userData: { type: 'wall' } as Tag };
    walls.createFixture(new Edge(new Vec2(0, -3), new Vec2(0, FIELD_H + 2)), wf);
    walls.createFixture(new Edge(new Vec2(FIELD_W, -3), new Vec2(FIELD_W, FIELD_H + 2)), wf);
    walls.createFixture(new Edge(new Vec2(0, FIELD_H + 0.6), new Vec2(FIELD_W, FIELD_H + 0.6)), wf);
  }

  /** Solid pillars between the five fever bowls (matching the drawn gold pillars), so a ball
   *  that drops into a bowl stays in it and the bowl it falls through is the one that scores. */
  private static addFeverPillars(world: World) {
    const body = world.createBody();
    const fd = { restitution: 0.5, friction: 0.05, userData: { type: 'wall' } as Tag };
    for (let k = 1; k < FEVER_BOWLS.length; k++) {
      const x = k * (FIELD_W / FEVER_BOWLS.length), top = 1.85, bottom = -3;
      body.createFixture(new Box(0.15, (top - bottom) / 2, new Vec2(x, (top + bottom) / 2), 0), fd);
      body.createFixture(new Circle(new Vec2(x, top), 0.18), fd);
    }
  }

  /** Captain Brine's two flippers (kinematic, so the player can swing them); index 0 = left. */
  private static addFlippers(world: World, F: FlipperGeom, angleL = F.rest) {
    const fd = { restitution: 0.35, friction: 0.25, userData: { type: 'flipper' } as Tag };
    return [1, -1].map((side) => {
      const body = world.createBody({ type: 'kinematic', position: new Vec2(side > 0 ? F.px : FIELD_W - F.px, F.py), angle: side * angleL });
      const L = F.len * side;
      body.createFixture(new Polygon([new Vec2(0, F.r0), new Vec2(L, F.r1), new Vec2(L, -F.r1), new Vec2(0, -F.r0)].map((v) => side > 0 ? v : new Vec2(v.x, -v.y))), fd);
      body.createFixture(new Circle(new Vec2(0, 0), F.r0), fd);
      body.createFixture(new Circle(new Vec2(L, 0), F.r1), fd);
      return body;
    });
  }

  /** Collision shape of a peg. Curved bricks are built from short boxes that follow the arc. */
  private static addPegFixtures(body: Body, def: PegDef, fd: { restitution: number; friction: number; userData: Tag }) {
    if (def.shape === 'round') { body.createFixture(new Circle(def.boss ? def.boss.r : PEG_R), fd); return; }
    const len = def.len ?? 0.8;
    const bend = def.bend && Math.abs(def.bend) <= 60 ? def.bend : 0;
    if (!bend) { body.createFixture(new Box(len / 2, BRICK_T / 2), fd); return; }
    const N = 4, sg = Math.sign(bend), R = Math.abs(bend);
    for (let i = 0; i < N; i++) {
      const u = -len / 2 + ((i + 0.5) * len) / N, phi = u / R;
      const c = new Vec2(R * Math.sin(phi), sg * R - sg * R * Math.cos(phi));
      body.createFixture(new Box(len / N / 2 + 0.01, BRICK_T / 2, c, sg * phi), fd);
    }
  }

  // ---------- duel ----------
  /** Two players, each with their own hero, balls, score and charges; `first` shoots first. */
  startDuel(heroIds: [string, string], balls: number | number[], first: number, sideMods?: Partial<Mods>[]) {
    if (sideMods) {
      // the field stays as it is for both; everything else is each player's own
      const field = this.mods;
      this.sideMods = sideMods.map((m) => { const o = fullMods(m) as unknown as Record<string, unknown>; for (const k of FIELD_MODS) o[k] = field[k]; return o as unknown as Mods; });
    }
    this.duel = {
      sides: heroIds.map((heroId, i) => ({
        heroId, score: 0, balls: Array.isArray(balls) ? balls[i] : balls, spun: null, lily: false, stats: newStats(),
        charges: this.sideMods && CHARGED_POWERS.includes(heroById(heroId).power) ? this.sideMods[i].startCharges : 0,
        ...(this.sideMods ? { coins: 0 } : {}),
      })),
      turn: first,
    };
    this.loadSide(first);
  }
  /** Co-op: both players' points together (the team's score against a Wildwood target). */
  get teamScore() {
    if (!this.duel || !this.coop) return this.score;
    const d = this.duel;
    return d.sides.reduce((a, s, i) => a + (i === d.turn ? this.score : s.score), 0);
  }
  /** The duel sides with the active player's live values. */
  get duelSides(): DuelSide[] {
    if (!this.duel) return [];
    this.saveSide();
    return this.duel.sides;
  }
  private saveSide() {
    const d = this.duel!, s = d.sides[d.turn];
    s.score = this.score; s.balls = this.ballsLeft; s.charges = this.powerCharges;
    s.spun = this.spunPower; s.lily = this.lilyActive; s.stats = this.stats;
    if (this.sideMods) s.coins = this.coins;
  }
  private loadSide(i: number) {
    const d = this.duel!, s = d.sides[i];
    d.turn = i;
    this.hero = heroById(s.heroId);
    this.score = s.score; this.ballsLeft = s.balls; this.powerCharges = s.charges;
    this.spunPower = s.spun; this.stats = s.stats;
    if (this.sideMods) { this.mods = this.sideMods[i]; this.coins = s.coins ?? 0; }
    // a lily pad or flippers belong to the player who charged them
    if (this.lilyActive && !s.lily) this.removeLily();
    else if (!this.lilyActive && s.lily) this.spawnLily();
    if (this.flipperBodies.length && !(this.chargePower === 'flippers' && this.powerCharges > 0)) this.removeFlippers();
  }

  snapshot(): LevelSnapshot {
    return {
      stageId: this.level.id,
      heroId: this.hero.id,
      seed: this.seed,
      score: this.score,
      balls: this.ballsLeft,
      removedPegs: this.pegs.filter((p) => p.removed).map((p) => p.id),
      orangeIds: this.pegs.filter((p) => p.kind === 'orange').map((p) => p.id),
      greenIds: this.pegs.filter((p) => p.kind === 'green').map((p) => p.id),
      powerCharges: this.powerCharges,
      spunPower: this.spunPower ?? undefined,
      brokenShields: this.pegs.filter((p) => p.shielded && !p.shield).map((p) => p.id),
      shotIndex: this.shotIndex,
      time: this.time,
      pegCount: this.pegs.length,
    };
  }

  // ---------- queries ----------
  get orangeLeft() {
    return this.pegs.filter((p) => p.kind === 'orange' && !p.lit && !p.removed).length;
  }
  get orangeHit() {
    return this.orangeTotal - this.orangeLeft;
  }
  /** Orange hits that count towards the multiplier, and how many reach the top step.
   *  In a duel each player builds their own multiplier from their own hits, with the steps
   *  set on two thirds of the orange pegs (players share the field, so the top step takes
   *  more than a fair half). */
  get multHits() {
    return this.duel && !this.coop ? this.stats.orange : this.orangeHit;
  }
  get multTotal() {
    return this.duel && !this.coop ? Math.ceil((this.orangeTotal * 2) / 3) : this.orangeTotal;
  }
  get multiplier() {
    const m = Game.multiplierFor(this.multHits, this.multTotal);
    // Multiplier Surge: one step higher
    return this.mod === 'surge' ? ({ 1: 2, 2: 3, 3: 5, 5: 10 } as Record<number, number>)[m] ?? m : m;
  }
  /** The multiplier for `hits` of `total` orange pegs (Duel: one player's own hits). */
  static multiplierFor(hits: number, total: number) {
    const f = hits / total;
    if (f >= 0.88) return 10;
    if (f >= 0.75) return 5;
    if (f >= 0.6) return 3;
    if (f >= 0.4) return 2;
    return 1;
  }
  static multiplierSteps(total: number) {
    return [0.4, 0.6, 0.75, 0.88].map((f) => Math.ceil(f * total));
  }
  get canShoot() {
    return this.state === 'aim';
  }
  get pegsLeftTotal() {
    return this.pegs.filter((p) => !p.removed).length;
  }

  aimAt(wx: number, wy: number) {
    const dx = wx - CANNON.x;
    const dy = CANNON.y - wy;
    let a = Math.atan2(dx, dy);
    a = Math.max(-AIM_MAX, Math.min(AIM_MAX, a));
    this.aimAngle = a;
  }
  nudgeAim(d: number) {
    this.aimAngle = Math.max(-AIM_MAX, Math.min(AIM_MAX, this.aimAngle + d));
  }

  launchVelocity() {
    return { x: Math.sin(this.aimAngle) * LAUNCH_SPEED, y: -Math.cos(this.aimAngle) * LAUNCH_SPEED };
  }
  launchPos() {
    const r = 1.5 * LAUNCHER_SCALE;
    return { x: CANNON.x + Math.sin(this.aimAngle) * r, y: CANNON.y - Math.cos(this.aimAngle) * r };
  }

  shoot(remote?: { a: number; st: WireKin }) {
    if (this.state !== 'aim' || this.ballsLeft <= 0) return false;
    if (!remote && this.net?.watching) return false;
    // The shot runs in a freshly built world. If the aim preview was computed
    // for exactly this aim, start from the very state it started from, so the
    // flight is bit-for-bit the path that was shown.
    // (While aiming, the preview is refreshed ~30x per second; the shot takes
    // the aim and the moment of the path on screen, a few ms at most.)
    const pv = this.trajCache;
    let st: KinState;
    const recent = pv && pv.key === this.previewKey() && performance.now() - pv.wall < 100 && Math.abs(pv.angle - this.aimAngle) < 0.05;
    if (remote) { st = this.fromWire(remote.st); this.aimAngle = remote.a; }
    else if (pv && recent) { st = pv.state; this.aimAngle = pv.angle; }
    else st = this.captureState();
    this.trajCache = null;
    if (!remote) this.report({ t: 'shoot', s: this.step, a: this.aimAngle, st: this.toWire(st) });
    this.ballsLeft--;
    this.shotIndex++;
    this.stats.shots++;
    this.shotScore = 0;
    this.hydraUsed = false;
    this.splitCount = [];
    this.shadowFree = 0;
    this.shotHits = 0;
    this.shotTouches = 0;
    this.shotOrange = 0; this.shotSpark = false; this.rapid = []; this.rushStep = 0; this.whirlStep = 0;
    this.flipsLeft = MAX_FLIPS;
    this.freeBallThresholdsHit = 0;
    this.state = 'shot';
    const p = this.launchPos();
    const v = this.launchVelocity();
    const fire = this.shotFire(), chargeFire = this.chargeFire(), lily = this.shotLily(), flippers = this.shotFlippers();
    this.time = st.time;
    const ws = this.buildWorld(st, lily, flippers);
    this.world = ws.world;
    this.bucketBody = ws.bucket;
    this.adoptWorld(ws);
    this.bucketX = this.bucketPrevX = this.bucketBody.getPosition().x;
    const ball = this.spawnBall(p.x, p.y, v.x, v.y, false, fire, this.shotRadius(fire));
    // carry-over powers for this shot
    const cp = this.chargePower;
    this.flippersOn = flippers;
    if (flippers && cp === 'flippers' && this.powerCharges > 0) this.powerCharges--;
    if (cp === 'farsight' && this.powerCharges > 0 && !this.fogged) this.powerCharges--;
    if (cp === 'vinechain' && this.powerCharges > 0) {
      this.powerCharges--;
      this.activePowerShot = 'vinechain';
    }
    if (fire) {
      if (chargeFire) this.powerCharges--;
      this.activePowerShot = 'emberball';
    }
    if (cp === 'lilypad' && this.powerCharges > 0) this.powerCharges--;
    if (cp === 'arrow' && this.powerCharges > 0) {
      this.powerCharges--;
      ball.arrow = true;
    }
    this.ev.shoot(p.x, p.y, this.aimAngle);
    return true;
  }

  /** the shot ball's radius: Emberball, Giant Ball or the usual */
  private shotRadius(fire: boolean) { return fire ? FIRE_R : this.mod === 'giant' ? GIANT_R : BALL_R; }

  private spawnBall(x: number, y: number, vx: number, vy: number, wisp = false, fire = false, r = fire ? FIRE_R : BALL_R): Ball {
    const ball = { fire, alive: true, slowTime: 0, age: 0, wisp, lastHitX: x, lastHitY: y, hasHit: false, prevX: x, prevY: y } as Ball;
    if (r !== BALL_R && !fire) ball.r = r;
    ball.body = Game.makeBall(this.world, x, y, vx, vy, { type: 'ball', ball }, r);
    this.balls.push(ball);
    return ball;
  }

  private spawnLily() {
    if (this.lilyBody) return;
    this.lilyBody = Game.addLily(this.world);
    this.lilyActive = true;
  }
  private removeLily() {
    if (this.lilyBody) this.toDestroy.push(this.lilyBody);
    this.lilyBody = null;
    this.lilyActive = false;
  }

  private removeFlippers() {
    for (const b of this.flipperBodies) this.toDestroy.push(b);
    this.flipperBodies = [];
    this.flippersOn = false;
  }
  /** Flippers are visible while up, and at the cannon when the coming shot has them (never as a mere picture mid-shot). */
  get flippersVisible() {
    return !this.feverActive && (this.flipperBodies.length > 0 || (this.state === 'aim' && this.chargePower === 'flippers' && this.powerCharges > 0));
  }
  /** Current angle of the left flipper (the right one mirrors it). */
  get flipperAngle() {
    return this.flipperBodies[0]?.getAngle() ?? this.flip.rest;
  }
  private driveFlippers() {
    const F = this.flip, target = this.flipHeld ? F.up : F.rest, max = this.flipHeld ? 7 : 4.5;
    this.flipperBodies.forEach((b, i) => {
      const side = i === 0 ? 1 : -1;
      const w = Math.max(-max, Math.min(max, (side * target - b.getAngle()) / DT));
      b.setAngularVelocity(w);
    });
  }
  /** Press / release the flippers (any key, click or tap while they are up). */
  setFlip(held: boolean, remote = false) {
    if (!remote && this.net?.watching) return;
    if (held !== this.flipHeld && !remote) this.report({ t: 'flip', s: this.step, h: held });
    if (held && !this.flipHeld) {
      if (!this.flipperBodies.length || this.flipsLeft <= 0) return; // all flips of this shot used
      this.flipsLeft--;
      this.ev.flipper();
    }
    this.flipHeld = held;
  }

  private tag(f: Fixture) {
    return f.getUserData() as Tag | undefined;
  }

  private onPreSolve(c: Contact) {
    const a = this.tag(c.getFixtureA());
    const b = this.tag(c.getFixtureB());
    const ball = a?.type === 'ball' ? a.ball : b?.type === 'ball' ? b.ball : null;
    const other = a?.type === 'ball' ? b : a;
    if (ball?.fire && other?.type === 'peg') c.setEnabled(false);
  }

  private onBeginContact(c: Contact) {
    const a = this.tag(c.getFixtureA());
    const b = this.tag(c.getFixtureB());
    const ball = a?.type === 'ball' ? a.ball : b?.type === 'ball' ? b.ball : null;
    if (!ball || ball.noclip) return;
    const other = a?.type === 'ball' ? b : a;
    if (!other) return;
    const pos = ball.body.getPosition();
    if (other.type === 'peg') {
      if (ball.arrow) {
        // charged Piercing Arrow: flies on along the ball's heading from its first peg contact
        ball.arrow = false;
        const v = ball.body.getLinearVelocity(), l = v.length();
        this.ev.power('arrow', pos.x, pos.y);
        const dx = l > 0.5 ? v.x / l : 0, dy = l > 0.5 ? v.y / l : -1;
        this.arrowFrom(pos.x, pos.y, dx, dy, other.peg);
        // a relic: more arrows, evenly round the circle (3 more: all four ways)
        const k = this.mods.arrowDirs;
        for (let i = 1; i <= k; i++) {
          const a = (i * Math.PI * 2) / (k + 1), c = Math.cos(a), sn = Math.sin(a);
          this.arrowFrom(pos.x, pos.y, dx * c - dy * sn, dx * sn + dy * c, other.peg);
        }
        this.ev.popup('Piercing Arrow!', pos.x, pos.y + 0.7, '#c8ff9a', true);
      }
      other.peg.touchCount++;
      this.shotTouches++;
      if (other.peg.shield > 0 && !other.peg.lit && !ball.fire) {
        // the first touch only shatters the crystal shield (brittle crystals: and lights the peg as well)
        other.peg.shield = 0;
        this.stats.shields++;
        this.ev.shieldBreak(other.peg);
        ball.banked = false;
        if (!this.mods.brittle) return;
      }
      this.hitPeg(other.peg, ball);
      // touching any peg, also one that is already lit, means the next hit is no longer a bank shot
      ball.banked = false;
    } else if (other.type === 'bucketSensor') {
      ball.banked = false;
      if (ball.alive) {
        ball.alive = false;
        if (!this.mods.leakyBucket && this.mod !== 'leaky' && !this.curses.includes('leaky')) this.pendingFreeBalls.push({ reason: 'Free Ball!', x: pos.x, y: pos.y });
        else this.ev.popup('Leaky Basket…', pos.x, pos.y + 1, '#c9a0ff');
        this.stats.bucket++;
        this.ev.bucketCatch(pos.x, pos.y);
        const n = this.mods.bucketCharge;
        if (n > 0) {
          if (CHARGED_POWERS.includes(this.chargePower)) {
            this.powerCharges += n;
            this.ev.popup(`+${n} charge`, pos.x, pos.y + 1.6, '#9fe8ff', true);
          } else this.addScore(this.mods.chargePoints * n);
        }
      }
    } else if (other.type === 'lily') {
      this.ev.power('lilypad', pos.x, 0.2);
      this.queueLilyRemoval = true;
    } else if (other.type === 'flipper') {
      ball.flipped = true;
      ball.banked = false;
      this.ev.wallBounce(pos.x, pos.y, ball.body.getLinearVelocity().length());
    } else if (other.type === 'wall') {
      if (ball.hasHit || ball.age > 0.3) ball.banked = true;
      this.ev.wallBounce(pos.x, pos.y, ball.body.getLinearVelocity().length());
    }
  }
  private queueLilyRemoval = false;
  /** Actions that create/destroy bodies must wait until the world is unlocked. */
  private postStep: (() => void)[] = [];

  private hitPeg(peg: Peg, ball: Ball | null, chained = false) {
    if (peg.removed || peg.removing > 0) return;
    if (ball && !peg.lit) ball.lastNew = ball.age;
    if (peg.kind === 'boss') { this.bossTouch(peg, ball, chained); return; }
    if (peg.lit) return;
    peg.shield = 0; // powers and the fireball go straight through a shield
    peg.lit = true;
    peg.litAt = this.time;
    this.shotHits++;
    this.stats.pegsHit++;
    if (this.shotHits > this.stats.maxCombo) this.stats.maxCombo = this.shotHits;
    if (peg.kind === 'purple') this.stats.purple++;
    if (peg.kind === 'green') this.stats.greens++;
    const M = this.mods;
    const base = (peg.kind === 'orange' ? 100 * M.orangeMult : peg.kind === 'purple' ? 500 * M.purpleMult
      : peg.kind === 'gold' || peg.kind === 'bomb' || peg.kind === 'ice' || peg.kind === 'portal' ? SPECIAL_POINTS[peg.kind]
      : peg.kind === 'red' ? 250 : 10 * M.blueMult) * M.pegMult * this.colorFactor(peg.kind);
    const mult = this.multiplier; // multiplier before this hit counts
    const pts = base * mult;
    this.addScore(pts);
    if (peg.kind === 'orange') this.stats.orange++;
    this.ev.pegHit(peg, pts, this.shotHits);
    this.styleShots(peg, ball, chained);
    // Last Light (Wildwood skill): the level's last ball splits in two on the first peg it hits
    if (M.lastSplit && !this.lastSplitUsed && ball && !ball.wisp && !chained && this.ballsLeft === 0) {
      this.lastSplitUsed = true;
      const v = ball.body.getLinearVelocity(), pos = ball.body.getPosition();
      const sx = pos.x, sy = pos.y, svx = -v.x || 2, svy = Math.max(v.y, 3);
      this.postStep.push(() => this.spawnBall(sx, sy, svx, svy, true));
      this.ev.popup('Last Light!', peg.x, peg.y + 0.7, '#fff3b0', true);
    }
    // Hydra (Wildwood relic): the shot's first lit peg sends a second ball off in a random direction (from the
    // seeded random numbers, so replays agree)
    if (M.hydra && !this.hydraUsed && ball && !ball.wisp && !chained) {
      this.hydraUsed = true;
      const v = ball.body.getLinearVelocity(), pos = ball.body.getPosition();
      const a = this.rng() * Math.PI * 2, sp = Math.max(6, Math.hypot(v.x, v.y));
      const sx = pos.x, sy = pos.y, svx = Math.cos(a) * sp, svy = Math.sin(a) * sp;
      this.postStep.push(() => this.spawnBall(sx, sy, svx, svy, true));
      this.ev.popup('Hydra!', peg.x, peg.y + 0.7, '#9affc8', true);
    }

    // Split (relics): the ball splits on the n-th hit of a peg of a kind in this shot, into more balls flying off in
    // random directions (from the seeded random numbers, so replays agree; drawn only when such a relic is owned)
    M.split.forEach((sp, i) => {
      if (sp.color !== 'any' && sp.color !== peg.kind) return;
      this.splitCount[i] = (this.splitCount[i] ?? 0) + 1;
      if (this.splitCount[i] !== Math.max(1, sp.at)) return;
      const v = ball?.body.getLinearVelocity(), pos = ball?.body.getPosition();
      const sx = pos?.x ?? peg.x, sy = pos?.y ?? peg.y, speed = Math.max(6, v ? Math.hypot(v.x, v.y) : 0);
      for (let k = 0; k < sp.balls; k++) {
        const a = this.rng() * Math.PI * 2, svx = Math.cos(a) * speed, svy = Math.sin(a) * speed;
        this.postStep.push(() => this.spawnBall(sx, sy, svx, svy, true));
      }
      if (sp.balls > 0) this.ev.popup('Split!', peg.x, peg.y + 0.7, '#9affc8', true);
    });

    // relics for the heroes' powers: more charges on lit pegs of a kind; Twin Spark: more balls on them
    const match = (c: string) => c === 'any' || c === peg.kind;
    if (M.chargeOnHit.length && CHARGED_POWERS.includes(this.chargePower) && !this.feverActive) {
      const n = M.chargeOnHit.reduce((a, x) => a + (match(x.color) ? x.n : 0), 0);
      if (n > 0) { this.powerCharges += n; this.ev.popup(`+${n} charge${n > 1 ? 's' : ''}`, peg.x, peg.y + 1.5, '#9fe8ff', true); }
    }
    if (M.twinBalls.length && this.hero.power === 'twinspark') {
      const n = M.twinBalls.reduce((a, x) => a + (match(x.color) ? x.n : 0), 0);
      const v = ball?.body.getLinearVelocity(), pos = ball?.body.getPosition();
      const sx = pos?.x ?? peg.x, sy = pos?.y ?? peg.y, speed = Math.max(6, v ? Math.hypot(v.x, v.y) : 0);
      for (let k = 0; k < n; k++) {
        const a = this.rng() * Math.PI * 2, svx = Math.cos(a) * speed, svy = Math.sin(a) * speed;
        this.postStep.push(() => this.spawnBall(sx, sy, svx, svy, true));
      }
      if (n > 0) this.ev.popup('Twin Spark!', peg.x, peg.y + 0.7, '#ffe6a0', true);
    }

    // Long shot: big distance between consecutive hits with a lit orange.
    if (ball && !chained) {
      const d = Math.hypot(peg.x - ball.lastHitX, peg.y - ball.lastHitY);
      if (ball.hasHit && d > 8.5 && peg.kind === 'orange') {
        this.stats.longShots++;
        const pts = this.styleBonus(25000);
        this.addScore(pts);
        this.ev.popup(`Long Shot! +${pts.toLocaleString('en-US')}`, peg.x, peg.y + 0.8, '#ffe066', true);
      }
      // Bank shot: off a wall straight into an orange peg.
      if (ball.banked && peg.kind === 'orange') {
        this.stats.bankShots++;
        const pts = this.styleBonus(5000);
        this.addScore(pts);
        this.ev.popup(`Bank Shot! +${pts.toLocaleString('en-US')}`, peg.x, peg.y + 0.8, '#9fe8ff', true);
      }
      ball.banked = false;
      ball.lastHitX = peg.x;
      ball.lastHitY = peg.y;
      ball.hasHit = true;
    }

    if (peg.kind === 'purple') {
      this.ev.popup(`+${pts}`, peg.x, peg.y + 0.5, '#e7a6ff', true);
    }
    if (peg.kind === 'green') this.triggerPower(peg, ball);
    if (peg.kind === 'red') this.redHit(peg);
    if (peg.kind === 'gold' || peg.kind === 'bomb' || peg.kind === 'portal') this.specialHit(peg, ball);
    // vines only grow from pegs the ball itself hits, so they never set off further vines
    if (this.activePowerShot === 'vinechain' && !chained) this.vineFrom(peg);
    // Orange Buddy: an orange peg the ball touches lights a random other orange peg (that one sets off no further buddy)
    if (this.mod === 'buddy' && ball && !chained && peg.kind === 'orange') this.buddyFrom(peg);

    // a boss level: every orange peg sends a spark into the boss
    const near = this.bosses.length ? this.nearBoss(peg.x, peg.y) : null;
    if (near && peg.kind === 'orange') {
      const B = near.peg;
      this.vineLinks.push({ ax: peg.x, ay: peg.y, bx: B.x, by: B.y, t: this.time, kind: 'spark' });
      this.shotSpark = true;
      this.damageBoss(near, this.mod === 'spark' ? 3 : 2, B.x, B.y);
    }
    // ...and after an orange spark, a purple peg in the same shot sends one more (1 hit point)
    else if (near && peg.kind === 'purple' && this.shotSpark) {
      const B = near.peg;
      this.vineLinks.push({ ax: peg.x, ay: peg.y, bx: B.x, by: B.y, t: this.time, kind: 'spark' });
      this.ev.popup('Combo spark!', peg.x, peg.y + 1.1, '#e7a6ff', true);
      this.damageBoss(near, 1, B.x, B.y);
    }
    // Last orange lit → Extreme Fever finale (a boss level: the bosses going down do that)
    if (!this.bosses.length && peg.kind === 'orange' && this.orangeLeft === 0) this.startFever(peg);
  }

  /** Extreme Fever: the level is won as soon as this shot is over. */
  private startFever(peg: Peg) {
    if (this.feverActive) return;
    {
      this.feverActive = true;
      this.state = 'fever';
      this.setSlowMo(false);
      this.feverHold = 0.8; // linger in slow motion for a moment after the winning hit
      if (!this.duel || this.coop) this.postStep.push(() => Game.addFeverPillars(this.world)); // no bowls in a duel (co-op has them)
      // the flippers fold away so the ball can drop into the bowls
      if (this.flippersOn || this.flipperBodies.length) this.postStep.push(() => this.removeFlippers());
      if (this.chargePower === 'flippers') this.powerCharges = 0;
      this.ev.extremeFever(peg);
    }
  }

  /** Gold, bomb and portal pegs going off. */
  private specialHit(peg: Peg, ball: Ball | null) {
    if (peg.kind === 'gold') {
      const coins = GOLD_COINS + this.mods.goldCoins;
      this.coins += coins;
      this.stats.gold++;
      this.ev.popup(`+${coins} coins`, peg.x, peg.y + 0.8, '#ffd76a', true);
      this.ev.special?.('gold', peg.x, peg.y);
    } else if (peg.kind === 'bomb') {
      // the blast lights every peg close by, one after the other from the middle out
      this.stats.bombs++;
      const near = this.pegs.filter((q) => q !== peg && !q.removed && !q.lit && Math.hypot(q.x - peg.x, q.y - peg.y) < 2.3 + (q.def.boss ? q.def.boss.r : 0))
        .sort((a, b) => Math.hypot(a.x - peg.x, a.y - peg.y) - Math.hypot(b.x - peg.x, b.y - peg.y));
      near.forEach((q, i) => this.chainQueue.push({ peg: q, from: peg, t: this.time + 0.03 * (i + 1), kind: 'blast' }));
      this.ev.popup('Boom!', peg.x, peg.y + 0.8, '#ffb050', true);
      this.ev.special?.('bomb', peg.x, peg.y);
    } else if (peg.kind === 'portal' && peg.partner !== undefined) {
      const to = this.pegs[peg.partner];
      if (!to || to.removed) return;
      if (ball && ball.alive && !ball.fire) {
        // the ball comes out of the other portal with the same speed, just beyond it
        const v = ball.body.getLinearVelocity(), l = Math.max(0.5, v.length());
        const x = to.x + (v.x / l) * (PEG_R + BALL_R + 0.08), y = to.y + (v.y / l) * (PEG_R + BALL_R + 0.08);
        const b = ball.body;
        this.postStep.push(() => { b.setPosition(new Vec2(x, y)); });
        ball.prevX = x; ball.prevY = y;
        ball.lastHitX = to.x; ball.lastHitY = to.y;
        this.ev.special?.('portal', peg.x, peg.y, to.x, to.y);
      }
      if (!to.lit) this.hitPeg(to, null, true);
    }
  }

  /** A ball (or a power) touched the boss. */
  private bossTouch(peg: Peg, ball: Ball | null, chained: boolean) {
    const B = this.bosses.find((b) => b.peg === peg);
    if (!B || B.hp <= 0) return;
    if (ball && !chained) {
      // one contact hurts once: the fireball overlaps the boss for a while, a bouncing ball touches it again and again
      if (this.time - (ball.bossAt ?? -9) < (ball.fire ? 0.35 : 0.12)) return;
      ball.bossAt = this.time;
      ball.banked = false;
      const p = ball.body.getPosition();
      this.damageBoss(B, 1 + this.mods.bossDmg, p.x, p.y); // an Emberball too: no hero hurts the boss more
    } else this.damageBoss(B, 1, B.peg.x, B.peg.y);
  }

  private damageBoss(B: Boss, dmg: number, x: number, y: number) {
    if (B.hp <= 0) return;
    // Crystal Armor: the first hit only breaks the shield
    if (B.peg.shield > 0) {
      B.peg.shield = 0;
      this.stats.shields++;
      this.ev.shieldBreak(B.peg);
      return;
    }
    if (this.mod === 'stun') dmg *= 2;
    dmg = Math.min(dmg, B.hp);
    B.hp -= dmg;
    B.flash = this.time;
    this.stats.boss += dmg;
    this.shotHits++;
    if (this.shotHits > this.stats.maxCombo) this.stats.maxCombo = this.shotHits;
    const pts = 400 * dmg * this.multiplier;
    this.addScore(pts);
    this.ev.bossHit?.(dmg, B.hp, B.max, x, y, pts, this.bosses.indexOf(B));
    if (B.hp <= 0) {
      // the last boss standing falls: fever; one of several: it leaves the field
      if (this.bossHp <= 0) this.startFever(B.peg);
      else this.removePeg(B.peg);
      return;
    }
    // each third of its hit points lost: it rages once the shot is over
    const phase = Math.floor((1 - B.hp / B.max) * 3);
    if (phase > B.phase) { B.rage += phase - B.phase; B.phase = phase; }
  }

  /** The boss rages (between turns, so new shields and pegs are part of the next shot's world). */
  private bossRage(B: Boss) {
    B.rage--;
    this.bossAct(B, [this.nextSkill(B)]);
  }
  /** A skill call: the boss's next skill in this fight's order. */
  private nextSkill(B: Boss) {
    return B.abilities[B.turn++ % B.abilities.length];
  }
  /** A boss uses a skill (when it rages, or on its own with mastery). */
  private bossAct(B: Boss, abilities: readonly BossAbility[], kicker?: string) {
    // shields also land on moving pegs (a map can be nearly all of them)
    const open = (p: Peg) => !p.removed && !p.lit && p.def.shape === 'round' && !p.def.boss;
    const near = (list: Peg[]) => list.sort((a, b) => Math.hypot(a.x - B.peg.x, a.y - B.peg.y) - Math.hypot(b.x - B.peg.x, b.y - B.peg.y));
    const done: string[] = [];
    for (const r of abilities) {
      if (r === 'shields') {
        const list = near(this.pegs.filter((p) => open(p) && !p.shield)).slice(0, 6);
        for (const p of list) { p.shielded = true; p.shield = 1; }
        if (list.length) done.push('raises crystal shields');
      } else if (r === 'regrow') {
        const list = near(this.pegs.filter((p) => p.removed && p.def.shape === 'round' && !p.def.boss && !p.def.motion && p.kind === 'blue')).slice(0, 8);
        for (const p of list) { p.removed = false; p.removing = 0; p.lit = false; p.touchCount = 0; }
        // a few of them grow back orange (new oranges: the multiplier keeps the orange hits already made)
        for (const p of this.shuffle(list.slice()).slice(0, Math.min(3, Math.ceil(list.length / 3)))) p.kind = 'orange';
        this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
        if (list.length) done.push('regrows its pegs');
      } else if (r === 'armor') {
        if (!(B.peg.shielded && B.peg.shield > 0)) { B.peg.shielded = true; B.peg.shield = 1; done.push('grows crystal armor'); }
      } else if (r === 'shuffle') {
        const pool = this.pegs.filter((p) => !p.removed && !p.lit && !p.def.boss && (p.kind === 'orange' || p.kind === 'blue'));
        const n = pool.filter((p) => p.kind === 'orange').length;
        if (n) { this.shuffle(pool).forEach((p, i) => { p.kind = i < n ? 'orange' : 'blue'; }); done.push('shuffles the orange pegs'); }
      } else if (r === 'heal') {
        const n = Math.min(3, B.max - B.hp);
        if (n > 0) { B.hp += n; this.ev.popup(`+${n} HP`, B.peg.x, B.peg.y + B.def.r + 0.4, '#ff8aa0', true); done.push(`heals ${n} hit points`); }
      } else if (r === 'crystals') {
        const list = this.shuffle(this.pegs.filter((p) => open(p) && !p.shield)).slice(0, 6);
        for (const p of list) { p.shielded = true; p.shield = 1; }
        if (list.length) done.push('grows crystals all over the field');
      } else if (CURSE_TEXT[r] && !this.nextCurses.includes(r)) {
        this.nextCurses.push(r);
        done.push(CURSE_TEXT[r]!);
      }
    }
    if (done.length) this.ev.bossRage?.(`${B.def.name} ${done.join(' and ')}!`, B.peg.x, B.peg.y, kicker);
  }

  /** No orange peg left but a boss still standing: it sheds three new ones (blue pegs turn orange; with too few
   *  blue pegs left, cleared pegs grow back orange), so a fight never runs out of targets. */
  /**
   * Co-op boss fights: when fewer than 20 % of the field's pegs are left, 30 % of them grow back at their old
   * places (oranges orange, the rest blue), and with them one red peg or one green peg (even odds).
   */
  private pegWave() {
    // (co-op boss maps only: a Wildwood boss plays as it does alone)
    if (!this.coop || this.sideMods || this.feverActive || !this.bosses.some((b) => b.hp > 0)) return;
    const field = this.pegs.filter((p) => !p.def.boss);
    if (field.filter((p) => !p.removed).length >= WAVE_BELOW * field.length) return;
    const list = this.shuffle(field.filter((p) => p.removed && !p.def.motion && !p.body)).slice(0, Math.ceil(WAVE_SIZE * field.length));
    if (!list.length) return;
    for (const p of list) {
      p.removed = false; p.removing = 0; p.lit = false; p.touchCount = 0;
      if (p.kind !== 'orange') p.kind = 'blue';
    }
    if (this.rng() < 0.5) {
      this.redLeft++;
      if (!this.redPool.length) this.redPool = this.makeRedPool();
    } else {
      const blues = list.filter((p) => p.kind === 'blue');
      if (blues.length) blues[Math.floor(this.rng() * blues.length)].kind = 'green';
    }
    this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
    this.waves++;
    const B = this.bosses.find((b) => b.hp > 0)!;
    this.ev.bossRage?.('The grove grows back!', B.peg.x, B.peg.y);
  }

  private bossRefill() {
    const B = this.bosses.find((b) => b.hp > 0);
    if (!B || this.orangeLeft > 0) return;
    const blue = (p: Peg) => !p.removed && !p.lit && p.kind === 'blue' && !p.def.boss;
    const round = this.shuffle(this.pegs.filter((p) => blue(p) && p.def.shape === 'round'));
    const list = [...round, ...this.shuffle(this.pegs.filter((p) => blue(p) && p.def.shape !== 'round'))].slice(0, 3);
    if (list.length < 3) {
      const gone = this.shuffle(this.pegs.filter((p) => p.removed && !p.def.boss && !p.def.motion && (p.kind === 'blue' || p.kind === 'orange')));
      for (const p of gone.slice(0, 3 - list.length)) { p.removed = false; p.removing = 0; p.lit = false; p.touchCount = 0; list.push(p); }
    }
    if (!list.length) return;
    for (const p of list) p.kind = 'orange';
    this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
    this.ev.bossRage?.(`${B.def.name} sheds new orange pegs!`, B.peg.x, B.peg.y);
  }

  /** Gold, bomb, ice and portal pegs from the mods, on blue round pegs picked by the seed. */
  private assignSpecials() {
    const M = this.mods;
    if (!M.gold && !M.bomb && !M.ice && !M.portal && !M.shieldExtra) return;
    const free = () => this.pegs.filter((p) => p.kind === 'blue' && p.def.shape === 'round' && !p.def.boss);
    const take = (n: number) => this.shuffle(free()).slice(0, n);
    for (const p of take(M.gold)) p.kind = 'gold';
    for (const p of take(M.bomb)) p.kind = 'bomb';
    for (const p of take(M.ice)) { p.kind = 'ice'; p.shielded = true; p.shield = 1; }
    for (let k = 0; k < M.portal; k++) {
      // a portal pair: two pegs far apart
      const list = this.shuffle(free());
      const a = list[0], b = list.slice(1).sort((u, v) => Math.hypot(v.x - a?.x, v.y - a?.y) - Math.hypot(u.x - a?.x, u.y - a?.y))[0];
      if (!a || !b) break;
      a.kind = b.kind = 'portal'; a.partner = b.id; b.partner = a.id;
    }
    for (const p of this.shuffle(this.pegs.filter((p) => p.def.shape === 'round' && !p.def.boss && !p.shielded)).slice(0, M.shieldExtra)) { p.shielded = true; p.shield = 1; }
  }

  private vineFrom(peg: Peg) {
    // light the closest unlit pegs within reach (not already on their way to being lit)
    const queued = new Set(this.chainQueue.map((c) => c.peg));
    const cands = this.pegs
      .filter((p) => !p.removed && !p.lit && p !== peg && !queued.has(p))
      .map((p) => ({ p, d: Math.hypot(p.x - peg.x, p.y - peg.y) }))
      .filter((o) => o.d < 2.4 + this.mods.vineExtra * 0.4)
      .sort((a, b) => a.d - b.d)
      .slice(0, VINE_PER_HIT[0] + Math.floor(this.rng() * (VINE_PER_HIT[1] - VINE_PER_HIT[0] + 1)) + this.mods.vineExtra);
    cands.forEach((o, i) => {
      this.chainQueue.push({ peg: o.p, from: peg, t: this.time + 0.12 * (i + 1) });
    });
  }
  private buddyFrom(peg: Peg) {
    const queued = new Set(this.chainQueue.map((c) => c.peg));
    const cands = this.pegs.filter((p) => p.kind === 'orange' && !p.removed && !p.lit && p !== peg && !queued.has(p));
    if (!cands.length) return;
    const buddy = cands[Math.floor(this.rng() * cands.length)];
    this.chainQueue.push({ peg: buddy, from: peg, t: this.time + 0.15, kind: 'buddy' });
    this.ev.popup('Buddy!', buddy.x, buddy.y + 0.8, '#ffb070', true);
  }
  chainQueue: { peg: Peg; from: { x: number; y: number }; t: number; kind?: LinkKind }[] = [];
  vineLinks: { ax: number; ay: number; bx: number; by: number; t: number; kind?: LinkKind }[] = [];

  /** Starfall: shooting stars strike a handful of unlit pegs, at least two orange ones if any are left. */
  private starfall(peg: Peg) {
    const open = this.pegs.filter((p) => !p.removed && !p.lit && p !== peg);
    const pick: Peg[] = [];
    const take = (list: Peg[], n: number) => {
      const l = list.filter((p) => !pick.includes(p));
      while (n-- > 0 && l.length) pick.push(l.splice(Math.floor(this.rng() * l.length), 1)[0]);
    };
    // eight stars: 4 or 5 of them (at random) on orange pegs, the rest on the others
    // (more oranges if too few other pegs are left)
    // (a Starfall relic adds stars, each on an orange peg)
    const more = this.mods.starfallOrange, stars = 8 + more;
    take(open.filter((p) => p.kind === 'orange'), (this.rng() < 0.5 ? 4 : 5) + more);
    take(open.filter((p) => p.kind !== 'orange'), stars - pick.length);
    take(open, stars - pick.length);
    pick.forEach((p, i) => this.chainQueue.push({ peg: p, from: { x: p.x + (this.rng() - 0.5) * 6, y: FIELD_H + 1 }, t: this.time + 0.14 * (i + 1), kind: 'star' }));
  }

  /** Piercing Arrow: an arrow flies from (x, y) along (dx, dy) and lights every peg on its line. */
  private arrowFrom(x: number, y: number, dx: number, dy: number, skip: Peg) {
    // length of the ray inside the field
    let tMax = 40;
    if (dx > 1e-6) tMax = Math.min(tMax, (FIELD_W - x) / dx); else if (dx < -1e-6) tMax = Math.min(tMax, -x / dx);
    if (dy > 1e-6) tMax = Math.min(tMax, (FIELD_H - y) / dy); else if (dy < -1e-6) tMax = Math.min(tMax, (y + 0.5) / -dy);
    const hits = this.pegs
      .filter((p) => !p.removed && !p.lit && p !== skip)
      .map((p) => { const rx = p.x - x, ry = p.y - y, t = rx * dx + ry * dy; return { p, t, d: Math.abs(rx * dy - ry * dx) }; })
      .filter((o) => o.t > 0 && o.t < tMax && o.d < 0.6)
      .sort((a, b) => a.t - b.t);
    this.vineLinks.push({ ax: x, ay: y, bx: x + dx * tMax, by: y + dy * tMax, t: this.time, kind: 'arrow' });
    const from = { x, y };
    // pegs go off as the arrow (drawn by the renderer) flies past them
    hits.forEach((o) => this.chainQueue.push({ peg: o.p, from, t: this.time + o.t / ARROW_SPEED, kind: 'spark' }));
  }

  private triggerPower(peg: Peg, ball: Ball | null) {
    this.stats.powers++;
    // Echo (Wildwood skill): the level's first green peg gives one charge more (instant powers: echoPoints)
    if (this.mods.echo && !this.echoUsed) {
      this.echoUsed = true;
      if (CHARGED_POWERS.includes(this.chargePower)) { this.powerCharges += 1; this.ev.popup('Echo: +1 charge', peg.x, peg.y + 1.5, '#9fe8ff', true); }
      else this.addScore(this.mods.echoPoints);
    }
    const p = this.hero.power;
    this.ev.power(p, peg.x, peg.y);
    if (p === 'luckyspin') {
      // the wheel decides now; the result is applied once it has stopped turning
      const i = Math.floor(this.rng() * LUCKY_WHEEL.length);
      this.spinPending = { outcome: LUCKY_WHEEL[i], peg, ball };
      this.spinHold = 2.1;
      this.ev.luckySpin(i, peg.x, peg.y);
      return;
    }
    this.applyPower(p, peg, ball);
  }

  /** A boss's skills in this fight's order, shuffled by the seed (with an rng of its own, so both devices of an online
   *  game agree). */
  static bossSkills(seed: number, index: number): BossAbility[] {
    const r = mulberry32(((seed ^ 0x6d2b79f5) + index * 1013) >>> 0);
    const deck = [...BOSS_SKILLS];
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    return deck;
  }
  /** The mods on this fight's red wheel: 5 good and 2 bad ones, drawn from the seed with an rng of their own
   *  (so both devices of an online game agree, and the game's own draws stay as they were); good and bad alternate. */
  static pickRedPool(seed: number, noBoss = false): RedMod[] {
    const r = mulberry32((seed ^ 0x2545f491) >>> 0);
    const pick = (good: boolean, n: number) => {
      const ids = RED_MODS.filter((m) => m.good === good && !(noBoss && BOSS_ONLY.includes(m.id))).map((m) => m.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      return ids.slice(0, n);
    };
    const nGood = Math.round(RED_POOL * RED_GOOD), good = pick(true, nGood), bad = pick(false, RED_POOL - nGood);
    // wheel order: the bad slices spread out between the good ones
    const out: RedMod[] = [];
    good.forEach((g, i) => { out.push(g); if (i % 2 === 0 && bad.length) out.push(bad.shift()!); });
    return [...out, ...bad];
  }
  /** This fight's red wheel, with as many bad mods taken off as the mods say (redRemoveBad). */
  private makeRedPool(): RedMod[] {
    let drop = this.mods.redRemoveBad;
    return Game.pickRedPool(this.seed, !this.bosses.length).filter((id) => redMod(id).good || drop-- <= 0);
  }
  /** A red peg: its wheel decides now which mod the next shot gets (shown once it has stopped). */
  private redHit(peg: Peg) {
    this.redLeft--;
    // a good mod three times in four, and always after a bad one; within each side all are equally likely
    // (no bad mod left on the wheel: always a good one; the roll is drawn all the same, so the draws stay in step)
    const roll = this.rng(), good = this.redLastBad || roll < this.redGood || !this.redPool.some((id) => !redMod(id).good);
    this.redLastBad = !good;
    const pool = this.redPool.filter((id) => redMod(id).good === good);
    const mod = pool[Math.floor(this.rng() * pool.length)];
    // a Lucky Spin wheel is already turning: no second wheel, the mod is simply won
    if (this.spinHold > 0) { this.nextMod = mod; this.ev.popup(`Next shot: ${redMod(mod).name}`, peg.x, peg.y + 0.7, '#ff8aa0', true); return; }
    this.redPending = { mod, peg };
    this.spinHold = 2.1;
    this.ev.redSpin?.(this.redPool.indexOf(mod), peg.x, peg.y);
  }

  /** The turn starts: last turn's mod is over, a won one takes effect. */
  private startMod() {
    // the bucket keeps its place when its speed changes
    this.bucketOff += this.time * (this.bucketSpeedFor(this.mod, this.curses) - this.bucketSpeedFor(this.nextMod, this.nextCurses));
    this.mod = this.nextMod;
    this.nextMod = null;
    this.curses = this.nextCurses;
    this.nextCurses = [];
    const m = this.mod;
    if (!m) return;
    const open = (p: Peg) => !p.removed && !p.lit && !p.def.boss;
    if (m === 'stun' || m === 'breaker') {
      // shields drop (the boss's own crystal armor too)
      for (const p of this.pegs) if (p.shielded && p.shield > 0 && !p.removed) { p.shield = 0; this.ev.shieldBreak(p); }
    } else if (m === 'heal') {
      const B = this.boss;
      if (B && B.hp > 0) {
        const n = Math.min(3, B.max - B.hp);
        B.hp += n;
        this.ev.popup(`+${n} HP`, B.peg.x, B.peg.y + B.def.r + 0.4, '#ff8aa0', true);
      }
    } else if (m === 'armor') {
      for (const B of this.bosses) if (B.hp > 0) { B.peg.shielded = true; B.peg.shield = 1; }
    } else if (m === 'iron') {
      for (const p of this.shuffle(this.pegs.filter((p) => open(p) && p.def.shape === 'round' && !p.shield)).slice(0, 6)) { p.shielded = true; p.shield = 1; }
    } else if (m === 'shuffle') {
      // the orange pegs left move to other places (blue ones take theirs)
      const pool = this.pegs.filter((p) => open(p) && (p.kind === 'orange' || p.kind === 'blue'));
      const n = pool.filter((p) => p.kind === 'orange').length;
      this.shuffle(pool).forEach((p, i) => { p.kind = i < n ? 'orange' : 'blue'; });
    } else if (m === 'bloom') {
      const list = this.shuffle(this.pegs.filter((p) => !p.removed && !p.lit && p.kind === 'blue' && !p.def.boss)).slice(0, 3);
      for (const p of list) p.kind = 'orange';
      this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
    } else if (m === 'gift') {
      this.ballsLeft++;
      this.stats.freeBalls++;
      this.ev.freeBall('Gift!', CANNON.x, CANNON.y - 2);
    }
    this.ev.modStart?.(m);
  }

  private finishSpin() {
    const rp = this.redPending;
    if (rp) {
      this.redPending = null;
      this.nextMod = rp.mod;
      const M = redMod(rp.mod);
      this.ev.popup(`Next shot: ${M.name}`, rp.peg.x, rp.peg.y + 0.7, M.good ? '#9aff9a' : '#ff8aa0', true);
    }
    const sp = this.spinPending;
    this.spinPending = null;
    if (!sp) return;
    const { outcome, peg } = sp;
    const ball = sp.ball && sp.ball.alive ? sp.ball : this.balls.find((b) => b.alive) ?? null;
    if (outcome === 'freeball') {
      this.pendingFreeBalls.push({ reason: 'Lucky Spin!', x: peg.x, y: peg.y });
      this.ev.popup('Free Ball!', peg.x, peg.y + 0.7, '#ffe066', true);
      return;
    }
    if (outcome === 'jackpot') {
      this.addScore(LUCKY_JACKPOT);
      this.ev.popup(`Jackpot! +${LUCKY_JACKPOT.toLocaleString('en-US')}`, peg.x, peg.y + 0.7, '#ffe066', true);
      return;
    }
    if (CHARGED_POWERS.includes(outcome) && this.spunPower !== outcome) { this.powerCharges = 0; this.spunPower = outcome; }
    this.ev.power(outcome, peg.x, peg.y);
    this.applyPower(outcome, peg, ball);
  }

  private applyPower(p: PowerId, peg: Peg, ball: Ball | null) {
    switch (p) {
      case 'farsight':
        this.powerCharges += 3;
        this.ev.popup('Far Sight x3', peg.x, peg.y + 0.7, '#9cd0ff', true);
        break;
      case 'twinspark':
        if (ball) {
          const v = ball.body.getLinearVelocity();
          const pos = ball.body.getPosition();
          const sx = pos.x, sy = pos.y, svx = -v.x || 2, svy = Math.max(v.y, 3);
          this.postStep.push(() => this.spawnBall(sx, sy, svx, svy, true));
          this.ev.popup('Twin Spark!', peg.x, peg.y + 0.7, '#ffe6a0', true);
        }
        break;
      case 'emberball':
        // charges the NEXT shot: the cannon loads a fireball (see shotFire)
        this.powerCharges += 1;
        this.ev.popup('Emberball ready!', peg.x, peg.y + 0.7, '#ff9a4a', true);
        break;
      case 'rumble': {
        this.ev.popup('Rumble Burst!', peg.x, peg.y + 0.7, '#d6ff7a', true);
        const near = this.pegs.filter((q) => !q.removed && !q.lit && Math.hypot(q.x - peg.x, q.y - peg.y) < 2.7);
        near.forEach((q, i) => this.chainQueue.push({ peg: q, from: peg, t: this.time + 0.02 * i }));
        if (ball) {
          const bp = ball.body.getPosition();
          const dx = bp.x - peg.x, dy = bp.y - peg.y;
          const l = Math.hypot(dx, dy) || 1;
          ball.body.setLinearVelocity(new Vec2((dx / l) * 6, Math.abs(dy / l) * 6 + 4));
        }
        break;
      }
      case 'lilypad':
        this.powerCharges += 1;
        this.postStep.push(() => this.spawnLily());
        this.ev.popup('Lily Leap!', peg.x, peg.y + 0.7, '#8affc0', true);
        break;
      case 'vinechain':
        // charges the NEXT shot: the vines grow from every peg that ball hits (see shoot)
        this.powerCharges += 1;
        this.ev.popup('Vine Chain ready!', peg.x, peg.y + 0.7, '#b6ff8a', true);
        break;
      case 'starfall':
        this.starfall(peg);
        this.ev.popup('Starfall!', peg.x, peg.y + 0.7, '#fff1a0', true);
        break;
      case 'arrow':
        // charges the NEXT shot: its first peg contact looses the arrow (see onBeginContact)
        this.powerCharges += 1;
        this.ev.popup('Piercing Arrow ready!', peg.x, peg.y + 0.7, '#c8ff9a', true);
        break;
      case 'flippers':
        // charges the NEXT shot: the flippers rise for exactly that one shot (see shotFlippers)
        this.powerCharges += 1;
        this.ev.popup('Flippers ready!', peg.x, peg.y + 0.7, '#8ae0ff', true);
        break;
      case 'luckyspin':
        break;
      case 'shadowstep':
        // charges the next miss: a ball falling off the bottom reappears at the top once
        this.powerCharges += 1;
        this.ev.popup('Shadow Step ready!', peg.x, peg.y + 0.7, '#d0a8ff', true);
        break;
    }
  }

  /** Orange Rush (many oranges in one shot) and Whirlwind (many ball hits in a blink). */
  private styleShots(peg: Peg, ball: Ball | null, chained: boolean) {
    if (this.feverActive) return;
    if (peg.kind === 'orange') {
      this.shotOrange++;
      const st = ORANGE_RUSH[this.rushStep];
      if (st && this.shotOrange >= st.n) {
        this.rushStep++;
        this.stats.rushes++;
        const pts = this.styleBonus(st.pts);
        this.addScore(pts);
        this.ev.styleShot(st.name, pts, peg.x, peg.y);
      }
    }
    if (ball && !chained && !ball.fire) {
      const r = this.rapid;
      r.push(this.time);
      while (r.length && this.time - r[0] > WHIRL_WINDOW) r.shift();
      const st = WHIRLWIND[this.whirlStep];
      if (st && r.length >= st.n) {
        this.whirlStep++;
        this.stats.whirls++;
        const pts = this.styleBonus(st.pts);
        this.addScore(pts);
        this.ev.styleShot(st.name, pts, peg.x, peg.y);
      }
    }
  }

  /** Style shots (long shot, bank shot, orange rush, whirlwind) are easy to repeat in a duel, so there they count a tenth. */
  private styleBonus(pts: number) {
    return this.duel && !this.coop ? pts / 10 : pts;
  }

  private addScore(pts: number) {
    if (this.mod === 'clover') pts *= 2;
    this.score += pts;
    this.shotScore += pts;
    const th = [25000, 75000, 125000];
    while (this.freeBallThresholdsHit < th.length && this.shotScore >= th[this.freeBallThresholdsHit]) {
      this.freeBallThresholdsHit++;
      this.pendingFreeBalls.push({ reason: 'Free Ball!', x: CANNON.x, y: CANNON.y - 2 });
    }
  }

  /** The red peg moves on every turn (until both have been hit); never on a peg of another colour. */
  private pickRed() {
    for (const p of this.pegs) if (p.kind === 'red' && !p.lit) p.kind = 'blue';
    if (this.redLeft <= 0 || this.feverActive) return;
    const blues = this.pegs.filter((p) => p.kind === 'blue' && !p.removed && !p.lit && !p.def.boss);
    if (blues.length) blues[Math.floor(this.rng() * blues.length)].kind = 'red';
  }

  /** A peg kind's own points factor from the relics (colorMult), 1 without one. */
  private colorFactor(kind: Peg['kind']) {
    const c = this.mods.colorMult;
    return (c[kind as keyof typeof c] ?? 1) * (c.any ?? 1);
  }

  /** The turn starts: pegs from the relics come back (respawn), blue pegs turn into other kinds (shotPegs), and on
   *  the first turn also the level's own (stagePegs). With random numbers of their own, so the game's own draws
   *  (purple, red) stay exactly as without these relics. */
  private turnPegs() {
    const M = this.mods;
    const has = (o: Partial<Record<string, number>>) => Object.values(o).some((n) => n && n > 0);
    if (!M.respawn.length && !has(M.shotPegs) && !(this.shotIndex === 0 && has(M.stagePegs))) return;
    if (this.feverActive) return;
    const r = mulberry32(((this.seed ^ 0x51ed270b) + this.shotIndex * 7919) >>> 0);
    const any = <T>(list: T[]) => list[Math.floor(r() * list.length)];
    // gold, bomb, ice and portal pegs only on round pegs (their art is round)
    const round = (k: string) => k === 'gold' || k === 'bomb' || k === 'ice' || k === 'portal';
    const live = (k: string) => this.pegs.filter((p) => p.kind === 'blue' && !p.removed && !p.lit && !p.def.boss && (!round(k) || p.def.shape === 'round'));
    let greens = 0, changed = false;
    /** a peg becomes this kind; false when it cannot (no partner for a portal) */
    const make = (p: Peg, k: PegColor): boolean => {
      if (k === 'red') {
        // the red peg wanders (see pickRed): one more of it, with its wheel
        this.redLeft++;
        if (!this.redPool.length) this.redPool = this.makeRedPool();
        if (p.kind !== 'blue' && p.removed) p.kind = 'blue';
        return true;
      }
      if (k === 'portal') {
        const others = live('portal').filter((q) => q !== p);
        if (!others.length) return false;
        const q = others.sort((u, v) => Math.hypot(v.x - p.x, v.y - p.y) - Math.hypot(u.x - p.x, u.y - p.y))[0];
        p.kind = q.kind = 'portal'; p.partner = q.id; q.partner = p.id;
        return true;
      }
      p.kind = k;
      p.fixed = k === 'purple' || undefined;
      if (k === 'green') greens++;
      if (k === 'ice') { p.shielded = true; p.shield = 1; }
      return true;
    };
    if (this.shotIndex > 0) for (const rule of M.respawn) {
      const every = Math.max(1, Math.round(rule.every));
      if (this.shotIndex % every !== 0 || !(r() < rule.chance)) continue;
      // only gone pegs that can come back where they were (not moving ones, not bosses)
      const gone = this.pegs.filter((p) => p.removed && !p.def.boss && !p.def.motion && !p.body);
      const mine = gone.filter((p) => p.kind === rule.color && (!round(rule.color) || p.def.shape === 'round'));
      if (!mine.length) continue;
      const from = any(mine);
      const spots = rule.same ? [from] : gone.filter((p) => !round(rule.color) || p.def.shape === 'round');
      const to = any(spots);
      if (to !== from) { from.kind = 'blue'; from.partner = undefined; } // the gone peg's kind has moved to the new place
      to.removed = false; to.removing = 0; to.lit = false; to.touchCount = 0; to.partner = undefined;
      to.kind = 'blue';
      if (!make(to, rule.color)) to.removed = true;
      changed = true;
    }
    const turn = (list: Partial<Record<PegColor, number>>) => {
      for (const [k, n] of Object.entries(list) as [PegColor, number][]) {
        for (let i = 0; i < n; i++) {
          if (k === 'blue') break; // blue pegs are blue already
          const blues = live(k);
          if (!blues.length || !make(any(blues), k)) break;
          changed = true;
        }
      }
    };
    if (this.shotIndex === 0) turn(M.stagePegs);
    turn(M.shotPegs);
    if (changed) {
      this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
      this.stats.greenTotal += greens;
    }
  }

  private pickPurple() {
    for (const p of this.pegs) if (p.kind === 'purple' && !p.lit && !p.fixed) p.kind = 'blue';
    const blues = this.pegs.filter((p) => p.kind === 'blue' && !p.removed && !p.lit);
    // one, and one more for each Violet Geode (the first pick draws the same number as ever, so replays agree)
    for (let k = 0; k <= this.mods.extraPurple && blues.length; k++) blues.splice(Math.floor(this.rng() * blues.length), 1)[0].kind = 'purple';
  }

  private setSlowMo(on: boolean, peg?: Peg) {
    if (on === this.slowMoActive) return;
    this.slowMoActive = on;
    this.slowMoTarget = on ? peg ?? null : null;
    this.ev.slowMo(on, peg?.x ?? 0, peg?.y ?? 0);
  }

  private updateMovingPegs(dt: number, snap = false) {
    for (const peg of this.pegs) {
      const m = peg.def.motion;
      if (!m || peg.removed) continue;
      const { x: tx, y: ty, a: ta } = Game.pegPose(peg.def, this.time + dt - (peg.def.boss ? this.bossLag : 0));
      if (peg.body) {
        if (snap || dt === 0) {
          peg.body.setTransform(new Vec2(tx, ty), ta);
          peg.body.setLinearVelocity(new Vec2(0, 0));
        } else {
          const p = peg.body.getPosition();
          peg.body.setLinearVelocity(new Vec2((tx - p.x) / dt, (ty - p.y) / dt));
          let da = ta - peg.body.getAngle();
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          peg.body.setAngularVelocity(da / dt);
        }
      } else {
        peg.x = tx; peg.y = ty; peg.angle = ta;
      }
    }
  }

  /** Advance simulation by real dt seconds. */
  update(realDt: number) {
    this.feverHold = Math.max(0, this.feverHold - realDt);
    const net = this.net, watching = !!net?.watching;
    if (watching !== this.wasWatching) { this.wasWatching = watching; this.acc = 0; }
    if (this.spinHold > 0) {
      this.spinHold -= realDt;
      if (this.spinHold <= 0) {
        // online, the shooter's wheel decides when it stops; the watcher keeps turning until told
        if (watching) this.spinHold = 1e-4;
        else { this.spinHold = 0; this.report({ t: 'spin', s: this.step }); this.finishSpin(); }
      }
    }
    const target = this.spinHold > 0 ? 0.02 : this.slowMoActive ? 0.09 : this.feverHold > 0 ? 0.22 : 1;
    this.timeScale += (target - this.timeScale) * Math.min(1, realDt * 8);
    if (net && watching) {
      // replay: step to where the shooter was a moment ago (its pace already includes slow motion and the wheel)
      const goal = net.target();
      net.due(this.step);
      for (let n = 0; this.step < Math.floor(goal) && n < 40 && this.net?.watching; n++) {
        this.fixedStep();
        net.due(this.step);
      }
      this.interp = this.step < Math.floor(goal) ? 1 : Math.min(1, Math.max(0, goal - this.step));
    } else {
      const dt = Math.min(realDt, 0.05) * this.timeScale;
      this.acc += dt;
      // bucket motion (real game time, independent of shots)
      while (this.acc >= DT) {
        this.acc -= DT;
        this.fixedStep();
      }
      // Physics runs at a fixed 120 Hz of game time; in slow motion that is only every few frames,
      // so the renderer draws moving things between the last two steps.
      this.interp = Math.min(1, this.acc / DT);
    }
    // removal sequence
    if (this.state === 'clearing') {
      this.removeTimer -= realDt;
      while (this.removeTimer <= 0 && this.removeQueue.length) {
        const p = this.removeQueue.shift()!;
        this.removePeg(p);
        this.removeTimer += Math.max(0.025, 0.09 - this.removeQueue.length * 0.004);
      }
      if (this.coinHold > 0) {
        this.coinHold -= realDt;
        if (this.coinHold <= 0 && this.coinWin) {
          this.stats.coinWins++;
          this.ballsLeft++;
          this.stats.freeBalls++;
          this.ev.freeBall('Lucky Coin!', CANNON.x, CANNON.y - 2);
        }
      }
      if (!this.removeQueue.length && this.removeTimer <= -0.25 && this.coinHold <= 0) {
        // safety net: anything still lit joins the clean-up before the next turn starts
        const left = this.pegs.filter((p) => p.lit && !p.removed);
        if (left.length) { this.removeQueue = left; this.removeTimer = 0; }
        else if (!watching) {
          this.report({ t: 'end', s: this.step, d: this.digest() });
          this.endTurn();
        }
      }
    }
    // dissolve animation
    for (const p of this.pegs) if (p.removing > 0) {
      p.removing -= realDt * 3;
      if (p.removing <= 0) { p.removing = 0; }
    }
    // vine links fade
    this.vineLinks = this.vineLinks.filter((v) => this.time - v.t < 0.8);
  }

  private fixedStep() {
    this.time += DT;
    this.bucketPrevX = this.bucketX;
    for (const b of this.balls) { const q = b.body.getPosition(); b.prevX = q.x; b.prevY = q.y; }
    const movers: [PegDef, Body][] = [];
    for (const p of this.pegs) if (p.def.motion && p.body) movers.push([p.def, p.body]);
    this.bossLag = Game.lagStep(this.bossLag, this.mod === 'stun');
    Game.drive(this.time, this.bucketBody, movers, this.feverActive, this.bucketMin(this.flippersVisible), this.bucketSpeed, this.bossLag, this.bucketOff);
    if (this.flipperBodies.length) this.driveFlippers();
    this.world.step(DT, 8, 3);
    this.bucketX = this.bucketBody.getPosition().x;
    for (const b of this.toDestroy) this.world.destroyBody(b);
    this.toDestroy.length = 0;
    if (this.queueLilyRemoval) {
      this.queueLilyRemoval = false;
      // the pad is used up; keep it only if another charge remains for this shot
      this.removeLily();
    }
    for (const b of this.toDestroy) this.world.destroyBody(b);
    this.toDestroy.length = 0;
    const post = this.postStep.splice(0);
    for (const fn of post) fn();

    // sync peg transforms
    for (const p of this.pegs) {
      if (p.body) {
        const pos = p.body.getPosition();
        p.x = pos.x; p.y = pos.y; p.angle = p.body.getAngle();
      }
    }

    // chain queue (vines / rumble)
    if (this.chainQueue.length) {
      const due = this.chainQueue.filter((c) => c.t <= this.time);
      this.chainQueue = this.chainQueue.filter((c) => c.t > this.time);
      for (const c of due) {
        if (c.peg.removed || c.peg.lit) continue;
        this.vineLinks.push({ ax: c.from.x, ay: c.from.y, bx: c.peg.x, by: c.peg.y, t: this.time, kind: c.kind });
        this.hitPeg(c.peg, null, true);
      }
    }

    // balls
    for (const ball of this.balls) {
      if (!ball.alive) continue;
      ball.age += DT;
      const pos = ball.body.getPosition();
      const vel = ball.body.getLinearVelocity();
      if (this.mod === 'magnet') Game.pull(ball.body, this.magnetTargets());
      if (ball.fire && !ball.noclip) {
        // fire ball keeps momentum and passes through pegs, lighting them by overlap
        for (const p of this.pegs) {
          if (p.removed || p.lit) continue;
          const r = p.def.shape === 'round' ? (p.def.boss ? p.def.boss.r : PEG_R) : (p.def.len ?? 0.8) / 2;
          if (Math.hypot(p.x - pos.x, p.y - pos.y) < r + FIRE_R) this.hitPeg(p, ball);
        }
      }
      // a flipper swing can be very fast: keep the ball at a speed the physics handles well
      if (ball.flipped) { const sp = vel.length(); if (sp > 24) ball.body.setLinearVelocity(new Vec2(vel.x * 24 / sp, vel.y * 24 / sp)); }
      // stuck detection
      if (vel.length() < 1.2) ball.slowTime += DT; else ball.slowTime = Math.max(0, ball.slowTime - DT * 2);
      if (ball.slowTime > 1.6) {
        ball.slowTime = 0;
        const near = this.pegs.filter((p) => p.lit && !p.removed && Math.hypot(p.x - pos.x, p.y - pos.y) < 1.2);
        if (near.length) near.forEach((p) => this.removePeg(p));
        else ball.body.setLinearVelocity(new Vec2((this.rng() - 0.5) * 4, 2));
      }
      // a ball may take as long as it likes while it keeps lighting pegs; one that has drifted for a long time
      // without lighting anything (caught between moving pegs, say) drops through the pegs instead of vanishing
      if (!ball.noclip && ball.age > 30 && ball.age - (ball.lastNew ?? 0) > 10) {
        ball.noclip = true;
        for (let f = ball.body.getFixtureList(); f; f = f.getNext()) f.setSensor(true);
      }
      if (pos.y < -0.6 && !this.feverActive && this.chargePower === 'shadowstep' && (this.shadowFree > 0 || this.powerCharges > 0)) {
        // Shadow Step: the ball slips through the shadows and drops in again from the top (a relic: a charge does
        // it more than once in the same shot)
        if (this.shadowFree > 0) this.shadowFree--;
        else { this.powerCharges--; this.shadowFree = this.mods.shadowRepeat; }
        const x = Math.max(1, Math.min(FIELD_W - 1, pos.x));
        this.ev.power('shadowstep', pos.x, 0.2);
        const b = ball.body;
        this.postStep.push(() => { b.setPosition(new Vec2(x, FIELD_H - 2.2)); b.setLinearVelocity(new Vec2(vel.x * 0.4, -2)); });
        ball.slowTime = 0;
        this.ev.popup('Shadow Step!', x, FIELD_H - 2.6, '#d0a8ff', true);
        continue;
      }
      if (pos.y < -1.2) {
        ball.alive = false;
        this.ev.ballOut(pos.x);
        if (this.feverActive && this.feverBowlHit < 0 && (!this.duel || this.coop)) {
          const bowl = Math.max(0, Math.min(4, Math.floor((pos.x / FIELD_W) * 5)));
          this.feverBowlHit = bowl;
          this.score += FEVER_BOWLS[bowl];
          this.stats.bowl = FEVER_BOWLS[bowl];
          this.ev.feverBowl(FEVER_BOWLS[bowl], bowl);
        }
      }
      // Slow-mo: approaching the final orange peg
      const last = this.feverActive || !this.settingsSlowMo ? null : this.finisher();
      if (last) {
        const dx = last.x - pos.x, dy = last.y - pos.y;
        const d = Math.hypot(dx, dy);
        const approaching = (dx * vel.x + dy * vel.y) > 0;
        if (d < 2.8 && approaching) this.setSlowMo(true, last);
        else if (this.slowMoActive && (d > 3.4 || !approaching)) this.setSlowMo(false);
      }
    }
    for (const b of this.balls) if (!b.alive && b.body) { this.world.destroyBody(b.body); }
    this.balls = this.balls.filter((b) => b.alive);

    // the shot is over once every ball is gone AND every delayed chain (vines, rumble, starfall, arrow) and
    // the lucky wheel have played out: pegs they light later would otherwise stay lit on the field
    if ((this.state === 'shot' || this.state === 'fever') && this.balls.length === 0 && this.chainQueue.length === 0 && !this.spinPending && !this.redPending) {
      this.shotEndTimer += DT;
      if (this.shotEndTimer > 0.15) {
        this.shotEndTimer = 0;
        this.endShot();
        this.shotEnded = true;
      }
    }
    this.step++;
    // (only worked out when someone listens: an online watcher or a replay being recorded)
    if (!this.net?.watching && (this.net || this.tap)) {
      if (this.shotEnded) this.report({ t: 'shotEnd', s: this.step, d: this.digest() });
      else if ((this.state === 'shot' || this.state === 'fever') && this.step % 12 === 0) this.report({ t: 'ck', s: this.step, ...this.checkpoint() });
    }
    this.shotEnded = false;
  }

  /** The peg whose hit would win the level (slow motion as a ball comes close), if there is one. */
  private finisher() {
    if (this.bosses.length) {
      const alive = this.bosses.filter((b) => b.hp > 0);
      return alive.length === 1 && alive[0].hp <= 1 + this.mods.bossDmg ? alive[0].peg : null;
    }
    return this.orangeLeft === 1 ? this.pegs.find((p) => p.kind === 'orange' && !p.lit && !p.removed) ?? null : null;
  }

  private removePeg(p: Peg) {
    if (p.removed) return;
    p.removed = true;
    p.removing = 1;
    if (p.body) { this.toDestroy.push(p.body); p.body = null; }
    this.ev.pegRemoved(p);
  }

  private endShot() {
    this.setSlowMo(false);
    this.activePowerShot = null;
    if (this.lilyActive && this.powerCharges <= 0) this.removeLily();
    if (this.flippersOn && !(this.chargePower === 'flippers' && this.powerCharges > 0)) this.removeFlippers();
    // Honeycomb (Wildwood relic): the shot pays a share of its own points again
    if (this.mods.shotBonus > 0 && this.shotScore > 0) {
      const bonus = Math.round((this.shotScore * this.mods.shotBonus) / 10) * 10;
      if (bonus > 0) {
        this.score += bonus;
        this.shotScore += bonus;
        this.ev.popup(`Honeycomb +${bonus.toLocaleString('en-US')}`, CANNON.x, CANNON.y - 2.2, '#ffd45a', false);
      }
    }
    if (this.shotScore > this.stats.biggestShot) this.stats.biggestShot = this.shotScore;
    const caught = this.pendingFreeBalls.length > 0;
    for (const f of this.pendingFreeBalls) {
      this.ballsLeft++;
      this.stats.freeBalls++;
      this.ev.freeBall(f.reason, f.x, f.y);
    }
    this.pendingFreeBalls.length = 0;
    if (this.feverActive) {
      this.aced = this.pegs.every((p) => p.removed || p.lit);
      if (this.aced && !this.duel) {
        // Aced: not a single peg was left for the celebration (the bonus is kept in stats.perfect, the saved name)
        this.score += ACED_BONUS;
        this.stats.perfect = ACED_BONUS;
        this.ev.acedBonus(ACED_BONUS);
      }
      // the fewer balls it took, the bigger the bonus
      const sharp = this.duel ? 0 : SHARPSHOOTER[this.stats.shots - 1] ?? 0;
      if (sharp) {
        this.score += sharp;
        this.stats.sharpshooter = sharp;
        this.ev.sharpshooter(sharp, this.stats.shots);
      }
      // Wildwood Run: clearing every orange peg wins only with the score target reached (co-op: the team's score)
      if ((!this.duel || this.coop) && this.mods.target > 0 && this.teamScore < this.mods.target) {
        this.state = 'lost';
        this.ev.lost();
        return;
      }
      // Everything left lights up in celebration, then win.
      for (const p of this.pegs) if (!p.removed) p.lit = true;
      // every ball left is worth a bonus; GameView cashes them in one by one (Endless carries them on)
      // (co-op: both players' balls, each cashed in for its owner; a duel has none)
      this.ballBonusLeft = this.carryBalls || (this.duel && !this.coop) ? 0
        : this.duel ? this.ballsLeft + this.duel.sides[1 - this.duel.turn].balls : this.ballsLeft;
      this.state = 'won';
      this.ev.won();
      return;
    }
    this.removeQueue = this.pegs.filter((p) => p.lit && !p.removed).sort((a, b) => a.litAt - b.litAt);
    this.removeTimer = 0.2;
    this.state = 'clearing';
    // a shot that touched nothing at all gets a coin toss for a free ball
    if (!caught && this.shotTouches === 0) {
      const heads = this.rng() < 0.5;
      this.coinWin = !this.mods.noCoin && (heads || this.mods.luckyCoin || (this.mods.coinLuck > 0 && this.rng() < this.mods.coinLuck));
      this.coinHold = 2.6;
      this.ev.coinFlip(this.coinWin, !this.mods.noCoin && this.mods.luckyCoin);
    }
  }

  /** Cash in one remaining ball after a won level; returns the points (0 when none are left). */
  takeBallBonus() {
    if (this.ballBonusLeft <= 0) return 0;
    // co-op: once this player's balls are in, the partner's follow (each scores their own)
    if (this.duel && this.ballsLeft <= 0) {
      const o = 1 - this.duel.turn;
      if (this.duel.sides[o].balls > 0) { this.saveSide(); this.loadSide(o); }
    }
    this.ballBonusLeft--;
    this.ballsLeft = Math.max(0, this.ballsLeft - 1);
    // co-op: both players' balls count, so each is worth half
    const pts = this.coop ? Game.BALL_BONUS / 2 : Game.BALL_BONUS;
    this.score += pts;
    this.stats.ballBonus += pts;
    return pts;
  }

  private endTurn() {
    if (this.state !== 'clearing') return;
    // Wildwood Run: the score target reached clears the level (co-op: the team's score)
    if ((!this.duel || this.coop) && this.mods.target > 0 && this.teamScore >= this.mods.target) {
      this.targetMet = true;
      this.ballBonusLeft = 0;
      this.state = 'won';
      this.ev.won();
      return;
    }
    for (const B of this.bosses) while (B.rage > 0 && B.hp > 0) this.bossRage(B);
    // mastery (and the Wildwood Mastery V, Wrath): every few shots each boss also makes a skill call of its own
    for (const B of this.bosses) {
      const k = B.def.every ?? (this.mods.bossEvery || undefined);
      if (k && B.hp > 0 && this.shotIndex > 0 && this.shotIndex % k === 0) this.bossAct(B, [this.nextSkill(B)], 'The boss strikes');
    }
    this.pegWave();
    this.bossRefill();
    if (this.duel) {
      // players alternate; whoever is out of balls sits out; the round ends when both are out
      this.saveSide();
      const cur = this.duel.turn, other = 1 - cur;
      const next = this.duel.sides[other].balls > 0 ? other : this.duel.sides[cur].balls > 0 ? cur : -1;
      if (next < 0) {
        this.state = 'lost';
        this.ev.lost();
        return;
      }
      if (next !== cur) this.loadSide(next);
    } else if (this.ballsLeft <= 0) {
      this.state = 'lost';
      this.ev.lost();
      return;
    }
    this.rng = mulberry32(this.seed + this.shotIndex * 7919);
    this.turnPegs();
    this.pickPurple();
    this.pickRed();
    this.startMod();
    this.state = 'aim';
    this.ev.turnStart();
  }

  // ---------- physics world (shared by the real game and the aim preview) ----------
  // The real world is rebuilt from a KinState snapshot at every shot. The aim
  // preview builds an identical world from the same snapshot and steps it with
  // the same code (Game.drive + world.step), so the predicted path and the real
  // flight are the same, bit for bit.

  captureState(): KinState {
    const b = this.bucketBody;
    const bucket = b
      ? { x: b.getPosition().x, y: b.getPosition().y, vx: b.getLinearVelocity().x, vy: b.getLinearVelocity().y }
      : { x: this.bucketX, y: BUCKET_Y, vx: 0, vy: 0 };
    const pegs = new Map<number, BodyState>();
    for (const p of this.pegs) {
      if (p.removed) continue;
      const q = p.body;
      pegs.set(p.id, q
        ? { x: q.getPosition().x, y: q.getPosition().y, a: q.getAngle(), vx: q.getLinearVelocity().x, vy: q.getLinearVelocity().y, w: q.getAngularVelocity() }
        : { x: p.x, y: p.y, a: p.angle, vx: 0, vy: 0, w: 0 });
    }
    return { time: this.time, bucket, pegs, lag: this.bossLag };
  }

  private buildWorld(st: KinState, lily: boolean, flippers = false): BuiltWorld {
    const world = new World({ gravity: new Vec2(0, -GRAVITY * this.mods.gravity) });
    Game.addWalls(world);
    const bucket = world.createBody({ type: 'kinematic', position: new Vec2(st.bucket.x, st.bucket.y) });
    bucket.setLinearVelocity(new Vec2(st.bucket.vx, st.bucket.vy));
    Game.addBucketFixtures(bucket, this.bucketHalf);
    bucket.createFixture(new Box(this.bucketHalf - 0.14, 0.22, new Vec2(0, -0.05), 0), { isSensor: true, userData: { type: 'bucketSensor' } as Tag });
    const bodies = new Map<Peg, Body>();
    const movers: [PegDef, Body][] = [];
    for (const peg of this.pegs) {
      const q = st.pegs.get(peg.id);
      if (!q || peg.removed) continue;
      const moving = !!peg.def.motion;
      const body = world.createBody({ type: moving ? 'kinematic' : 'static', position: new Vec2(q.x, q.y), angle: q.a });
      if (moving) {
        body.setLinearVelocity(new Vec2(q.vx, q.vy));
        body.setAngularVelocity(q.w);
        movers.push([peg.def, body]);
      }
      Game.addPegFixtures(body, peg.def, { restitution: 0.66, friction: 0.08, userData: { type: 'peg', peg } as Tag });
      bodies.set(peg, body);
    }
    return { world, bucket, bodies, movers, lily: lily ? Game.addLily(world) : null, flippers: flippers ? Game.addFlippers(world, this.flip) : [] };
  }

  private adoptWorld(ws: BuiltWorld) {
    this.toDestroy.length = 0; // bodies of the old world
    for (const p of this.pegs) p.body = ws.bodies.get(p) ?? null;
    this.lilyBody = ws.lily;
    this.lilyActive = !!ws.lily;
    this.flipperBodies = ws.flippers;
    ws.world.on('begin-contact', (c) => this.onBeginContact(c));
    ws.world.on('pre-solve', (c) => this.onPreSolve(c));
  }

  private static addLily(world: World) {
    const body = world.createBody({ type: 'static', position: new Vec2(FIELD_W / 2, -0.05) });
    body.createFixture(new Box(FIELD_W / 2, 0.12), { restitution: 1.15, userData: { type: 'lily' } as Tag });
    return body;
  }

  private static makeBall(world: World, x: number, y: number, vx: number, vy: number, tag: Tag, r = BALL_R) {
    const body = world.createBody({ type: 'dynamic', position: new Vec2(x, y), bullet: true, linearDamping: 0.02 });
    // a bigger ball keeps the same mass, so it bounces off the bucket and flippers the same way
    body.createFixture(new Circle(r), { density: (BALL_R / r) ** 2, restitution: 0.72, friction: 0.05, filterGroupIndex: -1, userData: tag });
    body.setLinearVelocity(new Vec2(vx, vy));
    return body;
  }

  /** Sets the velocities of the bucket and moving pegs for the step that ends at game time `time`. */
  /** `bucketMin` > 0 (flippers up): the bucket sweeps on a narrower path, keeping its centre that far from the walls. */
  /** Magnet Ball: where the ball is drawn to (unlit orange pegs, standing bosses) */
  private magnetTargets(bodies?: Map<Peg, Body>) {
    const out: { x: number; y: number }[] = [];
    for (const p of this.pegs) {
      if (p.removed || p.lit || !(p.kind === 'orange' || (p.kind === 'boss' && this.bosses.some((B) => B.peg === p && B.hp > 0)))) continue;
      const b = bodies?.get(p);
      out.push(b ? b.getPosition() : { x: p.x, y: p.y });
    }
    return out;
  }
  /** Magnet Ball: a pull towards the nearest target, stronger close by */
  private static pull(body: Body, targets: { x: number; y: number }[]) {
    const q = body.getPosition();
    let best = null as { x: number; y: number } | null, d = Infinity;
    for (const t of targets) { const e = Math.hypot(t.x - q.x, t.y - q.y); if (e < d) { d = e; best = t; } }
    if (!best || d < 0.05) return;
    const a = MAGNET * Math.min(1, 4 / d) * body.getMass();
    body.applyForceToCenter(new Vec2(((best.x - q.x) / d) * a, ((best.y - q.y) / d) * a), true);
  }

  /** Boss Stun: the bosses' lag grows while they are stunned and shrinks afterwards (they catch up at triple speed). */
  private static lagStep(lag: number, stunned: boolean) {
    return stunned ? lag + DT : lag > 0 ? Math.max(0, lag - 2 * DT) : 0;
  }

  private static drive(time: number, bucket: Body, movers: [PegDef, Body][], fever: boolean, bucketMin = 0, speed = 1, lag = 0, off = 0) {
    const bt = time * speed + off;
    const bx = bucketMin > 0 ? Game.bucketTargetX(bt, bucketMin) : Game.bucketTargetX(bt);
    const bp = bucket.getPosition();
    if (fever) {
      if (bp.y > -5) bucket.setTransform(new Vec2(bx, -10), 0);
      bucket.setLinearVelocity(new Vec2(0, 0));
    } else bucket.setLinearVelocity(new Vec2(Math.max(-BUCKET_MAX_V, Math.min(BUCKET_MAX_V, (bx - bp.x) / DT)), 0));
    for (const [def, body] of movers) {
      const q = Game.pegPose(def, time + DT - (def.boss ? lag : 0)), b = body.getPosition();
      body.setLinearVelocity(new Vec2((q.x - b.x) / DT, (q.y - b.y) / DT));
      let da = q.a - body.getAngle();
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      body.setAngularVelocity(da / DT);
    }
  }

  private shotFire() {
    return this.chargeFire() || (this.mods.emberEvery > 0 && (this.stats.shots + 1) % this.mods.emberEvery === 0);
  }
  private chargeFire() {
    return this.chargePower === 'emberball' && this.powerCharges > 0;
  }
  private shotLily() {
    return this.lilyActive || (this.chargePower === 'lilypad' && this.powerCharges > 0);
  }
  private shotFlippers() {
    return !this.feverActive && this.chargePower === 'flippers' && this.powerCharges > 0;
  }
  private previewKey() {
    return `${this.shotIndex}|${this.pegs.filter((p) => p.removed).length}|${this.lilyActive}|${this.powerCharges}|${this.chargePower}|${this.feverActive}|${this.mod}|${this.pegs.filter((p) => p.kind === 'orange').length}`;
  }

  /** Points where the predicted path touches a peg (Far Sight markers). */
  trajHits: { x: number; y: number }[] = [];
  private trajCache: { angle: number; extended: boolean; time: number; key: string; state: KinState; pts: { x: number; y: number }[]; hits: { x: number; y: number }[]; wall: number } | null = null;

  /**
   * Predicted path for the aim guide: up to the first peg contact, or with
   * Far Sight up to the third. It is exact: shoot() starts the real flight
   * from the same snapshot and world layout this simulation used.
   */
  trajectory(extended: boolean): { x: number; y: number }[] {
    const key = this.previewKey();
    const c = this.trajCache;
    if (c && c.extended === extended && c.key === key) {
      const age = this.time - c.time;
      const fresh = c.angle === this.aimAngle && age >= 0 && age < 1 / 30;
      if (fresh || performance.now() - c.wall < 33) { this.trajHits = c.hits; return c.pts; }
    }
    const st = this.captureState();
    const ws = this.buildWorld(st, this.shotLily(), this.shotFlippers());
    const fire = this.shotFire();
    let hits = 0, newHit = false, caught = false, lilyHit = false;
    // a contact is a visible bounce, not a fixture contact: a curved brick is made of several
    // fixtures, and touching two of them (or two bricks where they meet) is one bounce
    let lastPeg: Peg | null = null, lastHitStep = -99, stepNo = 0;
    ws.world.on('begin-contact', (ct) => {
      const a = ct.getFixtureA().getUserData() as Tag, b = ct.getFixtureB().getUserData() as Tag;
      const o = a?.type === 'ball' ? b : b?.type === 'ball' ? a : null;
      if (o?.type === 'peg') {
        if (o.peg === lastPeg && stepNo - lastHitStep < 30) return;
        lastPeg = o.peg; lastHitStep = stepNo;
        newHit = true; // counted once per step: touching two bricks where they meet is one bounce
      }
      else if (o?.type === 'bucketSensor') caught = true;
      else if (o?.type === 'lily') lilyHit = true;
    });
    if (fire) ws.world.on('pre-solve', (ct) => {
      const a = ct.getFixtureA().getUserData() as Tag, b = ct.getFixtureB().getUserData() as Tag;
      if (a?.type === 'peg' || b?.type === 'peg') ct.setEnabled(false);
    });
    const p = this.launchPos(), v = this.launchVelocity();
    const ball = Game.makeBall(ws.world, p.x, p.y, v.x, v.y, { type: 'ball', ball: null as unknown as Ball }, this.shotRadius(fire));
    const pts = [{ x: p.x, y: p.y }];
    const hitPts: { x: number; y: number }[] = [];
    const maxHits = extended ? 3 : 1;
    const steps = Math.round((extended ? 8 : 2) / DT);
    let t = st.time, slow = 0, len = 0, lag = st.lag;
    const stunned = this.mod === 'stun', magnet = this.mod === 'magnet';
    for (let i = 0; i < steps; i++) {
      t += DT;
      stepNo = i;
      lag = Game.lagStep(lag, stunned);
      Game.drive(t, ws.bucket, ws.movers, this.feverActive, this.bucketMin(ws.flippers.length > 0), this.bucketSpeed, lag, this.bucketOff);
      ws.world.step(DT, 8, 3);
      if (magnet) Game.pull(ball, this.magnetTargets(ws.bodies));
      if (lilyHit && ws.lily) { ws.world.destroyBody(ws.lily); ws.lily = null; }
      const q = ball.getPosition(), last = pts[pts.length - 1];
      len += Math.hypot(q.x - last.x, q.y - last.y);
      pts.push({ x: q.x, y: q.y });
      // the plain guide only hints at the direction; Far Sight shows the whole path
      if (!extended && len > GUIDE_LEN) break;
      if (newHit) { hits++; hitPts.push({ x: q.x, y: q.y }); newHit = false; }
      // the real game nudges a stuck ball at random; nothing to predict past that
      if (ball.getLinearVelocity().length() < 1.2) slow += DT; else slow = Math.max(0, slow - DT * 2);
      if (hits >= maxHits || caught || q.y < -1.2 || slow > 1.6) break;
    }
    this.trajCache = { angle: this.aimAngle, extended, time: st.time, key, state: st, pts, hits: hitPts, wall: performance.now() };
    this.trajHits = hitPts;
    return pts;
  }

  // ---------- online duel ----------
  private toWire(st: KinState): WireKin {
    const pegs: number[][] = [];
    for (const p of this.pegs) {
      const q = st.pegs.get(p.id);
      if (q && p.def.motion) pegs.push([p.id, q.x, q.y, q.a, q.vx, q.vy, q.w]);
    }
    const b = st.bucket;
    return { time: st.time, bucket: [b.x, b.y, b.vx, b.vy], pegs, ...(st.lag ? { lag: st.lag } : {}) };
  }
  private fromWire(w: WireKin): KinState {
    const st = this.captureState();
    st.time = w.time;
    st.lag = w.lag ?? 0;
    st.bucket = { x: w.bucket[0], y: w.bucket[1], vx: w.bucket[2], vy: w.bucket[3] };
    for (const [id, x, y, a, vx, vy, wv] of w.pegs) if (st.pegs.has(id)) st.pegs.set(id, { x, y, a, vx, vy, w: wv });
    return st;
  }
  /** Ball and flipper states (sent every few steps of a shot, so a watcher can never drift far). */
  private checkpoint() {
    return {
      b: this.balls.map((ball) => { const p = ball.body.getPosition(), v = ball.body.getLinearVelocity(); return [p.x, p.y, v.x, v.y, ball.body.getAngle(), ball.body.getAngularVelocity()]; }),
      f: this.flipperBodies.map((f) => f.getAngle()),
    };
  }
  /** Watcher: put the balls where the shooter has them, but only if they differ (the same engine gives the
   *  very same numbers; moving a body would change its contact bookkeeping and so the rest of the flight). */
  private applyCheckpoint(b: number[][], f: number[]) {
    if (b.length === this.balls.length) {
      this.balls.forEach((ball, i) => {
        const [x, y, vx, vy, a, w] = b[i], body = ball.body, p = body.getPosition(), v = body.getLinearVelocity();
        // (a replay stores rounded numbers: anything closer than that is the same flight)
        const off = (u: number, w2: number) => Math.abs(u - w2) > 2e-4;
        if (off(p.x, x) || off(p.y, y) || off(body.getAngle(), a)) body.setTransform(new Vec2(x, y), a);
        if (off(v.x, vx) || off(v.y, vy)) body.setLinearVelocity(new Vec2(vx, vy));
        if (off(body.getAngularVelocity(), w)) body.setAngularVelocity(w);
      });
    }
    if (f.length === this.flipperBodies.length) this.flipperBodies.forEach((fb, i) => { if (Math.abs(fb.getAngle() - f[i]) > 2e-4) fb.setTransform(fb.getPosition(), f[i]); });
  }
  digest(): Digest {
    return {
      sides: this.duelSides.map((d) => ({ ...d, stats: { ...d.stats } })),
      lit: this.pegs.filter((p) => p.lit && !p.removed).map((p) => p.id),
      removed: this.pegs.filter((p) => p.removed).map((p) => p.id),
      broken: this.pegs.filter((p) => p.shielded && !p.shield).map((p) => p.id),
      state: this.state,
      fever: this.feverActive,
      ...(this.duel ? {} : { solo: { score: this.score, balls: this.ballsLeft, charges: this.powerCharges, spun: this.spunPower, stats: { ...this.stats }, coins: this.coins } }),
      ...(this.bosses.length ? { boss: this.bossHp } : {}),
      ...(this.bosses.length > 1 ? { bosses: this.bosses.map((b) => b.hp) } : {}),
      shielded: this.pegs.filter((p) => p.shielded).map((p) => p.id),
      ...(this.waves ? { gr: this.pegs.filter((p) => p.kind === 'green').map((p) => p.id), wv: this.waves } : {}),
      ...(this.level.masteryTier || this.waves ? { bt: this.bosses.map((b) => b.turn), orange: this.pegs.filter((p) => p.kind === 'orange').map((p) => p.id), cu: [this.nextCurses.join(','), this.curses.join(',')] as [string, string] } : {}),
      ...(this.level.red || this.redPool.length ? { red: [this.redLeft, this.nextMod ?? '', this.mod ?? '', Math.round(this.bossLag * 1000), Math.round(this.bucketOff * 1000), this.redLastBad ? 1 : 0] as [number, string, string, number, number, number] } : {}),
    };
  }
  /** Watcher: take over the shooter's results (normally they are identical already). Returns whether anything differed. */
  private applyDigest(d: Digest) {
    const mine = this.digest();
    const same = JSON.stringify({ ...mine, state: 0 }) === JSON.stringify({ ...d, state: 0 });
    if (same) return false;
    const lit = new Set(d.lit), removed = new Set(d.removed), broken = new Set(d.broken), shieldedIds = d.shielded ? new Set(d.shielded) : null;
    for (const p of this.pegs) {
      if (removed.has(p.id) && !p.removed) this.removePeg(p);
      else if (!removed.has(p.id) && p.removed && !p.body) { p.removed = false; p.removing = 0; } // regrown by a boss
      p.lit = lit.has(p.id) || removed.has(p.id);
      if (shieldedIds) p.shielded = shieldedIds.has(p.id);
      if (p.shielded) p.shield = broken.has(p.id) ? 0 : 1;
    }
    if (d.red) {
      this.redLeft = d.red[0];
      this.nextMod = (d.red[1] || null) as RedMod | null;
      this.mod = (d.red[2] || null) as RedMod | null;
      this.bossLag = d.red[3] / 1000;
      this.bucketOff = (d.red[4] ?? 0) / 1000;
      this.redLastBad = !!d.red[5];
    }
    if (d.red && !this.redPool.length) this.redPool = this.makeRedPool();
    if (d.wv !== undefined) this.waves = d.wv;
    if (d.gr) {
      const g = new Set(d.gr);
      for (const p of this.pegs) if (!p.def.boss && (p.kind === 'green' || p.kind === 'blue')) p.kind = g.has(p.id) ? 'green' : 'blue';
    }
    if (d.bt) d.bt.forEach((t, i) => { if (this.bosses[i]) this.bosses[i].turn = t; });
    if (d.cu) { const c = (s: string) => (s ? s.split(',') : []) as BossAbility[]; this.nextCurses = c(d.cu[0]); this.curses = c(d.cu[1]); }
    if (d.orange) {
      const o = new Set(d.orange);
      for (const p of this.pegs) if (!p.def.boss && (p.kind === 'orange' || p.kind === 'blue')) p.kind = o.has(p.id) ? 'orange' : 'blue';
      this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
    }
    if (d.bosses) d.bosses.forEach((hp, i) => { if (this.bosses[i]) this.bosses[i].hp = hp; });
    else if (this.boss && d.boss !== undefined) this.boss.hp = d.boss;
    if (d.solo) {
      const o = d.solo;
      this.score = o.score; this.ballsLeft = o.balls; this.powerCharges = o.charges; this.spunPower = o.spun; this.stats = { ...o.stats }; this.coins = o.coins;
    }
    if (this.duel) {
      const turn = this.duel.turn;
      this.duel.sides = d.sides.map((s) => ({ ...s, stats: { ...s.stats } }));
      this.loadSide(turn);
    }
    if (this.state === 'clearing') this.removeQueue = this.pegs.filter((p) => p.lit && !p.removed).sort((a, b) => a.litAt - b.litAt);
    return true;
  }
  /** Watcher: the shot is over where the shooter says so (if the replay still has a ball in play, it ends now). */
  private remoteShotEnd(d: Digest) {
    if (this.state === 'shot' || this.state === 'fever') {
      for (const b of this.balls) { b.alive = false; if (b.body) this.world.destroyBody(b.body); }
      this.balls = [];
      this.chainQueue = [];
      if (this.redPending) { this.nextMod = this.redPending.mod; this.redPending = null; }
      this.spinPending = null;
      this.spinHold = 0;
      if (d.fever && !this.feverActive) this.feverActive = true;
      this.endShot();
    }
    if (this.applyDigest(d)) this.ev.resynced?.();
    if (d.state === 'won' && this.state !== 'won') {
      for (const p of this.pegs) if (!p.removed) p.lit = true;
      this.state = 'won';
      this.ev.won();
    }
  }
  /** Watcher: the shooter's turn is over (everything still lit goes now). */
  private remoteEndTurn(d: Digest) {
    if (this.state !== 'clearing' && this.state !== 'won' && this.state !== 'lost') this.remoteShotEnd(d);
    if (this.state !== 'clearing') return;
    for (const p of this.removeQueue) this.removePeg(p);
    this.removeQueue = [];
    if (this.coinHold > 0) {
      this.coinHold = 0;
      if (this.coinWin) { this.stats.coinWins++; this.ballsLeft++; this.stats.freeBalls++; this.ev.freeBall('Lucky Coin!', CANNON.x, CANNON.y - 2); }
    }
    if (this.applyDigest(d)) this.ev.resynced?.();
    for (const p of this.pegs) if (p.lit && !p.removed) this.removePeg(p);
    this.endTurn();
  }
  /** Watcher: replay one thing the shooter did. */
  applyRemote(e: NetEvent) {
    this.tap?.(e);
    switch (e.t) {
      case 'shoot': this.shoot({ a: e.a, st: e.st }); break;
      case 'flip': this.setFlip(e.h, true); break;
      case 'spin': if (this.spinPending || this.redPending) { this.spinHold = 0; this.finishSpin(); } break;
      case 'ck': this.applyCheckpoint(e.b, e.f); break;
      case 'shotEnd': this.remoteShotEnd(e.d); break;
      case 'end': this.remoteEndTurn(e.d); break;
    }
  }

  dispose() {
    // planck has no explicit dispose; drop references
    this.balls = [];
  }
}
