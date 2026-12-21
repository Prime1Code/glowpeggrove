// Online duel: what goes over the wire so both devices play the same game (checkpoints of the moving bodies, a
// digest of the state after each shot and turn) and how the other device's shots are taken in. Methods of the Game.

import { Vec2 } from 'planck';
import { type BossAbility } from '../levels';
import { RedMod, CANNON, KinState, NetEvent, WireKin, Digest } from './rules';
import type { Game } from './Game';
import { countsMatter } from './rewards';

/** A digest as text, to compare two of them (without the game state: a watcher may be a moment behind). */
export const sameKey = (d: Digest) => JSON.stringify({ ...d, state: 0 });

export const netSyncMethods = {
  // ---------- online duel ----------
  toWire(this: Game, st: KinState): WireKin {
    const pegs: number[][] = [];
    for (const p of this.pegs) {
      const q = st.pegs.get(p.id);
      if (q && p.def.motion) pegs.push([p.id, q.x, q.y, q.a, q.vx, q.vy, q.w]);
    }
    const b = st.bucket;
    return { time: st.time, bucket: [b.x, b.y, b.vx, b.vy], pegs, ...(st.lag ? { lag: st.lag } : {}) };
  },

  fromWire(this: Game, w: WireKin): KinState {
    const st = this.captureState();
    st.time = w.time;
    st.lag = w.lag ?? 0;
    st.bucket = { x: w.bucket[0], y: w.bucket[1], vx: w.bucket[2], vy: w.bucket[3] };
    for (const [id, x, y, a, vx, vy, wv] of w.pegs) if (st.pegs.has(id)) st.pegs.set(id, { x, y, a, vx, vy, w: wv });
    return st;
  },

  /** Ball and flipper states (sent every few steps of a shot, so a watcher can never drift far). */
  checkpoint(this: Game) {
    return {
      b: this.balls.map((ball) => { const p = ball.body.getPosition(), v = ball.body.getLinearVelocity(); return [p.x, p.y, v.x, v.y, ball.body.getAngle(), ball.body.getAngularVelocity()]; }),
      f: this.flipperBodies.map((f) => f.getAngle()),
    };
  },

  /** Watcher: put the balls where the shooter has them, but only if they differ (the same engine gives the
   *  very same numbers; moving a body would change its contact bookkeeping and so the rest of the flight). */
  applyCheckpoint(this: Game, b: number[][], f: number[]) {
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
  },

  digest(this: Game): Digest {
    return {
      sides: this.duelSides.map((d) => ({ ...d, stats: { ...d.stats } })),
      lit: this.pegs.filter((p) => p.lit && !p.removed).map((p) => p.id),
      removed: this.pegs.filter((p) => p.removed).map((p) => p.id),
      broken: this.pegs.filter((p) => p.shielded && !p.shield).map((p) => p.id),
      state: this.state,
      finale: this.finaleActive,
      ...(this.duel ? {} : { solo: { score: this.score, balls: this.ballsLeft, charges: this.powerCharges, spun: this.spunPower, ...(this.spunChain.length ? { chain: this.spunChain.map((c) => ({ ...c })) } : {}), stats: { ...this.stats }, coins: this.coins } }),
      ...(this.bosses.length ? { boss: this.bossHp } : {}),
      ...(this.bosses.length > 1 ? { bosses: this.bosses.map((b) => b.hp) } : {}),
      shielded: this.pegs.filter((p) => p.shielded).map((p) => p.id),
      // the rewards' counts, where rules roll dice or go off every n-th time (so both devices roll the same next)
      ...((this.sideMods ?? [this.mods]).some((m) => countsMatter(m.rewards)) ? { rw: (this.duel ? this.sideRewards : [this.rewards]).map((r) => r.counts()) } : {}),
      ...(this.waves ? { gr: this.pegs.filter((p) => p.kind === 'green').map((p) => p.id), wv: this.waves } : {}),
      ...(this.level.masteryTier || this.waves ? { bt: this.bosses.map((b) => b.turn), orange: this.pegs.filter((p) => p.kind === 'orange').map((p) => p.id), cu: [this.nextCurses.join(','), this.curses.join(',')] as [string, string] } : {}),
      ...(this.level.red || this.redPool.length ? { red: [this.redLeft, this.nextMod ?? '', this.mod ?? '', Math.round(this.bossLag * 1000), Math.round(this.bucketOff * 1000), this.redLastBad ? 1 : 0] as [number, string, string, number, number, number] } : this.bucketOff ? { bo: Math.round(this.bucketOff * 1000) } : {}),
    };
  },

  /** Watcher: take over the shooter's results (normally they are identical already). Returns whether anything differed. */
  applyDigest(this: Game, d: Digest) {
    const mine = this.digest();
    if (sameKey(mine) === sameKey(d)) return false;
    const lit = new Set(d.lit), removed = new Set(d.removed), broken = new Set(d.broken), shieldedIds = d.shielded ? new Set(d.shielded) : null;
    for (const p of this.pegs) {
      if (removed.has(p.id) && !p.removed) this.removePeg(p);
      else if (!removed.has(p.id) && p.removed && !p.body && !lit.has(p.id)) { p.removed = false; p.removing = 0; } // regrown by a boss (a lit one is only already gone here: it stays gone)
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
    } else if (typeof d.bo === 'number' && Number.isFinite(d.bo)) this.bucketOff = d.bo / 1000;
    if (d.red && !this.redPool.length) this.redPool = this.makeRedPool();
    if (d.wv !== undefined) this.waves = d.wv;
    if (d.gr) {
      const g = new Set(d.gr);
      for (const p of this.pegs) if (!p.def.boss && (p.kind === 'green' || p.kind === 'blue')) p.kind = g.has(p.id) ? 'green' : 'blue';
    }
    if (d.rw) (this.duel ? this.sideRewards : [this.rewards]).forEach((r, i) => { if (d.rw![i]) r.setCounts(d.rw![i]); });
    if (d.bt) d.bt.forEach((t, i) => { if (this.bosses[i]) this.bosses[i].turn = t; });
    if (d.cu) { const c = (s: string) => (s ? s.split(',') : []) as BossAbility[]; this.nextCurses = c(d.cu[0]); this.curses = c(d.cu[1]); }
    if (d.orange) {
      const o = new Set(d.orange);
      for (const p of this.pegs) if (!p.def.boss && (p.kind === 'orange' || p.kind === 'blue')) p.kind = o.has(p.id) ? 'orange' : 'blue';
      this.recountOrange();
    }
    if (d.bosses) d.bosses.forEach((hp, i) => { if (this.bosses[i]) this.bosses[i].hp = hp; });
    else if (this.boss && d.boss !== undefined) this.boss.hp = d.boss;
    if (d.solo) {
      const o = d.solo;
      this.score = o.score; this.ballsLeft = o.balls; this.powerCharges = o.charges; this.spunPower = o.spun; this.spunChain = o.chain ? o.chain.map((c) => ({ ...c })) : []; this.stats = { ...o.stats }; this.coins = o.coins;
    }
    if (this.duel) {
      const turn = this.duel.turn;
      this.duel.sides = d.sides.map((s) => ({ ...s, stats: { ...s.stats } }));
      this.loadSide(turn);
    }
    if (this.state === 'clearing') this.removeQueue = this.pegs.filter((p) => p.lit && !p.removed).sort((a, b) => a.litAt - b.litAt);
    return true;
  },

  /** Watcher: the shot is over where the shooter says so (if the replay still has a ball in play, it ends now). */
  remoteShotEnd(this: Game, d: Digest) {
    // this device was there first and came to the same result: its pegs are already going, nothing to do
    const own = this.ownEnd;
    this.ownEnd = null;
    if (own !== null && this.state !== 'shot' && this.state !== 'finale' && own === sameKey(d)) return;
    if (this.state === 'shot' || this.state === 'finale') {
      for (const b of this.balls) { b.alive = false; if (b.body) this.world.destroyBody(b.body); }
      this.balls = [];
      this.chainQueue = [];
      if (this.redPending) { this.nextMod = this.redPending.mod; this.redPending = null; }
      this.spinPending = null;
      this.spinQueue = [];
      this.spinHold = 0;
      if (d.finale && !this.finaleActive) this.finaleActive = true;
      this.endShot();
    }
    if (this.applyDigest(d)) this.ev.resynced?.();
    if (d.state === 'won' && this.state !== 'won') {
      for (const p of this.pegs) if (!p.removed) p.lit = true;
      this.state = 'won';
      this.ev.won();
    }
  },

  /** Watcher: the shooter's turn is over (everything still lit goes now). */
  remoteEndTurn(this: Game, d: Digest) {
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
  },

  /** Watcher: replay one thing the shooter did. */
  applyRemote(this: Game, e: NetEvent) {
    this.tap?.(e);
    switch (e.t) {
      case 'shoot': this.shoot({ a: e.a, st: e.st }); break;
      case 'flip': this.setFlip(e.h, true); break;
      case 'spin': if (this.spinPending || this.redPending) { this.spinHold = 0; this.finishSpin(); } break;
      case 'ck': this.applyCheckpoint(e.b, e.f); break;
      case 'shotEnd': this.remoteShotEnd(e.d); break;
      case 'end': this.remoteEndTurn(e.d); break;
    }
  },
};
