// A peg is hit: its points, lighting it, specials (gold, bomb, ice, portal), the Grand Finale, tricks, the rewards for
// lit pegs and tricks (see rewards.ts), and the
// pegs that change colour every turn. Methods of the Game (see the end of Game.ts).

import { Vec2 } from 'planck';
import { GOLD_COINS, SPECIAL_POINTS, type PegColor, type TrickId } from './mods';
import { Peg, Ball, BALL_R, PEG_R, CANNON, ORANGE_RUSH, WHIRL_WINDOW, WHIRLWIND, mulberry32, type GameStats } from './rules';
import { addFinalePillars } from './field';
import type { Game } from './Game';

/** The statistic each trick counts in. */
const TRICK_STATS: Record<TrickId, keyof GameStats> = { longShot: 'longShots', bankShot: 'bankShots', orangeRush: 'rushes', whirlwind: 'whirls' };

export const hitMethods = {
  hitPeg(this: Game, peg: Peg, ball: Ball | null, chained = false) {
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
    // since build 241 a gold peg counts as much as a blue peg (with everything that changes a blue peg's points, and a
    // factor on gold pegs' points on top); until build 239 it gave 250, in build 240 250 plus a blue peg's
    const base = peg.kind === 'gold' ? 10 * M.blueMult * M.pegMult * this.colorFactor('blue') * (M.colorMult.gold ?? 1)
      : (peg.kind === 'orange' ? 100 * M.orangeMult : peg.kind === 'purple' ? 500 * M.purpleMult
      : peg.kind === 'bomb' || peg.kind === 'ice' || peg.kind === 'portal' ? SPECIAL_POINTS[peg.kind]
      : peg.kind === 'red' ? 250 : 10 * M.blueMult) * M.pegMult * this.colorFactor(peg.kind);
    const mult = this.multiplier; // multiplier before this hit counts
    // whole points: factors like Sunstone's ×1.1 would otherwise leave 110.00000000000001
    const pts = Math.round(base * mult);
    this.addScore(pts);
    if (peg.kind === 'orange') this.stats.orange++;
    this.ev.pegHit(peg, pts, this.shotHits);
    this.trickShots(peg, ball, chained);
    // rewards (relics, skills): the last ball's, then the lit peg's (ball clones, charges, points, coins)
    this.rewards.onPeg(peg, ball, chained);

    // Long shot: from one orange peg far across the field straight to the next (a wall between them makes it a bank shot too).
    if (ball && !chained) {
      const d = Math.hypot(peg.x - ball.lastHitX, peg.y - ball.lastHitY);
      if (ball.lastOrange && d > 8.5 && peg.kind === 'orange') {
        this.trick('longShot', 1, 25000, peg, ball, (pts) => this.ev.popup(`Long Shot! +${pts.toLocaleString('en-US')}`, peg.x, peg.y + 0.8, '#ffe066', true));
      }
      // Bank shot: off a wall straight into an orange peg.
      if (ball.banked && peg.kind === 'orange') {
        this.trick('bankShot', 1, 5000, peg, ball, (pts) => this.ev.popup(`Bank Shot! +${pts.toLocaleString('en-US')}`, peg.x, peg.y + 0.8, '#9fe8ff', true));
      }
      ball.banked = false;
      ball.lastHitX = peg.x;
      ball.lastHitY = peg.y;
      ball.hasHit = true;
      ball.lastOrange = peg.kind === 'orange';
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
    // Last orange lit → Grand Finale (a boss level: the bosses going down do that)
    if (!this.bosses.length && peg.kind === 'orange' && this.orangeLeft === 0) this.startFinale(peg);
  },

  /** Grand Finale: the level is won as soon as this shot is over. */
  startFinale(this: Game, peg: Peg) {
    if (this.finaleActive) return;
    {
      this.finaleActive = true;
      this.state = 'finale';
      this.setSlowMo(false);
      this.finaleHold = 0.8; // linger in slow motion for a moment after the winning hit
      if (!this.duel || this.coop) this.postStep.push(() => addFinalePillars(this.world)); // no bowls in a duel (co-op has them)
      // the flippers fold away so the ball can drop into the bowls
      if (this.flippersOn || this.flipperBodies.length) this.postStep.push(() => this.removeFlippers());
      if (this.chargePower === 'flippers') this.powerCharges = 0;
      // the lily pad sinks as well: it would bounce the ball back up and keep it out of the bowls
      if (this.lilyActive || this.lilyBody) this.postStep.push(() => this.removeLily());
      this.ev.grandFinale(peg);
    }
  },

  /** Gold, bomb and portal pegs going off. */
  specialHit(this: Game, peg: Peg, ball: Ball | null) {
    if (peg.kind === 'gold') {
      const coins = GOLD_COINS + this.rewards.takeGoldExtra();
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
        // the ball comes out of the other portal just beyond it
        const v = ball.body.getLinearVelocity(), l = Math.max(0.5, v.length());
        this.portalJump(ball, to.x + (v.x / l) * (PEG_R + BALL_R + 0.08), to.y + (v.y / l) * (PEG_R + BALL_R + 0.08));
        ball.lastHitX = to.x; ball.lastHitY = to.y;
        this.ev.special?.('portal', peg.x, peg.y, to.x, to.y);
      }
      if (!to.lit) this.hitPeg(to, null, true);
    }
  },

  /** A portal (portal peg, Shadow Step's rift) moves the ball to (x, y), after the physics step; it keeps its speed
   *  and direction, and is drawn there at once (no streak across the field). */
  portalJump(this: Game, ball: Ball, x: number, y: number) {
    const b = ball.body;
    this.postStep.push(() => { b.setPosition(new Vec2(x, y)); });
    ball.prevX = x; ball.prevY = y;
  },

  /** Gold, bomb, ice and portal pegs from the mods, on blue round pegs picked by the seed. */
  assignSpecials(this: Game) {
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
  },

  /** Tricks: Orange Rush (many oranges in one shot) and Whirlwind (many ball hits in a blink). */
  trickShots(this: Game, peg: Peg, ball: Ball | null, chained: boolean) {
    if (this.finaleActive) return;
    if (peg.kind === 'orange') {
      this.shotOrange++;
      const st = ORANGE_RUSH[this.rushStep];
      if (st && this.shotOrange >= st.n) {
        this.rushStep++;
        this.trick('orangeRush', this.rushStep, st.pts, peg, ball, (pts) => this.ev.trickShot(st.name, pts, peg.x, peg.y));
      }
    }
    if (ball && !chained && !ball.fire) {
      const r = this.rapid;
      r.push(this.time);
      while (r.length && this.time - r[0] > WHIRL_WINDOW) r.shift();
      const st = WHIRLWIND[this.whirlStep];
      if (st && r.length >= st.n) {
        this.whirlStep++;
        this.trick('whirlwind', this.whirlStep, st.pts, peg, ball, (pts) => this.ev.trickShot(st.name, pts, peg.x, peg.y));
      }
    }
  },

  /** A trick (step: Orange Rush and Whirlwind's step, from 1): counted, its points scored and shown, then its rewards.
   *  Tricks are easy to repeat in a duel, so there they count a tenth; relics can raise a trick's points
   *  (Mods.trickMult). */
  trick(this: Game, trick: TrickId, step: number, base: number, peg: Peg, ball: Ball | null, show: (pts: number) => void) {
    this.stats[TRICK_STATS[trick]]++;
    const t = this.mods.trickMult, pts = Math.round((this.duel && !this.coop ? base / 10 : base) * (t[trick] ?? 1) * (t.any ?? 1));
    this.addScore(pts);
    show(pts);
    this.rewards.onTrick(trick, step, peg, ball);
  },

  addScore(this: Game, pts: number) {
    if (this.mod === 'clover' || this.shotDouble) pts *= 2;
    this.score += pts;
    this.shotScore += pts;
    const th = [25000, 75000, 125000];
    while (this.freeBallThresholdsHit < th.length && this.shotScore >= th[this.freeBallThresholdsHit]) {
      this.freeBallThresholdsHit++;
      this.pendingFreeBalls.push({ reason: 'Free Ball!', x: CANNON.x, y: CANNON.y - 2 });
    }
  },

  /** A peg kind's own points factor from the relics (colorMult), 1 without one. */
  colorFactor(this: Game, kind: Peg['kind']) {
    const c = this.mods.colorMult;
    return (c[kind as keyof typeof c] ?? 1) * (c.any ?? 1);
  },

  /** The turn starts: pegs from the relics come back (respawn), blue pegs turn into other kinds (shotPegs), and on
   *  the first turn also the level's own (stagePegs). With random numbers of their own, so the game's own draws
   *  (purple, red) stay exactly as without these relics. */
  turnPegs(this: Game) {
    const M = this.mods;
    const has = (o: Partial<Record<string, number>>) => Object.values(o).some((n) => n && n > 0);
    if (!M.respawn.length && !has(M.shotPegs) && !(this.shotIndex === 0 && has(M.stagePegs))) return;
    if (this.finaleActive) return;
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
      this.recountOrange();
      this.stats.greenTotal += greens;
    }
  },

  pickPurple(this: Game) {
    for (const p of this.pegs) if (p.kind === 'purple' && !p.lit && !p.fixed) p.kind = 'blue';
    const blues = this.pegs.filter((p) => p.kind === 'blue' && !p.removed && !p.lit);
    // one, and one more for each Violet Geode (the first pick draws the same number as ever, so replays agree)
    for (let k = 0; k <= this.mods.extraPurple && blues.length; k++) blues.splice(Math.floor(this.rng() * blues.length), 1)[0].kind = 'purple';
  },
};
