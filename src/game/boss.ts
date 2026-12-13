// Bosses: a hit or a spark on a boss, its damage and rage, the skills it uses (shields, regrowth, armor, shuffle,
// heal, fog ...), and its waves of pegs. Methods of the Game (see the end of Game.ts).

import { type BossAbility } from '../levels';
import { CURSE_TEXT, Peg, Ball, Boss, WAVE_BELOW, mulberry32, BOSS_SKILLS, WAVE_SIZE } from './rules';
import type { Game } from './Game';

/** A boss's skills in this fight's order, shuffled by the seed (with an rng of its own, so both devices of an online
 *  game agree). */
export function bossSkills(seed: number, index: number): BossAbility[] {
  const r = mulberry32(((seed ^ 0x6d2b79f5) + index * 1013) >>> 0);
  const deck = [...BOSS_SKILLS];
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return deck;
}

export const bossMethods = {
  /** A ball (or a power) touched the boss. */
  bossTouch(this: Game, peg: Peg, ball: Ball | null, chained: boolean) {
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
  },

  damageBoss(this: Game, B: Boss, dmg: number, x: number, y: number) {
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
  },

  /** The boss rages (between turns, so new shields and pegs are part of the next shot's world). */
  bossRage(this: Game, B: Boss) {
    B.rage--;
    this.bossAct(B, [this.nextSkill(B)]);
  },

  /** A skill call: the boss's next skill in this fight's order. */
  nextSkill(this: Game, B: Boss) {
    return B.abilities[B.turn++ % B.abilities.length];
  },

  /** A boss uses a skill (when it rages, or on its own with mastery). */
  bossAct(this: Game, B: Boss, abilities: readonly BossAbility[], kicker?: string) {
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
  },

  /**
   * Co-op boss fights: when fewer than 20 % of the field's pegs are left, 30 % of them grow back at their old
   * places (oranges orange, the rest blue), and with them one red peg or one green peg (even odds).
   */
  pegWave(this: Game) {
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
  },

  bossRefill(this: Game) {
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
  },
};
