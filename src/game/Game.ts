import { World, Vec2, Circle, Box, Edge, type Body, type Fixture, type Contact } from 'planck';
import { FIELD_H, FIELD_W, type LevelDef, type PegDef } from '../levels';
import { heroById, type Hero, type PowerId } from '../heroes';
import type { LevelSnapshot } from '../storage';

export type PegKind = 'blue' | 'orange' | 'green' | 'purple';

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
}

export interface Ball {
  body: Body;
  fire: boolean;
  alive: boolean;
  slowTime: number;
  age: number;
  wisp: boolean;
  lastHitX: number;
  lastHitY: number;
  hasHit: boolean;
}

export type GameState = 'aim' | 'shot' | 'clearing' | 'fever' | 'won' | 'lost';

export interface GameEvents {
  pegHit(peg: Peg, points: number, hitIndex: number): void;
  pegRemoved(peg: Peg): void;
  shoot(x: number, y: number, angle: number): void;
  freeBall(reason: string, x: number, y: number): void;
  power(id: PowerId, x: number, y: number): void;
  popup(text: string, x: number, y: number, color: string, big?: boolean): void;
  extremeFever(peg: Peg): void;
  feverBin(points: number, binIndex: number): void;
  slowMo(on: boolean, x: number, y: number): void;
  turnStart(): void;
  won(): void;
  lost(): void;
  bucketCatch(x: number, y: number): void;
  ballOut(x: number): void;
  wallBounce(x: number, y: number, speed: number): void;
}

export const BALL_R = 0.19;
export const PEG_R = 0.24;
export const BRICK_T = 0.3;
export const CANNON = { x: FIELD_W / 2, y: FIELD_H - 0.55 };
export const LAUNCH_SPEED = 15.5;
export const GRAVITY = 12.5;
export const BUCKET_Y = 0.42;
export const BUCKET_HALF = 1.75;
export const FEVER_BINS = [10000, 25000, 100000, 25000, 10000];
const DT = 1 / 120;

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Tag = { type: 'peg'; peg: Peg } | { type: 'ball'; ball: Ball } | { type: 'wall' } | { type: 'bucket' } | { type: 'bucketSensor' } | { type: 'lily' };

export class Game {
  world: World;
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
  shotIndex = 0;
  time = 0;
  timeScale = 1;
  orangeTotal: number;
  bucketX = FIELD_W / 2;
  bucketBody: Body;
  lilyBody: Body | null = null;
  lilyActive = false;
  powerCharges = 0; // generic charge counter per hero
  activePowerShot: PowerId | null = null;
  slowMoActive = false;
  slowMoTarget: Peg | null = null;
  freeBallThresholdsHit = 0;
  feverActive = false;
  feverBinHit = -1;
  stats = { pegsHit: 0, longShots: 0, freeBalls: 0, biggestShot: 0, powers: 0 };
  private rng: () => number;
  private seed: number;
  private acc = 0;
  private toDestroy: Body[] = [];
  private removeQueue: Peg[] = [];
  private removeTimer = 0;
  private pendingFreeBalls: { reason: string; x: number; y: number }[] = [];
  private shotEndTimer = 0;
  settingsSlowMo = true;

