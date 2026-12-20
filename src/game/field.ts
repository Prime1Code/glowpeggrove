// The playing field shared by the game and its aim preview: the extra pegs of a Wildwood level, the pegs that can
// be played, the flippers' size, the bucket's path, moving pegs, and the physics bodies of walls, pegs and balls.

import { World, Vec2, Circle, Box, Edge, Polygon, type Body } from 'planck';
import { FIELD_H, FIELD_W, type LevelDef, type PegDef } from '../levels';
import {
  MAGNET, BALL_R, PEG_R, BRICK_T, CANNON, BUCKET_TOP, BUCKET_HALF, BUCKET_MAX_V, FINALE_BOWLS, FLIPPER, FlipperGeom, DT, Tag,
} from './rules';

const moreMemo = new Map<LevelDef, Map<number, LevelDef>>();

/** The level with `share` of its pegs more: blue round pegs in the widest free gaps, in mirrored pairs (one on
 *  the middle line counts alone), each with room for a ball to pass on every side, clear of moving pegs' whole
 *  path, the cannon, the bucket's lane and the top rail. The same level and share always give the same pegs
 *  (replays and online games agree). */
export function withMorePegs(level: LevelDef, share: number): LevelDef {
  let byShare = moreMemo.get(level);
  if (!byShare) moreMemo.set(level, (byShare = new Map()));
  const hit = byShare.get(share);
  if (hit) return hit;
  // every point a peg of the level ever covers, with its radius
  const pts: number[][] = [];
  for (const def of playablePegs(level)) {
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
      if (Math.hypot(x - CANNON.x, y - CANNON.y) - PEG_R < CANNON_CLEAR + 0.5) continue;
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
const CANNON_CLEAR = 2.3;

/** Level pegs minus those whose (possibly moving) path enters the cannon zone. */
export function playablePegs(level: LevelDef): PegDef[] {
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
      if (Math.hypot(x - CANNON.x, y - CANNON.y) - ext < CANNON_CLEAR) return false;
      if (y + ext > FIELD_H - 0.2) return false; // keep the top rail clear
    }
    return true;
  });
}

/** Flipper height and length for a level: as long and as high as possible in the bottom corners while
 *  staying clear of every peg (moving ones over their whole path) through the full swing. `longer` (Long Oars,
 *  Mods.paddleLength): the paddles may grow up to this much longer than the longest they could be without it, with
 *  the same swing, as far as the pegs leave room; never shorter than without it. */
