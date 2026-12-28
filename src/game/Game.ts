import { World, Vec2, type Body, type Fixture, type Contact } from 'planck';
import { FIELD_W, type BossAbility, type LevelDef, type PegDef } from '../levels';
import { heroById, type Hero, type PowerId } from '../heroes';
import type { LevelSnapshot } from '../storage';
import { mods as fullMods, type Mods } from './mods';
import {
  RedMod, type PegKind, RED_GOOD, GIANT_R, BIG_BUCKET_HALF, SMALL_BUCKET_HALF, RACING, CHARGED_POWERS, Peg, Ball, Boss, GameState, GameEvents, BALL_R, FIRE_R,
  PEG_R, LinkKind, CANNON, AIM_MAX, LAUNCH_SPEED, BUCKET_HALF, LAUNCHER_SCALE, FINALE_BOWLS, FlipperGeom, LuckyOutcome, MAX_FLIPS, ACED_BONUS,
  SHARPSHOOTER, DT, mulberry32, type SideCurse, KinState, NetEvent, WireKin, NetLink, Tag, newStats, GameStats, DuelSide, FIELD_MODS, Spot,
} from './rules';
import { withMorePegs, playablePegs, flipperGeom, bucketTargetX, pegPose, addLily, makeBall, pull, lagStep, drive, multiplierFor } from './field';
import { bossMethods, bossSkills } from './boss';
import { redWheelMethods } from './redwheel';
import { powerMethods } from './powers';
import { netSyncMethods, sameKey } from './netsync';
import { worldMethods } from './world';
import { hitMethods } from './hits';
import { LevelRewards } from './rewards';
import { addMethods } from '../methods';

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
  /** this shot only, from a reward (Rising Sap, Lucky Shot): the multiplier one step higher; every point counts double */
  shotSurge = false;
  shotDouble = false;
  shotHits = 0;
  /** this shot: oranges lit, ball hits in the last blink, trick steps already paid */
  shotOrange = 0;
  /** a boss level: an orange peg sent its spark this shot, so a purple peg hit later in the shot hurts the boss too */
  shotSpark = false;
  rapid: number[] = [];
  rushStep = 0;
  whirlStep = 0;
  shotIndex = 0;
  time = 0;
  timeScale = 1;
  /** fraction of a physics step elapsed since the last one, for render interpolation */
  interp = 0;
  finaleHold = 0;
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
  /** bounces the lily pad still gives before it sinks (one, more with Lotus Bloom: Mods.lilyExtra) */
  lilyLeft = 0;
  powerCharges = 0; // generic charge counter per hero
  /** Captain's Wheel: the power the charges currently belong to (null = the hero's own power) */
  spunPower: PowerId | null = null;
  /** Captain's Wheel: charged powers won while another one still had charges, in the order they were won. Each takes over
   *  once the charges before it are used up (see nextSpun); kept only in the level, never saved */
  spunChain: { power: PowerId; n: number }[] = [];
  /** the power that `powerCharges` counts */
  get chargePower(): PowerId { return this.spunPower ?? this.hero.power; }
  /** flippers are up for the current shot */
  flippersOn = false;
  flipperBodies: Body[] = [];
  /** this level's flipper size and position (for the player shooting: Long Oars makes them longer) */
  get flip(): FlipperGeom { return flipperGeom(this.level, this.mods.paddleLength); }
  /** player holds the flip button */
  flipHeld = false;
  /** flips left in this shot (the flippers swing at most MAX_FLIPS times per shot) */
  flipsLeft = MAX_FLIPS;
  /** Captain's Wheel: real seconds the wheel still turns (the game nearly stands still meanwhile) */
  spinHold = 0;
  spinPending: { outcome: LuckyOutcome; peg: Spot; ball: Ball | null } | null = null;
  /** Captain's Wheel: spins still to come, one after another once the wheel has stopped (a reward can give several) */
  spinQueue: { at: Spot; ball: Ball | null }[] = [];
  /** Endless mode: balls left after a cleared level carry over instead of being cashed in */
  carryBalls = false;
  activePowerShot: PowerId | null = null;
  slowMoActive = false;
  slowMoTarget: Peg | null = null;
  freeBallThresholdsHit = 0;
  finaleActive = false;
  finaleBowlHit = -1;
  /** Shadow Step: returns left in this shot without using a charge (a relic, `Mods.shadowRepeat`) */
  shadowFree = 0;
  /** the rewards of the player at the table (Mods.rewards): their counts this level */
  rewards = new LevelRewards(this);
  /** duel and co-op: each side's own */
  sideRewards: LevelRewards[] = [];
  stats: GameStats = newStats();
  /** Duel mode: two players take turns on one field (null in every other mode) */
  duel: { sides: DuelSide[]; turn: number } | null = null;
  /** every peg was hit before the Grand Finale lit the rest */
  aced = false;
  /** Balls still to be cashed in after a won level (GameView animates the tally). */
  ballBonusLeft = 0;
  static readonly BALL_BONUS = 10000;
  private shotTouches = 0;
  coinHold = 0;
  coinWin = false;
  rng: () => number;
  /** the level's random seed (orange pegs, coin tosses ...): a replay starts from the same one */
  readonly seed: number;
  private acc = 0;
  toDestroy: Body[] = [];
  removeQueue: Peg[] = [];
  private removeTimer = 0;
  /** free balls paid at the end of the shot (`reward`: from a reward rule, which is no catch for the coin toss) */
  pendingFreeBalls: { reason: string; x: number; y: number; reward?: boolean }[] = [];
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
  /** a rival (src/rivals.ts) plays this side: called before every physics step, so its shot and flips come exactly at the step it planned */
  pilot: (() => void) | null = null;
  private wasWatching = false;
  private shotEnded = false;
  /** rule changes (relics, curses, the rule of the day); all neutral by default */
  mods: Mods;
  /** Wildwood co-op: each player's own rule changes (their relics, skills and curses), in force on their own turns */
  sideMods: Mods[] | null = null;
  /** Wildwood co-op: each player's curses that touch the field, in force on that player's own turns only: their
   *  crystal shields (Iron Crystals; each with its shield as that player left it) and the bucket's speed factor */
  curseShields: { peg: Peg; shield: number }[][] = [];
  curseSide = -1;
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
  nearBoss(x: number, y: number) {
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
  redPending: { mod: RedMod; peg: Peg } | null = null;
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
  get redGood() {
    // relics can make the bad mods rarer (Mods.redBadMult)
    const base = this.level.masteryTier ? 2 / 3 : RED_GOOD;
    return Math.min(1, Math.max(0, 1 - (1 - base) * this.mods.redBadMult));
  }
  /** how far in from the walls the bucket's centre swings (0 = the usual) */
  bucketMin(flippers: boolean) {
    const extra = this.bucketHalf - BUCKET_HALF;
    return flippers ? this.flip.bucketMin + extra : extra !== 0 ? this.bucketHalf + 0.15 : 0;
  }
  /** the bucket's sweep: its speed, and a time offset that keeps it in place when the speed changes (Racing Bucket) */
  bucketOff = 0;
  bucketSpeedFor(m: RedMod | null, c: readonly BossAbility[]) { return this.mods.bucketSpeed * (m === 'racing' || c.includes('racing') ? RACING : 1); }
  get bucketSpeed() { return this.bucketSpeedFor(this.mod, this.curses); }
  /** the aim line is hidden (Fog) */
  get fogged() { return this.mod === 'fog' || this.curses.includes('fog'); }
  /** Blossom Seed: this many orange pegs more on this level (0: none, or the dice said no), and which (peg ids; shown
   *  blossoming at the start, not again when a level is resumed) */
  bloomed = 0;
  bloomPegs: number[] = [];
  /** pegs that relics and skills turned at the start of a fresh level (Blossom Seed, gold, bomb, ice, portal pegs ...),
   *  with the kind they had: the view shows them turning once the level is up */
  startTurns: { peg: Peg; from: PegKind }[] = [];

  /** Runs `fn` and reports every peg it turned to another colour, or brought back in a colour other than blue (with
   *  the kind it showed before: blue for one that came back), so the view can animate it. With `collect` the list is
   *  kept there instead (the level is still being built). Changes nothing in the game itself. */
  kindWatch(why: 'wheel' | 'boss' | 'relic', fn: () => void, collect?: { peg: Peg; from: PegKind }[]) {
    const before = this.pegs.map((p) => ({ kind: p.kind, gone: p.removed }));
    fn();
    const list: { peg: Peg; from: PegKind }[] = [];
    this.pegs.forEach((p, i) => {
      const b = before[i];
      if (!b || p.removed || p.lit || p.def.boss) return;
      if (b.gone ? p.kind !== 'blue' : p.kind !== b.kind) list.push({ peg: p, from: b.gone ? 'blue' : b.kind });
    });
    if (!list.length) return;
    if (collect) collect.push(...list); else this.ev.pegsTurned?.(list, why);
  }
  /** a Wildwood Run level ended because the score target was reached */
  targetMet = false;

  constructor(level: LevelDef, heroId: string, readonly ev: GameEvents, snapshot?: LevelSnapshot, seed?: number, mods?: Partial<Mods>) {
    this.mods = fullMods(mods);
    // Wildwood Run: more pegs, set into the level's free gaps before anything else looks at its pegs
    if (this.mods.morePegs > 0) level = withMorePegs(level, this.mods.morePegs);
    this.level = level;
    this.hero = heroById(heroId);
    this.seed = snapshot?.seed ?? seed ?? Math.floor(Math.random() * 1e9);
    this.rng = mulberry32(this.seed);
    this.ballsLeft = level.balls;
    this.redLeft = level.red ?? 0;

    // Pegs (anything that could ever touch the launcher's swing area is excluded)
    playablePegs(level).forEach((def, id) => {
      const shielded = !!def.shield && def.shape === 'round' && !def.boss;
      const peg: Peg = { id, def, kind: def.boss ? 'boss' : 'blue', body: null, x: def.x, y: def.y, angle: def.angle ?? 0, lit: false, litAt: 0, removed: false, removing: 0, touchCount: 0, shield: shielded ? 1 : 0, shielded };
      this.pegs.push(peg);
      if (def.boss) { const hp = Math.round(def.boss.hp * this.mods.bossHp); this.bosses.push({ peg, def: def.boss, hp, max: hp, phase: 0, flash: -9, rage: 0, turn: 0, abilities: [] }); }
    });
    this.bosses.forEach((B, i) => { B.abilities = bossSkills(this.seed, i); });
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
      // Blossom Seed: orange pegs more with a chance, each rolled from the seed alone (the shuffle's own dice stay as they were)
      // (an entry that is not two numbers, from a foreign or broken source, adds nothing: never fewer orange pegs)
      const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
      const bloom = (Array.isArray(this.mods.orangeChance) ? this.mods.orangeChance : []).reduce((a, r, i) =>
        a + (ok(r?.n) && ok(r?.chance) && r.n > 0 && (r.chance >= 100 || mulberry32((this.seed ^ 0x5bd1e995) + i * 7919)() * 100 < r.chance) ? Math.floor(r.n) : 0), 0);
      const nGreen = 2 + this.mods.extraGreen + (level.green ?? 0), nOrange = Math.min(idx.length - nGreen, level.orangeCount + this.mods.extraOrange + bloom);
      idx.slice(0, nOrange).forEach((i) => (this.pegs[i].kind = 'orange'));
      // the blossomed ones: the last of the orange pegs (as many as the field had room for)
      this.bloomPegs = idx.slice(Math.max(0, nOrange - bloom), nOrange);
      this.bloomed = this.bloomPegs.length;
      this.startTurns = this.bloomPegs.map((i) => ({ peg: this.pegs[i], from: 'blue' as PegKind }));
      idx.slice(nOrange, nOrange + nGreen).forEach((i) => (this.pegs[i].kind = 'green'));
      this.kindWatch('relic', () => this.assignSpecials(), this.startTurns);
      if (CHARGED_POWERS.includes(this.hero.power)) this.powerCharges = this.mods.startCharges;
      this.score = this.mods.startPoints;
    }
    this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
    this.stats.greenTotal = this.pegs.filter((p) => p.kind === 'green').length;

    this.bucketX = this.bucketPrevX = bucketTargetX(this.time * this.mods.bucketSpeed);
    this.updateMovingPegs(0, true);
    const ws = this.buildWorld(this.captureState(), false);
    this.world = ws.world;
    this.bucketBody = ws.bucket;
    this.adoptWorld(ws);
    if (!snapshot) this.kindWatch('relic', () => this.turnPegs(), this.startTurns);
    this.pickPurple();
    this.pickRed();
  }

  shuffle<T>(arr: T[]) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ---------- duel ----------
  /** Two players, each with their own hero, balls, score and charges; `first` shoots first. */
  startDuel(heroIds: [string, string], balls: number | number[], first: number, sideMods?: Partial<Mods>[], curses?: SideCurse[]) {
    if (sideMods) {
      // the field stays as it is for both; everything else is each player's own
      const field = this.mods;
      this.sideMods = sideMods.map((m) => { const o = fullMods(m) as unknown as Record<string, unknown>; for (const k of FIELD_MODS) o[k] = field[k]; return o as unknown as Mods; });
      // a player's curses count on their own turns only: the bucket goes faster (or slower) by their factor, on top of
      // the field's (a slower bucket from the field and a faster one from a curse work against each other)
      const ok = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
      this.sideMods.forEach((m, i) => { const b = curses?.[i]?.bucketSpeed; if (ok(b, 0.1, 10)) m.bucketSpeed *= b as number; });
      // their crystal shields: own pegs for each player (never the same ones), drawn from a dice of their own so the
      // level's other draws stay as they are
      const rnd = mulberry32((this.seed ^ 0x2c1b3c6d) >>> 0), taken = new Set<Peg>();
      this.curseShields = heroIds.map((_, i) => {
        const n = curses?.[i]?.shieldExtra;
        if (!ok(n, 1, 50)) return [];
        const open = this.pegs.filter((p) => p.def.shape === 'round' && !p.def.boss && !p.shielded && !p.lit && !p.removed && p.kind !== 'ice' && !taken.has(p));
        for (let k = open.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [open[k], open[j]] = [open[j], open[k]]; }
        const list = open.slice(0, Math.floor(n as number));
        list.forEach((p) => taken.add(p));
        return list.map((peg) => ({ peg, shield: 1 }));
      });
    }
    this.sideRewards = heroIds.map((_, i) => new LevelRewards(this, i));
    this.duel = {
      sides: heroIds.map((heroId, i) => ({
        heroId, score: this.sideMods ? this.sideMods[i].startPoints : 0, balls: Array.isArray(balls) ? balls[i] : balls, spun: null, lily: false, stats: newStats(),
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
    if (this.spunChain.length) s.chain = this.spunChain.map((c) => ({ ...c })); else delete s.chain;
    if (this.sideMods) s.coins = this.coins;
  }
  loadSide(i: number) {
    const d = this.duel!, s = d.sides[i];
    d.turn = i;
    this.hero = heroById(s.heroId);
    this.score = s.score; this.ballsLeft = s.balls; this.powerCharges = s.charges;
    this.spunPower = s.spun; this.stats = s.stats;
    this.spunChain = s.chain ? s.chain.map((c) => ({ ...c })) : [];
    this.rewards = this.sideRewards[i];
    if (this.sideMods) {
      // the bucket keeps its place when its speed changes with the player
      const was = this.bucketSpeed;
      this.mods = this.sideMods[i]; this.coins = s.coins ?? 0;
      this.bucketOff += this.time * (was - this.bucketSpeed);
      this.curseTurn(i);
    }
    // a lily pad or flippers belong to the player who charged them
    if (this.lilyActive && !s.lily) this.removeLily();
    else if (!this.lilyActive && s.lily) this.spawnLily();
    if (this.flipperBodies.length && !(this.chargePower === 'flippers' && this.powerCharges > 0)) this.removeFlippers();
  }

  /** Co-op: the crystal shields of the player whose turn it is are on, the other player's off (kept as they were). */
  curseTurn(i: number) {
    if (this.curseSide === i || !this.curseShields.length) return;
    for (const e of this.curseShields[this.curseSide] ?? []) { e.shield = e.peg.shield; e.peg.shielded = false; e.peg.shield = 0; }
    for (const e of this.curseShields[i] ?? []) if (!e.peg.lit && !e.peg.removed) { e.peg.shielded = true; e.peg.shield = Math.max(e.peg.shield, e.shield); }
    this.curseSide = i;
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

  /** the level's orange pegs, counted anew once pegs were added, removed or changed kind */
  recountOrange() {
    this.orangeTotal = this.pegs.filter((p) => p.kind === 'orange').length;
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
    const m = multiplierFor(this.multHits, this.multTotal);
    // Multiplier Surge (red wheel) or Rising Sap (a reward for this shot): one step higher
    return this.mod === 'surge' || this.shotSurge ? ({ 1: 2, 2: 3, 3: 5, 5: 10 } as Record<number, number>)[m] ?? m : m;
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
    this.shotSurge = this.shotDouble = false;
    this.rewards.newShot();
    for (const r of this.duel ? this.sideRewards : [this.rewards]) r.noteTurn(this.pegs);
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
    this.rewards.onShot(p.x, p.y, ball);
    this.ev.shoot(p.x, p.y, this.aimAngle);
    return true;
  }

  /** the shot ball's radius: Emberball, Giant Ball or the usual */
  shotRadius(fire: boolean) { return fire ? FIRE_R * this.mods.emberRadius : this.mod === 'giant' ? GIANT_R : BALL_R * this.mods.ballRadius; }

  /** (a ball without a radius of its own, a ball clone too, has the usual size times Puffball's factor) */
  spawnBall(x: number, y: number, vx: number, vy: number, clone = false, fire = false, r = fire ? FIRE_R : BALL_R * this.mods.ballRadius): Ball {
    const ball = { fire, alive: true, slowTime: 0, age: 0, clone, lastHitX: x, lastHitY: y, hasHit: false, prevX: x, prevY: y } as Ball;
    // a ball of another size keeps it (an Emberball made bigger by Wildfire too: it burns as wide as it is)
    if (r !== (fire ? FIRE_R : BALL_R)) ball.r = r;
    ball.body = makeBall(this.world, x, y, vx, vy, { type: 'ball', ball }, r);
    this.balls.push(ball);
    return ball;
  }

  spawnLily() {
    // never during the Grand Finale: the pad would bounce the ball back up and keep it out of the bowls
    if (this.lilyBody || this.finaleActive) return;
    this.lilyBody = addLily(this.world);
    this.lilyActive = true;
    this.lilyLeft = 1 + this.mods.lilyExtra;
  }
  removeLily() {
    if (this.lilyBody) this.toDestroy.push(this.lilyBody);
    this.lilyBody = null;
    this.lilyActive = false;
  }

  removeFlippers() {
    for (const b of this.flipperBodies) this.toDestroy.push(b);
    this.flipperBodies = [];
    this.flippersOn = false;
  }
  /** Flippers are visible while up, and at the cannon when the coming shot has them (never as a mere picture mid-shot). */
  get flippersVisible() {
    return !this.finaleActive && (this.flipperBodies.length > 0 || (this.state === 'aim' && this.chargePower === 'flippers' && this.powerCharges > 0));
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

  onPreSolve(c: Contact) {
    const a = this.tag(c.getFixtureA());
    const b = this.tag(c.getFixtureB());
    const ball = a?.type === 'ball' ? a.ball : b?.type === 'ball' ? b.ball : null;
    const other = a?.type === 'ball' ? b : a;
    if (ball?.fire && other?.type === 'peg') c.setEnabled(false);
  }

  onBeginContact(c: Contact) {
    const a = this.tag(c.getFixtureA());
    const b = this.tag(c.getFixtureB());
    const ball = a?.type === 'ball' ? a.ball : b?.type === 'ball' ? b.ball : null;
    if (!ball || ball.noclip) return;
    const other = a?.type === 'ball' ? b : a;
    if (!other) return;
    const pos = ball.body.getPosition();
    if (other.type === 'peg') {
      // charged Piercing Arrow: goes off at the ball's first peg contact (powers.ts)
      if (ball.arrow) this.fireArrow(ball, pos.x, pos.y, other.peg);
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
        this.rewards.onBucket(pos.x, pos.y);
      }
    } else if (other.type === 'lily') {
      // one bounce per ball contact (a ball touching the pad again right away is the same bounce)
      if (this.time - (ball.lilyAt ?? -9) > 0.25) {
        ball.lilyAt = this.time;
        this.ev.power('lilypad', pos.x, 0.2);
        if (--this.lilyLeft <= 0) this.queueLilyRemoval = true;
      }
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
  postStep: (() => void)[] = [];

  /** No orange peg left but a boss still standing: it sheds three new ones (blue pegs turn orange; with too few
   *  blue pegs left, cleared pegs grow back orange), so a fight never runs out of targets. */

  chainQueue: { peg: Peg; from: { x: number; y: number }; t: number; kind?: LinkKind }[] = [];
  vineLinks: { ax: number; ay: number; bx: number; by: number; t: number; kind?: LinkKind }[] = [];

  setSlowMo(on: boolean, peg?: Peg) {
    if (on === this.slowMoActive) return;
    this.slowMoActive = on;
    this.slowMoTarget = on ? peg ?? null : null;
    this.ev.slowMo(on, peg?.x ?? 0, peg?.y ?? 0);
  }

  private updateMovingPegs(dt: number, snap = false) {
    for (const peg of this.pegs) {
      const m = peg.def.motion;
      if (!m || peg.removed) continue;
      const { x: tx, y: ty, a: ta } = pegPose(peg.def, this.time + dt - (peg.def.boss ? this.bossLag : 0));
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
    this.finaleHold = Math.max(0, this.finaleHold - realDt);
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
    const target = this.spinHold > 0 ? 0.02 : this.slowMoActive ? 0.09 : this.finaleHold > 0 ? 0.22 : 1;
    this.timeScale += (target - this.timeScale) * Math.min(1, realDt * 8);
    if (net && watching) {
      // replay: step to where the shooter was a moment ago (its pace already includes slow motion and the wheel)
      const goal = net.target();
      net.due(this.step);
      for (let n = 0; this.step < Math.floor(goal) && n < 40 && this.net?.watching; n++) {
        this.fixedStep();
        net.due(this.step);
        if (net.hold?.()) break;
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
    this.pilot?.();
    this.time += DT;
    this.bucketPrevX = this.bucketX;
    for (const b of this.balls) { const q = b.body.getPosition(); b.prevX = q.x; b.prevY = q.y; }
    const movers: [PegDef, Body][] = [];
    for (const p of this.pegs) if (p.def.motion && p.body) movers.push([p.def, p.body]);
    this.bossLag = lagStep(this.bossLag, this.mod === 'stun');
    drive(this.time, this.bucketBody, movers, this.finaleActive, this.bucketMin(this.flippersVisible), this.bucketSpeed, this.bossLag, this.bucketOff);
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
      // Magnet Ball (red wheel) pulls with full strength, Lodestone with its share
      const magnet = this.mod === 'magnet' ? 1 : this.mods.magnet;
      if (magnet > 0) pull(ball.body, this.magnetTargets(), magnet);
      if (ball.fire && !ball.noclip) {
        // fire ball keeps momentum and passes through pegs, lighting them by overlap
        for (const p of this.pegs) {
          if (p.removed || p.lit) continue;
          const r = p.def.shape === 'round' ? (p.def.boss ? p.def.boss.r : PEG_R) : (p.def.len ?? 0.8) / 2;
          if (Math.hypot(p.x - pos.x, p.y - pos.y) < r + (ball.r ?? FIRE_R)) this.hitPeg(p, ball);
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
      // charged Shadow Step: a ball falling out drops in again from the top (powers.ts)
      if (this.shadowStep(ball, pos.x)) continue;
      if (pos.y < -1.2) {
        ball.alive = false;
        this.ev.ballOut(pos.x);
        if (this.finaleActive && this.finaleBowlHit < 0 && (!this.duel || this.coop)) {
          const bowl = Math.max(0, Math.min(4, Math.floor((pos.x / FIELD_W) * 5)));
          this.finaleBowlHit = bowl;
          this.score += FINALE_BOWLS[bowl];
          this.stats.bowl = FINALE_BOWLS[bowl];
          this.ev.finaleBowl(FINALE_BOWLS[bowl], bowl);
        }
      }
      // Slow-mo: approaching the final orange peg
      const last = this.finaleActive || !this.settingsSlowMo ? null : this.finisher();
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
    if ((this.state === 'shot' || this.state === 'finale') && this.balls.length === 0 && this.chainQueue.length === 0 && !this.spinPending && !this.redPending) {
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
      else if ((this.state === 'shot' || this.state === 'finale') && this.step % 12 === 0) this.report({ t: 'ck', s: this.step, ...this.checkpoint() });
    }
    else if (this.shotEnded) this.ownEnd = sameKey(this.digest()); // watcher: to compare with the shooter's, which may come later
    this.shotEnded = false;
  }

  /** watcher: this device's own result of the shot just over (null once compared) */
  ownEnd: string | null = null;
  /** the hit pegs are still being removed, or a coin is in the air */
  get clearingBusy() {
    return this.state === 'clearing' && (this.removeQueue.length > 0 || this.removeTimer > -0.25 || this.coinHold > 0);
  }

  /** Only a few hits from the end of the level (more than one step of a shot can bring). */
  get nearlyOver() {
    return this.bosses.length ? this.bosses.reduce((a, b) => a + Math.max(0, b.hp), 0) <= 6 * (1 + this.mods.bossDmg) : this.orangeLeft <= 2;
  }

  /** The peg whose hit would win the level (slow motion as a ball comes close), if there is one. */
  private finisher() {
    if (this.bosses.length) {
      const alive = this.bosses.filter((b) => b.hp > 0);
      return alive.length === 1 && alive[0].hp <= 1 + this.mods.bossDmg ? alive[0].peg : null;
    }
    return this.orangeLeft === 1 ? this.pegs.find((p) => p.kind === 'orange' && !p.lit && !p.removed) ?? null : null;
  }

  removePeg(p: Peg) {
    if (p.removed) return;
    p.removed = true;
    p.removing = 1;
    if (p.body) { this.toDestroy.push(p.body); p.body = null; }
    this.ev.pegRemoved(p);
  }

  endShot() {
    this.setSlowMo(false);
    this.activePowerShot = null;
    this.nextSpun();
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
    const caught = this.pendingFreeBalls.some((f) => !f.reward);
    for (const f of this.pendingFreeBalls) {
      this.ballsLeft++;
      this.stats.freeBalls++;
      this.ev.freeBall(f.reason, f.x, f.y);
    }
    this.pendingFreeBalls.length = 0;
    if (this.finaleActive) {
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

  endTurn() {
    if (this.state !== 'clearing') return;
    // Wildwood Run: the score target reached clears the level (co-op: the team's score)
    if ((!this.duel || this.coop) && this.mods.target > 0 && this.teamScore >= this.mods.target) {
      this.targetMet = true;
      this.ballBonusLeft = 0;
      this.state = 'won';
      this.ev.won();
      return;
    }
    // (pegs a boss turns, shuffles or grows back, and a co-op wave's, change colour before the player's eyes)
    this.kindWatch('boss', () => {
      for (const B of this.bosses) while (B.rage > 0 && B.hp > 0) this.bossRage(B);
      // mastery (and the Wildwood Mastery V, Wrath): every few shots each boss also makes a skill call of its own
      for (const B of this.bosses) {
        const k = B.def.every ?? (this.mods.bossEvery || undefined);
        if (k && B.hp > 0 && this.shotIndex > 0 && this.shotIndex % k === 0) this.bossAct(B, [this.nextSkill(B)], 'The boss strikes');
      }
      this.pegWave();
      this.bossRefill();
    });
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
    this.kindWatch('relic', () => this.turnPegs());
    // (the purple and the red peg wander every turn as they always have: no animation for that)
    this.pickPurple();
    this.pickRed();
    this.kindWatch('wheel', () => this.startMod());
    this.shotSurge = this.shotDouble = false;
    this.state = 'aim';
    this.ev.turnStart();
  }

  // ---------- physics world (shared by the real game and the aim preview) ----------
  // The real world is rebuilt from a KinState snapshot at every shot. The aim
  // preview builds an identical world from the same snapshot and steps it with
  // the same code (drive + world.step), so the predicted path and the real
  // flight are the same, bit for bit.

  /** Sets the velocities of the bucket and moving pegs for the step that ends at game time `time`. */
  /** `bucketMin` > 0 (flippers up): the bucket sweeps on a narrower path, keeping its centre that far from the walls. */

  /** Points where the predicted path touches a peg (Far Sight markers). */
  trajHits: { x: number; y: number }[] = [];
  trajCache: { angle: number; extended: boolean; time: number; key: string; state: KinState; pts: { x: number; y: number }[]; hits: { x: number; y: number }[]; wall: number } | null = null;

  dispose() {
    // planck has no explicit dispose; drop references
    this.balls = [];
  }
}

// ---- the Game's methods kept in files of their own ----
// Each file holds one part of the game (bosses, the red wheel, hero powers, online sync, the physics world and aim
// preview, peg hits and scoring) as an object of methods that work on the Game as `this`. They are put on the
// Game's prototype here, so `game.hitPeg(...)` works as before. Members those files use are not `private`.
type HitMethods = typeof hitMethods;
type WorldMethods = typeof worldMethods;
type NetSyncMethods = typeof netSyncMethods;
type PowerMethods = typeof powerMethods;
type RedWheelMethods = typeof redWheelMethods;
type BossMethods = typeof bossMethods;
export interface Game extends BossMethods, RedWheelMethods, PowerMethods, NetSyncMethods, WorldMethods, HitMethods {}
addMethods(Game, bossMethods);
addMethods(Game, redWheelMethods);
addMethods(Game, powerMethods);
addMethods(Game, netSyncMethods);
addMethods(Game, worldMethods);
addMethods(Game, hitMethods);
