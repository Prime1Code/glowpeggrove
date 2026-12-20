// The physics world: its state at one instant, building it (for the game and for the aim preview), the Magnet
// Ball's pull, and the aim preview's path. Methods of the Game (see the end of Game.ts).

import { World, Vec2, Box, type Body } from 'planck';
import { type PegDef } from '../levels';
import { Peg, Ball, GRAVITY, BUCKET_Y, GUIDE_LEN, DT, BodyState, KinState, BuiltWorld, Tag } from './rules';
import { addBucketFixtures, addWalls, addFlippers, addPegFixtures, addLily, makeBall, pull, lagStep, drive } from './field';
import type { Game } from './Game';

export const worldMethods = {
  captureState(this: Game): KinState {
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
  },

  buildWorld(this: Game, st: KinState, lily: boolean, flippers = false): BuiltWorld {
    const world = new World({ gravity: new Vec2(0, -GRAVITY * this.mods.gravity) });
    addWalls(world);
    const bucket = world.createBody({ type: 'kinematic', position: new Vec2(st.bucket.x, st.bucket.y) });
    bucket.setLinearVelocity(new Vec2(st.bucket.vx, st.bucket.vy));
    addBucketFixtures(bucket, this.bucketHalf);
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
      addPegFixtures(body, peg.def, { restitution: 0.66, friction: 0.08, userData: { type: 'peg', peg } as Tag });
      bodies.set(peg, body);
    }
    return { world, bucket, bodies, movers, lily: lily ? addLily(world) : null, flippers: flippers ? addFlippers(world, this.flip) : [] };
  },

  adoptWorld(this: Game, ws: BuiltWorld) {
    this.toDestroy.length = 0; // bodies of the old world
    for (const p of this.pegs) p.body = ws.bodies.get(p) ?? null;
    this.lilyBody = ws.lily;
    this.lilyActive = !!ws.lily;
    this.lilyLeft = ws.lily ? 1 + this.mods.lilyExtra : 0;
    this.flipperBodies = ws.flippers;
    ws.world.on('begin-contact', (c) => this.onBeginContact(c));
    ws.world.on('pre-solve', (c) => this.onPreSolve(c));
  },

  /** Magnet Ball: where the ball is drawn to (unlit orange pegs, standing bosses) */
  magnetTargets(this: Game, bodies?: Map<Peg, Body>) {
    const out: { x: number; y: number }[] = [];
    for (const p of this.pegs) {
      if (p.removed || p.lit || !(p.kind === 'orange' || (p.kind === 'boss' && this.bosses.some((B) => B.peg === p && B.hp > 0)))) continue;
      const b = bodies?.get(p);
      out.push(b ? b.getPosition() : { x: p.x, y: p.y });
    }
    return out;
  },

  shotFire(this: Game) {
    return this.chargeFire() || (this.mods.emberEvery > 0 && (this.stats.shots + 1) % this.mods.emberEvery === 0);
  },

  chargeFire(this: Game) {
    return this.chargePower === 'emberball' && this.powerCharges > 0;
  },

  shotLily(this: Game) {
    return !this.finaleActive && (this.lilyActive || (this.chargePower === 'lilypad' && this.powerCharges > 0));
  },

  shotFlippers(this: Game) {
    return !this.finaleActive && this.chargePower === 'flippers' && this.powerCharges > 0;
  },

  previewKey(this: Game) {
    return `${this.shotIndex}|${this.pegs.filter((p) => p.removed).length}|${this.lilyActive}|${this.powerCharges}|${this.chargePower}|${this.finaleActive}|${this.mod}|${this.pegs.filter((p) => p.kind === 'orange').length}`;
  },

  /**
   * Predicted path for the aim guide: up to the first peg contact, or with
   * Far Sight up to the third. It is exact: shoot() starts the real flight
   * from the same snapshot and world layout this simulation used.
   */
  trajectory(this: Game, extended: boolean): { x: number; y: number }[] {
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
    // the lily pad sinks after its last bounce (one, more with Lotus Bloom), as in the real flight
    let hits = 0, newHit = false, caught = false, lilyHit = false, lilyLeft = 1 + this.mods.lilyExtra, lilyAt = -99;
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
      else if (o?.type === 'lily' && stepNo - lilyAt > 0.25 / DT) { lilyAt = stepNo; if (--lilyLeft <= 0) lilyHit = true; }
    });
    if (fire) ws.world.on('pre-solve', (ct) => {
      const a = ct.getFixtureA().getUserData() as Tag, b = ct.getFixtureB().getUserData() as Tag;
      if (a?.type === 'peg' || b?.type === 'peg') ct.setEnabled(false);
    });
    const p = this.launchPos(), v = this.launchVelocity();
    const ball = makeBall(ws.world, p.x, p.y, v.x, v.y, { type: 'ball', ball: null as unknown as Ball }, this.shotRadius(fire));
    const pts = [{ x: p.x, y: p.y }];
    const hitPts: { x: number; y: number }[] = [];
    const maxHits = extended ? 3 : 1;
    const steps = Math.round((extended ? 8 : 2) / DT);
    let t = st.time, slow = 0, len = 0, lag = st.lag;
    const stunned = this.mod === 'stun', magnet = this.mod === 'magnet' ? 1 : this.mods.magnet;
    for (let i = 0; i < steps; i++) {
      t += DT;
      stepNo = i;
      lag = lagStep(lag, stunned);
      drive(t, ws.bucket, ws.movers, this.finaleActive, this.bucketMin(ws.flippers.length > 0), this.bucketSpeed, lag, this.bucketOff);
      ws.world.step(DT, 8, 3);
      if (magnet > 0) pull(ball, this.magnetTargets(ws.bodies), magnet);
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
  },
};