export function flipperGeom(level: LevelDef, longer = 1): FlipperGeom {
  const memo = flipMemo.get(level)?.get(longer);
  if (memo) return memo;
  const F = FLIPPER, pts: [number, number, number][] = [];
  for (const def of playablePegs(level)) {
    const m = def.motion, n = m ? 64 : 1;
    for (let i = 0; i < n; i++) {
      const t = !m ? 0 : m.type === 'orbit' ? ((i / n) * Math.PI * 2) / Math.max(1e-3, Math.abs(m.speed)) : (i / n) * m.period;
      const q = pegPose(def, t);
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
  // Long Oars: from the longest the relic allows down to just above that length, in steps of 0.1, same swing
  if (longer > 1)
    grow: for (let len = Math.round(LENS[0] * longer * 10) / 10; len > best.len + 1e-6; len = Math.round((len - 0.1) * 10) / 10) {
      if (len > best.len * longer + 1e-6) continue;
      for (let k = 0; k <= 12; k++) {
        const py = lowest(len) + k * 0.05;
        if (clear(len, py, best.up)) { best = { len, py, up: best.up }; break grow; }
      }
    }
  const tipX = F.px + best.len * Math.max(Math.cos(F.rest), Math.cos(F.up)) + F.r1;
  // the bucket sweeps in until its rim is right under the paddle's tip
  const g: FlipperGeom = { ...F, ...best, bucketMin: tipX + BUCKET_HALF + 0.12 };
  if (!flipMemo.has(level)) flipMemo.set(level, new Map());
  flipMemo.get(level)!.set(longer, g);
  return g;
}

const flipMemo = new WeakMap<LevelDef, Map<number, FlipperGeom>>();

/** Bucket x position at game time t (it sweeps side to side). */
export function bucketTargetX(t: number, min = BUCKET_HALF + 0.15) {
  // it swings right up to the walls: the gap left there (0.15 minus the rim) is far too narrow
  // for the ball to drop through. With flippers up it swings the same way, only between their tips.
  return FIELD_W / 2 + Math.sin(t * 0.55) * (FIELD_W / 2 - min);
}

/** Bucket walls (shared by the real world and the aim-preview world). */
export function addBucketFixtures(body: Body, half = BUCKET_HALF) {
  const rim = { restitution: 0.5, friction: 0.1, userData: { type: 'bucket' } as Tag };
  body.createFixture(new Box(0.12, 0.5, new Vec2(-half, 0.05), 0), rim);
  body.createFixture(new Box(0.12, 0.5, new Vec2(half, 0.05), 0), rim);
}

/** Position and angle of a (possibly moving) peg at game time t. */
export function pegPose(def: PegDef, t: number) {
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
export function addWalls(world: World) {
  const walls = world.createBody();
  const wf = { restitution: 0.85, friction: 0.02, userData: { type: 'wall' } as Tag };
  walls.createFixture(new Edge(new Vec2(0, -3), new Vec2(0, FIELD_H + 2)), wf);
  walls.createFixture(new Edge(new Vec2(FIELD_W, -3), new Vec2(FIELD_W, FIELD_H + 2)), wf);
  walls.createFixture(new Edge(new Vec2(0, FIELD_H + 0.6), new Vec2(FIELD_W, FIELD_H + 0.6)), wf);
}

/** Solid pillars between the five Grand Finale bowls (matching the drawn gold pillars), so a ball
 *  that drops into a bowl stays in it and the bowl it falls through is the one that scores. */
export function addFinalePillars(world: World) {
  const body = world.createBody();
  const fd = { restitution: 0.5, friction: 0.05, userData: { type: 'wall' } as Tag };
  for (let k = 1; k < FINALE_BOWLS.length; k++) {
    const x = k * (FIELD_W / FINALE_BOWLS.length), top = 1.85, bottom = -3;
    body.createFixture(new Box(0.15, (top - bottom) / 2, new Vec2(x, (top + bottom) / 2), 0), fd);
    body.createFixture(new Circle(new Vec2(x, top), 0.18), fd);
  }
}

/** Captain Brine's two flippers (kinematic, so the player can swing them); index 0 = left. */
export function addFlippers(world: World, F: FlipperGeom, angleL = F.rest) {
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
export function addPegFixtures(body: Body, def: PegDef, fd: { restitution: number; friction: number; userData: Tag }) {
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

/** The multiplier for `hits` of `total` orange pegs (Duel: one player's own hits). */
export function multiplierFor(hits: number, total: number) {
  const f = hits / total;
  if (f >= 0.88) return 10;
  if (f >= 0.75) return 5;
  if (f >= 0.6) return 3;
  if (f >= 0.4) return 2;
  return 1;
}

export function multiplierSteps(total: number) {
  return [0.4, 0.6, 0.75, 0.88].map((f) => Math.ceil(f * total));
}

export function addLily(world: World) {
  const body = world.createBody({ type: 'static', position: new Vec2(FIELD_W / 2, -0.05) });
  body.createFixture(new Box(FIELD_W / 2, 0.12), { restitution: 1.15, userData: { type: 'lily' } as Tag });
  return body;
}

export function makeBall(world: World, x: number, y: number, vx: number, vy: number, tag: Tag, r = BALL_R) {
  const body = world.createBody({ type: 'dynamic', position: new Vec2(x, y), bullet: true, linearDamping: 0.02 });
  // a bigger ball keeps the same mass, so it bounces off the bucket and flippers the same way
  body.createFixture(new Circle(r), { density: (BALL_R / r) ** 2, restitution: 0.72, friction: 0.05, filterGroupIndex: -1, userData: tag });
  body.setLinearVelocity(new Vec2(vx, vy));
  return body;
}

/** Magnet Ball: a pull towards the nearest target, stronger close by */
/** Magnet Ball: the ball is drawn to the nearest target (`strength`: a share of the full pull, Lodestone's). */
export function pull(body: Body, targets: { x: number; y: number }[], strength = 1) {
  const q = body.getPosition();
  let best = null as { x: number; y: number } | null, d = Infinity;
  for (const t of targets) { const e = Math.hypot(t.x - q.x, t.y - q.y); if (e < d) { d = e; best = t; } }
  if (!best || d < 0.05) return;
  const a = MAGNET * strength * Math.min(1, 4 / d) * body.getMass();
  body.applyForceToCenter(new Vec2(((best.x - q.x) / d) * a, ((best.y - q.y) / d) * a), true);
}

/** Boss Stun: the bosses' lag grows while they are stunned and shrinks afterwards (they catch up at triple speed). */
export function lagStep(lag: number, stunned: boolean) {
  return stunned ? lag + DT : lag > 0 ? Math.max(0, lag - 2 * DT) : 0;
}

export function drive(time: number, bucket: Body, movers: [PegDef, Body][], finale: boolean, bucketMin = 0, speed = 1, lag = 0, off = 0) {
  const bt = time * speed + off;
  const bx = bucketMin > 0 ? bucketTargetX(bt, bucketMin) : bucketTargetX(bt);
  const bp = bucket.getPosition();
  if (finale) {
    if (bp.y > -5) bucket.setTransform(new Vec2(bx, -10), 0);
    bucket.setLinearVelocity(new Vec2(0, 0));
  } else bucket.setLinearVelocity(new Vec2(Math.max(-BUCKET_MAX_V, Math.min(BUCKET_MAX_V, (bx - bp.x) / DT)), 0));
  for (const [def, body] of movers) {
    const q = pegPose(def, time + DT - (def.boss ? lag : 0)), b = body.getPosition();
    body.setLinearVelocity(new Vec2((q.x - b.x) / DT, (q.y - b.y) / DT));
    let da = q.a - body.getAngle();
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    body.setAngularVelocity(da / DT);
  }
}