  constructor(level: LevelDef, heroId: string, private ev: GameEvents, snapshot?: LevelSnapshot) {
    this.level = level;
    this.hero = heroById(heroId);
    this.seed = snapshot?.seed ?? Math.floor(Math.random() * 1e9);
    this.rng = mulberry32(this.seed);
    this.ballsLeft = level.balls;
    this.world = new World({ gravity: new Vec2(0, -GRAVITY) });

    Game.addWalls(this.world);

    // Bucket
    this.bucketBody = this.world.createBody({ type: 'kinematic', position: new Vec2(this.bucketX, BUCKET_Y) });
    Game.addBucketFixtures(this.bucketBody);
    this.bucketBody.createFixture(new Box(BUCKET_HALF - 0.14, 0.22, new Vec2(0, -0.05), 0), { isSensor: true, userData: { type: 'bucketSensor' } as Tag });

    // Pegs (anything that could ever touch the launcher's swing area is excluded)
    Game.playablePegs(level).forEach((def, id) => {
      const peg: Peg = { id, def, kind: 'blue', body: null, x: def.x, y: def.y, angle: def.angle ?? 0, lit: false, litAt: 0, removed: false, removing: 0, touchCount: 0 };
      this.pegs.push(peg);
    });

    // Assign colours (or restore them from a snapshot)
    if (snapshot) {
      snapshot.orangeIds.forEach((i) => this.pegs[i] && (this.pegs[i].kind = 'orange'));
      snapshot.greenIds.forEach((i) => this.pegs[i] && (this.pegs[i].kind = 'green'));
      snapshot.removedPegs.forEach((i) => this.pegs[i] && (this.pegs[i].removed = true));
      this.score = snapshot.score;
      this.ballsLeft = snapshot.balls;
      this.powerCharges = snapshot.powerCharges;
      this.shotIndex = snapshot.shotIndex;
      this.time = snapshot.time;
      this.rng = mulberry32(this.seed + this.shotIndex * 7919);
    } else {
      const idx = this.shuffle(this.pegs.map((p) => p.id));
      idx.slice(0, level.orangeCount).forEach((i) => (this.pegs[i].kind = 'orange'));
      idx.slice(level.orangeCount, level.orangeCount + 2).forEach((i) => (this.pegs[i].kind = 'green'));
    }
    this.orangeTotal = level.orangeCount;

    for (const peg of this.pegs) if (!peg.removed) this.createPegBody(peg);
    this.updateMovingPegs(0, true);
    this.pickPurple();

    this.world.on('begin-contact', (c) => this.onBeginContact(c));
    this.world.on('pre-solve', (c) => this.onPreSolve(c));
  }

  /** Radius around the cannon pivot that no peg may ever enter (barrel + ball + margin). */
  static readonly CANNON_CLEAR = 2.1;

