// Hero powers and the links they draw between pegs: vines, buddies, starfall, arrows. Everything a power does lives
// here, also the parts that go off later than the green peg: the charged Piercing Arrow (at the ball's first peg
// contact), the charged Shadow Step (when a ball falls out) and Twin Spark's relic balls (on every lit peg of a kind).
// Methods of the Game (see the end of Game.ts).

import { Vec2 } from 'planck';
import { FIELD_H, FIELD_W } from '../levels';
import type { PowerId } from '../heroes';
import { CHARGED_POWERS, Peg, Ball, ARROW_SPEED, LUCKY_WHEEL, VINE_PER_HIT, RUMBLE_RADIUS } from './rules';
import type { Game } from './Game';

export const powerMethods = {
  vineFrom(this: Game, peg: Peg) {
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
  },

  buddyFrom(this: Game, peg: Peg) {
    const queued = new Set(this.chainQueue.map((c) => c.peg));
    const cands = this.pegs.filter((p) => p.kind === 'orange' && !p.removed && !p.lit && p !== peg && !queued.has(p));
    if (!cands.length) return;
    const buddy = cands[Math.floor(this.rng() * cands.length)];
    this.chainQueue.push({ peg: buddy, from: peg, t: this.time + 0.15, kind: 'buddy' });
    this.ev.popup('Buddy!', buddy.x, buddy.y + 0.8, '#ffb070', true);
  },

  /** Starfall: shooting stars strike a handful of unlit pegs, at least two orange ones if any are left. */
  starfall(this: Game, peg: Peg) {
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
  },

  /** Piercing Arrow: an arrow flies from (x, y) along (dx, dy) and lights every peg on its line. */
  arrowFrom(this: Game, x: number, y: number, dx: number, dy: number, skip: Peg) {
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
  },

  /** Piercing Arrow (charged): flies on along the ball's heading from its first peg contact; a relic adds more
   *  arrows, evenly round the circle (3 more: all four ways, `Mods.arrowDirs`). */
  fireArrow(this: Game, ball: Ball, x: number, y: number, peg: Peg) {
    ball.arrow = false;
    const v = ball.body.getLinearVelocity(), l = v.length();
    this.ev.power('arrow', x, y);
    const dx = l > 0.5 ? v.x / l : 0, dy = l > 0.5 ? v.y / l : -1;
    this.arrowFrom(x, y, dx, dy, peg);
    const k = this.mods.arrowDirs;
    for (let i = 1; i <= k; i++) {
      const a = (i * Math.PI * 2) / (k + 1), c = Math.cos(a), sn = Math.sin(a);
      this.arrowFrom(x, y, dx * c - dy * sn, dx * sn + dy * c, peg);
    }
    this.ev.popup('Piercing Arrow!', x, y + 0.7, '#c8ff9a', true);
  },

  /** Shadow Step (charged): a ball falling out slips through the shadows and drops in again from the top; a relic
   *  makes one charge do it more than once in the same shot (`Mods.shadowRepeat`). True when it did. */
  shadowStep(this: Game, ball: Ball, x: number, vel: Vec2): boolean {
    const y = ball.body.getPosition().y;
    if (!(y < -0.6 && !this.feverActive && this.chargePower === 'shadowstep' && (this.shadowFree > 0 || this.powerCharges > 0))) return false;
    if (this.shadowFree > 0) this.shadowFree--;
    else { this.powerCharges--; this.shadowFree = this.mods.shadowRepeat; }
    const nx = Math.max(1, Math.min(FIELD_W - 1, x));
    this.ev.power('shadowstep', x, 0.2);
    const b = ball.body;
    this.postStep.push(() => { b.setPosition(new Vec2(nx, FIELD_H - 2.2)); b.setLinearVelocity(new Vec2(vel.x * 0.4, -2)); });
    ball.slowTime = 0;
    this.ev.popup('Shadow Step!', nx, FIELD_H - 2.6, '#d0a8ff', true);
    return true;
  },

  /** Twin Spark relics: this many balls more on a lit peg of a kind, flying off in random directions (`Mods.twinBalls`). */
  twinSparkOnHit(this: Game, peg: Peg, ball: Ball | null) {
    const n = this.mods.twinBalls.reduce((a, x) => a + (x.color === 'any' || x.color === peg.kind ? x.n : 0), 0);
    const v = ball?.body.getLinearVelocity(), pos = ball?.body.getPosition();
    const sx = pos?.x ?? peg.x, sy = pos?.y ?? peg.y, speed = v ? Math.hypot(v.x, v.y) : 6; // the ball's own speed, like the power's twin (6 when no ball hit it)
    for (let k = 0; k < n; k++) {
      const a = this.rng() * Math.PI * 2;
      this.spawnTwin(sx, sy, Math.cos(a) * speed, Math.sin(a) * speed);
    }
    if (n > 0) this.twinPopup(peg);
  },

  /** Twin Spark: a twin ball (a wisp) appears here once the physics step is done (the power and its relics). */
  spawnTwin(this: Game, x: number, y: number, vx: number, vy: number) {
    this.postStep.push(() => this.spawnBall(x, y, vx, vy, true));
  },

  twinPopup(this: Game, peg: Peg) {
    this.ev.popup('Twin Spark!', peg.x, peg.y + 0.7, '#ffe6a0', true);
  },

  /** a second ball from where `ball` is, mirrored to its heading and going up: Twin Spark (the power) and Last Light */
  mirrorBall(this: Game, ball: Ball) {
    const v = ball.body.getLinearVelocity(), pos = ball.body.getPosition();
    this.spawnTwin(pos.x, pos.y, -v.x || 2, Math.max(v.y, 3));
  },

  triggerPower(this: Game, peg: Peg, ball: Ball | null) {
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
  },

  applyPower(this: Game, p: PowerId, peg: Peg, ball: Ball | null) {
    switch (p) {
      case 'farsight':
        this.powerCharges += 3;
        this.ev.popup('Far Sight x3', peg.x, peg.y + 0.7, '#9cd0ff', true);
        break;
      case 'twinspark':
        // one twin, mirrored to the ball's heading
        if (ball) {
          this.mirrorBall(ball);
          this.twinPopup(peg);
        }
        break;
      case 'emberball':
        // charges the NEXT shot: the cannon loads a fireball (see shotFire)
        this.powerCharges += 1;
        this.ev.popup('Emberball ready!', peg.x, peg.y + 0.7, '#ff9a4a', true);
        break;
      case 'rumble': {
        this.ev.popup('Rumble Burst!', peg.x, peg.y + 0.7, '#d6ff7a', true);
        const near = this.pegs.filter((q) => !q.removed && !q.lit && Math.hypot(q.x - peg.x, q.y - peg.y) < RUMBLE_RADIUS * this.mods.rumbleRadius);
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
  },
};
