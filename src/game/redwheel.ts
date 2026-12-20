// Red pegs (Co-op and Wildwood): the pool of rule changes a boss level draws from, and the wheel a red peg spins
// for the next shot. Methods of the Game (see the end of Game.ts).

import { RedMod, RED_MODS, BOSS_ONLY, RED_GOOD, RED_POOL, redMod, CHARGED_POWERS, Peg, CANNON, LUCKY_JACKPOT, mulberry32 } from './rules';
import type { Game } from './Game';

/** The mods on this fight's red wheel: 5 good and 2 bad ones, drawn from the seed with an rng of their own
 *  (so both devices of an online game agree, and the game's own draws stay as they were); good and bad alternate. */
export function pickRedPool(seed: number, noBoss = false): RedMod[] {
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

export const redWheelMethods = {
  /** This fight's red wheel, with as many bad mods taken off as the mods say (redRemoveBad). */
  makeRedPool(this: Game): RedMod[] {
    let drop = this.mods.redRemoveBad;
    return pickRedPool(this.seed, !this.bosses.length).filter((id) => redMod(id).good || drop-- <= 0);
  },

  /** A red peg: its wheel decides now which mod the next shot gets (shown once it has stopped). */
  redHit(this: Game, peg: Peg) {
    this.redLeft--;
    // a good mod three times in four, and always after a bad one; within each side all are equally likely
    // (no bad mod left on the wheel: always a good one; the roll is drawn all the same, so the draws stay in step)
    const roll = this.rng(), good = this.redLastBad || roll < this.redGood || !this.redPool.some((id) => !redMod(id).good);
    this.redLastBad = !good;
    const pool = this.redPool.filter((id) => redMod(id).good === good);
    const mod = pool[Math.floor(this.rng() * pool.length)];
    // Captain's Wheel is already turning: no second wheel, the mod is simply won
    if (this.spinHold > 0) { this.nextMod = mod; this.ev.popup(`Next shot: ${redMod(mod).name}`, peg.x, peg.y + 0.7, '#ff8aa0', true); return; }
    this.redPending = { mod, peg };
    this.spinHold = 2.1;
    this.ev.redSpin?.(this.redPool.indexOf(mod), peg.x, peg.y);
  },

  /** The turn starts: last turn's mod is over, a won one takes effect. */
  startMod(this: Game) {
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
      this.recountOrange();
    } else if (m === 'gift') {
      this.ballsLeft++;
      this.stats.freeBalls++;
      this.ev.freeBall('Gift!', CANNON.x, CANNON.y - 2);
    }
    this.ev.modStart?.(m);
  },

  finishSpin(this: Game) {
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
      this.pendingFreeBalls.push({ reason: "Captain's Wheel!", x: peg.x, y: peg.y });
      this.ev.popup('Free Ball!', peg.x, peg.y + 0.7, '#ffe066', true);
    } else if (outcome === 'jackpot') {
      // Golden Jackpot pays more (Mods.jackpotMult)
      const pts = Math.round((LUCKY_JACKPOT * this.mods.jackpotMult) / 10) * 10;
      this.addScore(pts);
      this.ev.popup(`Jackpot! +${pts.toLocaleString('en-US')}`, peg.x, peg.y + 0.7, '#ffe066', true);
    } else {
      this.ev.power(outcome, peg.x, peg.y);
      if (CHARGED_POWERS.includes(outcome)) this.spinCharged(outcome, peg, ball);
      else this.applyPower(outcome, peg, ball);
    }
    // a reward gave more than one spin: the next one starts now
    this.nextSpin();
  },

  /** The red peg moves on every turn (until both have been hit); never on a peg of another colour. */
  pickRed(this: Game) {
    for (const p of this.pegs) if (p.kind === 'red' && !p.lit) p.kind = 'blue';
    if (this.redLeft <= 0 || this.finaleActive) return;
    const blues = this.pegs.filter((p) => p.kind === 'blue' && !p.removed && !p.lit && !p.def.boss);
    if (blues.length) blues[Math.floor(this.rng() * blues.length)].kind = 'red';
  },
};