  /** Level pegs minus those whose (possibly moving) path enters the cannon zone. */
  static playablePegs(level: LevelDef): PegDef[] {
    return level.pegs.filter((def) => {
      const ext = def.shape === 'brick' ? (def.len ?? 0.8) / 2 + BRICK_T / 2 : PEG_R;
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

  /** Bucket x position at game time t (it sweeps side to side). */
  static bucketTargetX(t: number) {
    return FIELD_W / 2 + Math.sin(t * 0.55) * (FIELD_W / 2 - BUCKET_HALF - 0.9);
  }

  /** Bucket walls (shared by the real world and the aim-preview world). */
  private static addBucketFixtures(body: Body) {
    const rim = { restitution: 0.5, friction: 0.1, userData: { type: 'bucket' } as Tag };
    body.createFixture(new Box(0.12, 0.5, new Vec2(-BUCKET_HALF, 0.05), 0), rim);
    body.createFixture(new Box(0.12, 0.5, new Vec2(BUCKET_HALF, 0.05), 0), rim);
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

  /** Collision shape of a peg. Curved bricks are built from short boxes that follow the arc. */
  private static addPegFixtures(body: Body, def: PegDef, fd: { restitution: number; friction: number; userData: Tag }) {
    if (def.shape === 'round') { body.createFixture(new Circle(PEG_R), fd); return; }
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

  private createPegBody(peg: Peg) {
    const moving = !!peg.def.motion;
    const body = this.world.createBody({ type: moving ? 'kinematic' : 'static', position: new Vec2(peg.x, peg.y), angle: peg.angle });
    Game.addPegFixtures(body, peg.def, { restitution: 0.66, friction: 0.08, userData: { type: 'peg', peg } as Tag });
    peg.body = body;
  }

  snapshot(): LevelSnapshot {
    return {
      levelId: this.level.id,
      heroId: this.hero.id,
      seed: this.seed,
      score: this.score,
      balls: this.ballsLeft,
      removedPegs: this.pegs.filter((p) => p.removed).map((p) => p.id),
      orangeIds: this.pegs.filter((p) => p.kind === 'orange').map((p) => p.id),
      greenIds: this.pegs.filter((p) => p.kind === 'green').map((p) => p.id),
      powerCharges: this.powerCharges,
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
  get multiplier() {
    const f = this.orangeHit / this.orangeTotal;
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
    let a = Math.atan2(dx, Math.max(dy, -3));
    a = Math.max(-1.45, Math.min(1.45, a));
    this.aimAngle = a;
  }
  nudgeAim(d: number) {
    this.aimAngle = Math.max(-1.45, Math.min(1.45, this.aimAngle + d));
  }

  launchVelocity() {
    return { x: Math.sin(this.aimAngle) * LAUNCH_SPEED, y: -Math.cos(this.aimAngle) * LAUNCH_SPEED };
  }
  launchPos() {
    return { x: CANNON.x + Math.sin(this.aimAngle) * 1.5, y: CANNON.y - Math.cos(this.aimAngle) * 1.5 };
  }

  shoot() {
    if (this.state !== 'aim' || this.ballsLeft <= 0) return false;
    this.ballsLeft--;
    this.shotIndex++;
    this.shotScore = 0;
    this.shotHits = 0;
    this.freeBallThresholdsHit = 0;
    this.state = 'shot';
    const p = this.launchPos();
    const v = this.launchVelocity();
    const ball = this.spawnBall(p.x, p.y, v.x, v.y);
    // carry-over powers for this shot
    if (this.hero.power === 'farsight' && this.powerCharges > 0) this.powerCharges--;
    if (this.hero.power === 'vinechain' && this.powerCharges > 0) {
      this.powerCharges--;
      this.activePowerShot = 'vinechain';
    }
    if (this.hero.power === 'emberball' && this.powerCharges > 0) {
      this.powerCharges--;
      ball.fire = true;
      this.activePowerShot = 'emberball';
    }
    if (this.hero.power === 'lilypad' && this.powerCharges > 0) {
      this.powerCharges--;
      this.spawnLily();
    }
    this.ev.shoot(p.x, p.y, this.aimAngle);
    return true;
  }

  private spawnBall(x: number, y: number, vx: number, vy: number, wisp = false): Ball {
    const body = this.world.createBody({ type: 'dynamic', position: new Vec2(x, y), bullet: true, linearDamping: 0.02 });
    const ball: Ball = { body, fire: false, alive: true, slowTime: 0, age: 0, wisp, lastHitX: x, lastHitY: y, hasHit: false };
    body.createFixture(new Circle(BALL_R), { density: 1, restitution: 0.72, friction: 0.05, filterGroupIndex: -1, userData: { type: 'ball', ball } as Tag });
    body.setLinearVelocity(new Vec2(vx, vy));
    this.balls.push(ball);
    return ball;
  }

  private spawnLily() {
    if (this.lilyBody) return;
    this.lilyBody = this.world.createBody({ type: 'static', position: new Vec2(FIELD_W / 2, -0.05) });
    this.lilyBody.createFixture(new Box(FIELD_W / 2, 0.12), { restitution: 1.15, userData: { type: 'lily' } as Tag });
    this.lilyActive = true;
  }
  private removeLily() {
    if (this.lilyBody) this.toDestroy.push(this.lilyBody);
    this.lilyBody = null;
    this.lilyActive = false;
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
    if (!ball) return;
    const other = a?.type === 'ball' ? b : a;
    if (!other) return;
    const pos = ball.body.getPosition();
    if (other.type === 'peg') {
      other.peg.touchCount++;
      this.hitPeg(other.peg, ball);
    } else if (other.type === 'bucketSensor') {
      if (ball.alive) {
        ball.alive = false;
        this.pendingFreeBalls.push({ reason: 'Free Ball!', x: pos.x, y: pos.y });
        this.ev.bucketCatch(pos.x, pos.y);
      }
    } else if (other.type === 'lily') {
      this.ev.power('lilypad', pos.x, 0.2);
      this.queueLilyRemoval = true;
    } else if (other.type === 'wall') {
      this.ev.wallBounce(pos.x, pos.y, ball.body.getLinearVelocity().length());
    }
  }
  private queueLilyRemoval = false;
  /** Actions that create/destroy bodies must wait until the world is unlocked. */
  private postStep: (() => void)[] = [];

  private hitPeg(peg: Peg, ball: Ball | null, chained = false) {
    if (peg.removed || peg.removing > 0) return;
    if (peg.lit) return;
    peg.lit = true;
    peg.litAt = this.time;
    this.shotHits++;
    this.stats.pegsHit++;
    const base = peg.kind === 'orange' ? 100 : peg.kind === 'purple' ? 500 : 10;
    const mult = this.multiplier; // multiplier before this hit counts
    const pts = base * mult;
    this.addScore(pts);
    this.ev.pegHit(peg, pts, this.shotHits);

    // Long shot: big distance between consecutive hits with a lit orange.
    if (ball && !chained) {
      const d = Math.hypot(peg.x - ball.lastHitX, peg.y - ball.lastHitY);
      if (ball.hasHit && d > 8.5 && peg.kind === 'orange') {
        this.stats.longShots++;
        this.addScore(25000);
        this.ev.popup('Long Shot! +25,000', peg.x, peg.y + 0.8, '#ffe066', true);
      }
      ball.lastHitX = peg.x;
      ball.lastHitY = peg.y;
      ball.hasHit = true;
    }

    if (peg.kind === 'purple') {
      this.ev.popup(`+${pts}`, peg.x, peg.y + 0.5, '#e7a6ff', true);
    }
    if (peg.kind === 'green') this.triggerPower(peg, ball);
    if (this.activePowerShot === 'vinechain') this.vineFrom(peg);

    // Last orange lit → Extreme Fever finale
    if (peg.kind === 'orange' && this.orangeLeft === 0 && !this.feverActive) {
      this.feverActive = true;
      this.state = 'fever';
      this.setSlowMo(false);
      this.ev.extremeFever(peg);
    }
  }

  private vineFrom(peg: Peg) {
    // light up to two closest unlit pegs within reach
    const cands = this.pegs
      .filter((p) => !p.removed && !p.lit && p !== peg)
      .map((p) => ({ p, d: Math.hypot(p.x - peg.x, p.y - peg.y) }))
      .filter((o) => o.d < 2.4)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    cands.forEach((o, i) => {
      this.chainQueue.push({ peg: o.p, from: peg, t: this.time + 0.12 * (i + 1) });
    });
  }
  chainQueue: { peg: Peg; from: Peg; t: number }[] = [];
  vineLinks: { ax: number; ay: number; bx: number; by: number; t: number }[] = [];

  private triggerPower(peg: Peg, ball: Ball | null) {
    this.stats.powers++;
    const p = this.hero.power;
    this.ev.power(p, peg.x, peg.y);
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
        if (ball) ball.fire = true;
        this.powerCharges += 1;
        this.ev.popup('Emberball!', peg.x, peg.y + 0.7, '#ff9a4a', true);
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
        this.activePowerShot = 'vinechain';
        this.powerCharges += 1;
        this.vineFrom(peg);
        this.ev.popup('Vine Chain!', peg.x, peg.y + 0.7, '#b6ff8a', true);
        break;
    }
  }

  private addScore(pts: number) {
    this.score += pts;
    this.shotScore += pts;
    const th = [25000, 75000, 125000];
    while (this.freeBallThresholdsHit < th.length && this.shotScore >= th[this.freeBallThresholdsHit]) {
      this.freeBallThresholdsHit++;
      this.pendingFreeBalls.push({ reason: 'Free Ball!', x: CANNON.x, y: CANNON.y - 2 });
    }
  }

  private pickPurple() {
    for (const p of this.pegs) if (p.kind === 'purple' && !p.lit) p.kind = 'blue';
    const blues = this.pegs.filter((p) => p.kind === 'blue' && !p.removed && !p.lit);
    if (blues.length) blues[Math.floor(this.rng() * blues.length)].kind = 'purple';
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
      const { x: tx, y: ty, a: ta } = Game.pegPose(peg.def, this.time + dt);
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
    const target = this.slowMoActive ? 0.22 : 1;
    this.timeScale += (target - this.timeScale) * Math.min(1, realDt * 8);
    const dt = Math.min(realDt, 0.05) * this.timeScale;
    this.acc += dt;
    // bucket motion (real game time, independent of shots)
    while (this.acc >= DT) {
      this.acc -= DT;
      this.fixedStep();
    }
    // removal sequence
    if (this.state === 'clearing') {
      this.removeTimer -= realDt;
      while (this.removeTimer <= 0 && this.removeQueue.length) {
        const p = this.removeQueue.shift()!;
        this.removePeg(p);
        this.removeTimer += Math.max(0.025, 0.09 - this.removeQueue.length * 0.004);
      }
      if (!this.removeQueue.length && this.removeTimer <= -0.25) this.endTurn();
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
    // bucket
    const bx = Game.bucketTargetX(this.time);
    const bp = this.bucketBody.getPosition();
    if (this.feverActive) {
      if (bp.y > -5) this.bucketBody.setTransform(new Vec2(bx, -10), 0);
      this.bucketBody.setLinearVelocity(new Vec2(0, 0));
    } else this.bucketBody.setLinearVelocity(new Vec2((bx - bp.x) / DT, 0));
    this.updateMovingPegs(DT);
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
        this.vineLinks.push({ ax: c.from.x, ay: c.from.y, bx: c.peg.x, by: c.peg.y, t: this.time });
        this.hitPeg(c.peg, null, true);
      }
    }

    // balls
    for (const ball of this.balls) {
      if (!ball.alive) continue;
      ball.age += DT;
      const pos = ball.body.getPosition();
      const vel = ball.body.getLinearVelocity();
      if (ball.fire) {
        // fire ball keeps momentum and passes through pegs, lighting them by overlap
        for (const p of this.pegs) {
          if (p.removed || p.lit) continue;
          const r = p.def.shape === 'round' ? PEG_R : (p.def.len ?? 0.8) / 2;
          if (Math.hypot(p.x - pos.x, p.y - pos.y) < r + BALL_R) this.hitPeg(p, ball);
        }
      }
      // stuck detection
      if (vel.length() < 1.2) ball.slowTime += DT; else ball.slowTime = Math.max(0, ball.slowTime - DT * 2);
      if (ball.slowTime > 1.6 || ball.age > 30) {
        ball.slowTime = 0;
        const near = this.pegs.filter((p) => p.lit && !p.removed && Math.hypot(p.x - pos.x, p.y - pos.y) < 1.2);
        if (near.length) near.forEach((p) => this.removePeg(p));
        else ball.body.setLinearVelocity(new Vec2((this.rng() - 0.5) * 4, 2));
        if (ball.age > 30) { ball.alive = false; }
      }
      if (pos.y < -1.2) {
        ball.alive = false;
        this.ev.ballOut(pos.x);
        if (this.feverActive && this.feverBinHit < 0) {
          const bin = Math.max(0, Math.min(4, Math.floor((pos.x / FIELD_W) * 5)));
          this.feverBinHit = bin;
          this.score += FEVER_BINS[bin];
          this.ev.feverBin(FEVER_BINS[bin], bin);
        }
      }
      // Slow-mo: approaching the final orange peg
      if (this.settingsSlowMo && !this.feverActive && this.orangeLeft === 1) {
        const last = this.pegs.find((p) => p.kind === 'orange' && !p.lit && !p.removed)!;
        const dx = last.x - pos.x, dy = last.y - pos.y;
        const d = Math.hypot(dx, dy);
        const approaching = (dx * vel.x + dy * vel.y) > 0;
        if (d < 2.2 && approaching) this.setSlowMo(true, last);
        else if (this.slowMoActive && (d > 3 || !approaching)) this.setSlowMo(false);
      }
    }
    for (const b of this.balls) if (!b.alive && b.body) { this.world.destroyBody(b.body); }
    this.balls = this.balls.filter((b) => b.alive);

    if ((this.state === 'shot' || this.state === 'fever') && this.balls.length === 0) {
      this.shotEndTimer += DT;
      if (this.shotEndTimer > 0.15) {
        this.shotEndTimer = 0;
        this.endShot();
      }
    }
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
    if (this.shotScore > this.stats.biggestShot) this.stats.biggestShot = this.shotScore;
    for (const f of this.pendingFreeBalls) {
      this.ballsLeft++;
      this.stats.freeBalls++;
      this.ev.freeBall(f.reason, f.x, f.y);
    }
    this.pendingFreeBalls.length = 0;
    if (this.feverActive) {
      // Everything left lights up in celebration, then win.
      for (const p of this.pegs) if (!p.removed) p.lit = true;
      const bonus = this.ballsLeft * 10000;
      if (bonus) { this.score += bonus; this.ev.popup(`Ball Bonus +${bonus.toLocaleString()}`, FIELD_W / 2, FIELD_H / 2 - 1, '#ffffff', true); }
      if (this.pegsLeftTotal === this.pegs.filter((p) => p.lit && !p.removed).length) {
        /* all remaining are lit already */
      }
      this.state = 'won';
      this.ev.won();
      return;
    }
    this.removeQueue = this.pegs.filter((p) => p.lit && !p.removed).sort((a, b) => a.litAt - b.litAt);
    this.removeTimer = 0.2;
    this.state = 'clearing';
  }

  private endTurn() {
    if (this.state !== 'clearing') return;
    if (this.ballsLeft <= 0) {
      this.state = 'lost';
      this.ev.lost();
      return;
    }
    this.rng = mulberry32(this.seed + this.shotIndex * 7919);
    this.pickPurple();
    this.state = 'aim';
    this.ev.turnStart();
  }

  // Aim preview: a second planck world holding copies of the walls and the
  // remaining pegs. The preview ball is stepped with exactly the same shapes,
  // materials and time step as the real ball, so the guide matches the shot.
  private preview: { world: World; pegs: [Peg, Body][]; bucket: Body; key: string; hits: number } | null = null;

  private previewWorld() {
    const key = `${this.shotIndex}|${this.pegs.filter((p) => p.removed).length}`;
    if (this.preview && this.preview.key === key) return this.preview;
    const world = new World({ gravity: new Vec2(0, -GRAVITY) });
    Game.addWalls(world);
    const bucket = world.createBody({ type: 'kinematic', position: new Vec2(this.bucketX, BUCKET_Y) });
    Game.addBucketFixtures(bucket);
    const pv = { world, pegs: [] as [Peg, Body][], bucket, key, hits: 0 };
    for (const peg of this.pegs) {
      if (peg.removed) continue;
      const body = world.createBody({ type: peg.def.motion ? 'kinematic' : 'static', position: new Vec2(peg.x, peg.y), angle: peg.angle });
      Game.addPegFixtures(body, peg.def, { restitution: 0.66, friction: 0.08, userData: { type: 'peg', peg } as Tag });
      if (peg.def.motion) pv.pegs.push([peg, body]);
    }
    world.on('begin-contact', (c) => {
      const a = c.getFixtureA().getUserData() as Tag, b = c.getFixtureB().getUserData() as Tag;
      if (a?.type === 'peg' || b?.type === 'peg') pv.hits++;
    });
    this.preview = pv;
    return pv;
  }

  /** Predicted trajectory for the aim guide. Follows bounces only with Far Sight. */
  private trajCache: { angle: number; extended: boolean; time: number; key: string; pts: { x: number; y: number }[] } | null = null;

  trajectory(extended: boolean): { x: number; y: number }[] {
    const pv = this.previewWorld();
    // Re-simulate only when something changed: the aim, or (on levels with
    // moving pegs) every ~60 ms of game time. The long Far Sight preview is
    // also throttled while the aim is being dragged.
    const c = this.trajCache;
    if (c && c.extended === extended && c.key === pv.key) {
      const age = this.time - c.time;
      const moving = pv.pegs.length > 0;
      if (c.angle === this.aimAngle && (!moving || age < 0.06)) return c.pts;
      if (extended && age < 0.05 && age >= 0) return c.pts;
    }
    pv.bucket.setTransform(new Vec2(this.feverActive ? -50 : this.bucketX, BUCKET_Y), 0);
    for (const [peg, body] of pv.pegs) {
      const q = Game.pegPose(peg.def, this.time + DT);
      body.setTransform(new Vec2(q.x, q.y), q.a);
    }
    const p = this.launchPos(), v = this.launchVelocity();
    const ball = pv.world.createBody({ type: 'dynamic', position: new Vec2(p.x, p.y), bullet: true, linearDamping: 0.02 });
    ball.createFixture(new Circle(BALL_R), { density: 1, restitution: 0.72, friction: 0.05, userData: { type: 'wall' } as Tag });
    ball.setLinearVelocity(new Vec2(v.x, v.y));
    pv.hits = 0;
    const pts: { x: number; y: number }[] = [{ x: p.x, y: p.y }];
    const maxHits = extended ? 6 : 1;
    const steps = Math.round((extended ? 5 : 1.6) / DT);
    for (let i = 0; i < steps; i++) {
      if (this.feverActive) pv.bucket.setLinearVelocity(new Vec2(0, 0));
      else pv.bucket.setLinearVelocity(new Vec2((Game.bucketTargetX(this.time + (i + 1) * DT) - pv.bucket.getPosition().x) / DT, 0));
      // moving pegs follow the same kinematic schedule as in the real world
      for (const [peg, body] of pv.pegs) {
        const q = Game.pegPose(peg.def, this.time + (i + 2) * DT), b = body.getPosition();
        body.setLinearVelocity(new Vec2((q.x - b.x) / DT, (q.y - b.y) / DT));
        let da = q.a - body.getAngle();
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        body.setAngularVelocity(da / DT);
      }
      pv.world.step(DT, 8, 3);
      const q = ball.getPosition();
      if (i % 2 === 1 || pv.hits > 0) pts.push({ x: q.x, y: q.y });
      if (pv.hits >= maxHits || q.y < 0) break;
    }
    pv.world.destroyBody(ball);
    this.trajCache = { angle: this.aimAngle, extended, time: this.time, key: pv.key, pts };
    return pts;
  }

  dispose() {
    // planck has no explicit dispose; drop references
    this.balls = [];
  }
}
