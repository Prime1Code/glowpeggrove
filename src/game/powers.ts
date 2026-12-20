// Hero powers and the links they draw between pegs: vines, buddies, starfall, arrows. Everything a power does lives
// here, also the parts that go off later than the green peg: the charged Piercing Arrow (at the ball's first peg
// contact) and the charged Shadow Step (when a ball falls out). Ball clones from relics and skills (Twin Flame, Hydra,
// Fork Shot) are rewards (see rewards.ts); they fly through spawnBallClones here. Methods of the Game (see the end
// of Game.ts).

import { Vec2 } from 'planck';
import { FIELD_H, FIELD_W } from '../levels';
import type { PowerId } from '../heroes';
import { Peg, Ball, ARROW_SPEED, LUCKY_WHEEL, VINE_PER_HIT, RUMBLE_RADIUS, CHARGED_POWERS, SHADOW_TURN, type Spot } from './rules';
import type { Game } from './Game';
import type { CloneDirection } from './mods';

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
  starfall(this: Game, peg: Spot) {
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

  /** Shadow Step (charged): a ball falling out slips through the shadows and drops in again from the top. The shot's
   *  first return drops in above where the ball fell; that rift then stays put for the rest of the shot. Every further
   *  return in the same shot, from another charge or from a relic (`Mods.shadowRepeat`, Night Veil), comes out of that
   *  same rift, each turned a little from the first one's direction (+12°, −12°, +24° …), so the ball takes a new path
   *  every time. True when it did. */
  shadowStep(this: Game, ball: Ball, x: number, vel: Vec2): boolean {
    const y = ball.body.getPosition().y;
    if (!(y < -0.6 && !this.finaleActive && this.chargePower === 'shadowstep' && (this.shadowFree > 0 || this.powerCharges > 0))) return false;
    // a return from the relic is free; otherwise it takes a charge, and each charge brings the relic's returns again
    if (this.shadowFree > 0) this.shadowFree--;
    else { this.powerCharges--; this.shadowFree = this.mods.shadowRepeat; }
    const b = ball.body, P = this.shadowPortal;
    let nx: number;
    if (P) {
      // a later return in this shot: the same rift, a little turned
      const k = ++P.k, turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * SHADOW_TURN, c = Math.cos(turn), s = Math.sin(turn);
      nx = P.x;
      this.postStep.push(() => { b.setPosition(new Vec2(nx, FIELD_H - 2.2)); b.setLinearVelocity(new Vec2(P.vx * c - P.vy * s, P.vx * s + P.vy * c)); });
    } else {
      // the shot's first return: the ball drops in again above where it fell, as Shadow Step always did
      nx = Math.max(1, Math.min(FIELD_W - 1, x));
      const portal = { x: nx, vx: 0, vy: -2, k: 0 };
      this.shadowPortal = portal;
      // `vel` is the ball's own velocity, read after the physics step (as always; replays rely on it)
      this.postStep.push(() => { portal.vx = vel.x * 0.4; b.setPosition(new Vec2(nx, FIELD_H - 2.2)); b.setLinearVelocity(new Vec2(portal.vx, portal.vy)); });
    }
    this.ev.power('shadowstep', x, 0.2);
    ball.slowTime = 0;
    this.ev.popup('Shadow Step!', nx, FIELD_H - 2.6, '#d0a8ff', true);
    return true;
  },

  /** `n` ball clones fly off from where `ball` is, at its speed: a random way, mirrored to its flight (`-vx`, and
   *  upwards at least 3), or turned `degree` degrees from it. A peg lit without a ball (by a power) sends them off from
   *  the peg, as if a ball flew straight up at 6. The random ways come from the seeded random numbers, so replays
   *  agree. Twin Spark, Fork Shot, Hydra and Twin Flame all use this. */
  spawnBallClones(this: Game, peg: Spot, ball: Ball | null, n: number, direction: CloneDirection, degree = 0) {
    const v = ball ? ball.body.getLinearVelocity() : { x: 0, y: 6 }, pos = ball ? ball.body.getPosition() : peg;
    const x = pos.x, y = pos.y, speed = Math.hypot(v.x, v.y), heading = Math.atan2(v.y, v.x);
    for (let k = 0; k < n; k++) {
      let vx = -v.x || 2, vy = Math.max(v.y, 3); // mirror
      if (direction !== 'mirror') {
        const a = direction === 'random' ? this.rng() * Math.PI * 2 : heading + (degree * Math.PI) / 180;
        vx = Math.cos(a) * speed; vy = Math.sin(a) * speed;
      }
      this.postStep.push(() => this.spawnBall(x, y, vx, vy, true));
    }
  },

  triggerPower(this: Game, peg: Peg, ball: Ball | null) {
    this.stats.powers++;
    const p = this.hero.power;
    this.ev.power(p, peg.x, peg.y);
    if (p === 'luckyspin') { this.luckySpins(peg, ball, 1); return; }
    this.applyPower(p, peg, ball);
  },

  /** Captain's Wheel: the wheel turns `n` times at `at`, one spin after the other (a green peg: once; a reward that gives
   *  Roxy power charges: once per charge). A spin asked for while the wheel still turns waits for it. */
  luckySpins(this: Game, at: Spot, ball: Ball | null, n: number) {
    for (let k = 0; k < n; k++) this.spinQueue.push({ at, ball });
    this.nextSpin();
  },

  /** The next waiting spin starts, if the wheel is free: it decides now; the result is applied once it has stopped
   *  turning (finishSpin, which starts the spin after it). */
  nextSpin(this: Game) {
    if (this.spinPending || !this.spinQueue.length) return;
    const { at, ball } = this.spinQueue.shift()!;
    const i = Math.floor(this.rng() * LUCKY_WHEEL.length);
    this.spinPending = { outcome: LUCKY_WHEEL[i], peg: at, ball };
    this.spinHold = 2.1;
    this.ev.luckySpin(i, at.x, at.y);
  },

  /** Captain's Wheel won a charged power. Another power that still has charges keeps them: the new one waits in line
   *  (spunChain), in the order the spins were won, and takes over once the charges before it are used up. With no
   *  line, the same power as the one in use just gets more charges; so does the last one in line. */
  spinCharged(this: Game, outcome: PowerId, at: Spot, ball: Ball | null) {
    const holding = this.spunPower !== null && this.spunPower !== outcome && CHARGED_POWERS.includes(this.spunPower) && this.powerCharges > 0;
    if (!holding && !this.spunChain.length) {
      if (this.spunPower !== outcome) { this.powerCharges = 0; this.spunPower = outcome; }
      this.applyPower(outcome, at, ball);
      return;
    }
    // work out what the power gives on its own, then put it in line
    const keep = { spun: this.spunPower, n: this.powerCharges };
    this.spunPower = outcome; this.powerCharges = 0;
    this.applyPower(outcome, at, ball);
    const n = this.powerCharges;
    this.spunPower = keep.spun; this.powerCharges = keep.n;
    if (n <= 0) return;
    const last = this.spunChain[this.spunChain.length - 1];
    if (last?.power === outcome) last.n += n; else this.spunChain.push({ power: outcome, n });
  },

  /** A shot is over: once the power in use has no charge left, the next one in line (spunChain) takes over. */
  nextSpun(this: Game) {
    if (!this.spunChain.length) return;
    if (this.powerCharges > 0 && this.spunPower !== null && CHARGED_POWERS.includes(this.spunPower)) return;
    const next = this.spunChain.shift()!;
    this.spunPower = next.power;
    this.powerCharges = next.n;
  },

  applyPower(this: Game, p: PowerId, peg: Spot, ball: Ball | null) {
    this.rewards.onPower(p, peg, ball);
    switch (p) {
      case 'farsight': {
        // three shots, more with Star Chart (Mods.farsightExtra)
        const n = 3 + this.mods.farsightExtra;
        this.powerCharges += n;
        this.ev.popup(`Far Sight x${n}`, peg.x, peg.y + 0.7, '#9cd0ff', true);
        break;
      }
      case 'twinspark':
        // one ball clone, mirrored to the ball's flight
        if (ball) {
          this.spawnBallClones(peg, ball, 1, 'mirror');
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
        // charges the NEXT shot: the Tide Paddles rise for exactly that one shot (see shotFlippers)
        this.powerCharges += 1;
        this.ev.popup('Tide Paddles ready!', peg.x, peg.y + 0.7, '#8ae0ff', true);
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
