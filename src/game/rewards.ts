// Rewards inside a level (Mods.rewards): a shot, a bucket catch, a lit peg, a trick, the last ball or the hero's power
// going off gives power charges, points, coins, ball clones or balls (free balls, or balls taken away).
// A rule with `power` ('charged': any power that keeps charges) counts only while that power is the one in force: the
// hero's own, or for Roxy the one her wheel gave; on the trigger 'power' it is the power that just went off. One LevelRewards per player: in a duel or co-op each side keeps its own counts, as it
// keeps its own rules. It also notes which peg kinds the player lit in full (the run's "colour cleared" rewards).
//
// A rule with `every` goes off only on every n-th of its triggers, one with `chance` only that often. The dice are no
// running random stream: each roll is worked out from the level's seed, the player (side), the rule and how many times
// its trigger came so far in this level. Both devices of an online game and a replay therefore roll the same, and the
// counts travel in the digest after each shot (RewardCounts), so a device that drifted takes the shooter's counts over.

import { CHARGED_POWERS, mulberry32, type Ball, type GameStats, type Peg, type Spot } from './rules';
import type { PegColor, RewardRule, TrickId } from './mods';
import type { Game } from './Game';

/** where a reward's text pops up, and in which colour */
const LOSE_COLOR = '#ff8aa0', CLONE_COLOR = '#ffe6a0', LAST_BALL_COLOR = '#fff3b0', CHARGE_COLOR = '#9fe8ff', COIN_COLOR = '#ffd76a', POINTS_COLOR = '#ffe066',
  SPARK_COLOR = '#ffb070', SURGE_COLOR = '#9aff9a';

/** What a player's level rewards leave for after the level: coins from tricks (paid if it is won), the peg kinds lit
 *  in full. */
export interface LevelPayout { trickCoins: { label: string; n: number }[]; cleared: PegColor[] }
/** What a player's rules counted in this level, per rule: how often each went off (`t`) and how often its trigger
 *  came (`c`, for `every` and `chance`). Travels in the digest of an online game and a replay. */
export interface RewardCounts { t: number[]; c: number[] }

/** Whether rules need their counts kept alike on every device (only rules with `every` or `chance`; without them the
 *  digest stays as it was, so older replays still compare equal). */
/** Whether power `p` is one a rule's `power` names ('charged': any power that keeps charges). */
export const powerFits = (want: string, p: string) => (want === 'charged' ? CHARGED_POWERS.includes(p as never) : want === p);

export const countsMatter = (rules: readonly RewardRule[]) => rules.some((r) => (r.every ?? 1) > 1 || (r.chance !== undefined && r.chance < 100));

export class LevelRewards {
  /** per rule: how often it went off in this level, and the lit pegs it counted in this shot (rules with `at`) */
  private times: number[] = [];
  private shotCount: number[] = [];
  /** per rule: how often its trigger came in this level (for `every` and `chance`) */
  private seenCount: number[] = [];
  /** coins from tricks, paid only if the level is won: per label */
  readonly winCoins = new Map<string, number>();
  /** coins from rules for a gold peg's own popup (it shows them together with the peg's coins) */
  private goldExtra = 0;
  /** per peg kind: the pegs that had it at the start of a turn, and those this player lit while they had it */
  private seen = new Map<PegColor, Set<number>>();
  private hit = new Map<PegColor, Set<number>>();

  /** `side`: the player's place in a duel or co-op (0 alone), part of every roll */
  constructor(private readonly g: Game, private readonly side = 0) {}

  private get rules(): RewardRule[] { return this.g.mods.rewards; }

  /** A new shot: the `at` counts start again. */
  newShot() { this.shotCount = []; }

  /** Rule i may count this trigger (its power, the Grand Finale). */
  private open(r: RewardRule) {
    // Roxy: a rule for powers with charges is always open (her charge is a spin of the wheel, see give)
    const roxy = r.power === 'charged' && this.g.hero.power === 'luckyspin';
    if (r.power && !roxy && !powerFits(r.power, this.g.chargePower)) return false;
    return !(r.finale === false && this.g.finaleActive);
  }
  /** Rule i's trigger came (it passed every other check): counted, then its n-th (`every`), its count per level and its
   *  chance decide whether it goes off now. Whether it does is counted as gone off. */
  private fires(r: RewardRule, i: number) {
    const k = (this.seenCount[i] = (this.seenCount[i] ?? 0) + 1);
    const every = Math.max(1, Math.floor(r.every ?? 1));
    if (k % every !== 0) return false;
    if (r.perLevel && (this.times[i] ?? 0) >= r.perLevel) return false;
    if (r.chance !== undefined && r.chance < 100 && !(r.chance > 0 && this.roll(i, k) * 100 < r.chance)) return false;
    this.times[i] = (this.times[i] ?? 0) + 1;
    return true;
  }
  /** The die for rule i's k-th trigger in this level: from the seed, the player, the rule and k alone (`salt`: a second
   *  die of the same trigger, the one that picks between a rule's two gifts). */
  private roll(i: number, k: number, salt = 0) {
    return mulberry32((this.g.seed ^ 0x2c1b3c6d) + this.side * 1000003 + i * 7919 + k * 104729 + salt * 15485863)();
  }
  /** What rule i gives on its k-th trigger: its gift, or its other gift (`orGive`) in `orPct` percent of the times. */
  private pick(r: RewardRule, i: number): RewardRule {
    if (!r.orGive) return r;
    const k = this.seenCount[i] ?? 0, pct = r.orPct ?? 50;
    return pct > 0 && this.roll(i, k, 1) * 100 < pct ? { ...r, give: r.orGive, n: r.orN ?? 1 } : r;
  }

  /** The counts, for the digest. */
  counts(): RewardCounts {
    const n = Math.max(this.times.length, this.seenCount.length), all = (l: number[]) => Array.from({ length: n }, (_, i) => l[i] ?? 0);
    return { t: all(this.times), c: all(this.seenCount) };
  }
  /** Take another device's counts over. */
  setCounts(x: RewardCounts) {
    const list = (l: unknown) => (Array.isArray(l) ? l.map((v) => (Number.isFinite(+v) ? Math.max(0, Math.floor(+v)) : 0)) : null);
    const t = list(x?.t), c = list(x?.c);
    if (t && c) { this.times = t; this.seenCount = c; }
  }

  /** A peg is lit (`ball`: the ball that lit it, null for a power; `chained`: lit by a power or another peg). The last
   *  ball's rules first, then the lit peg's, in the order of the rules. */
  onPeg(peg: Peg, ball: Ball | null, chained: boolean) {
    const g = this.g, list = this.rules;
    (this.hit.get(peg.kind as PegColor) ?? this.hit.set(peg.kind as PegColor, new Set()).get(peg.kind as PegColor)!).add(peg.id);
    if (!list.length) return;
    // the last ball: the player's own (no clone), on the first peg it lights itself
    if (ball && !ball.clone && !chained && g.ballsLeft === 0) list.forEach((r, i) => {
      if (r.when !== 'lastBall' || !this.open(r) || !this.fires(r, i)) return;
      this.give(this.pick(r, i), peg.x, peg.y, peg, ball, LAST_BALL_COLOR);
    });
    list.forEach((r, i) => {
      if (r.when !== 'peg' || (r.color && r.color !== 'any' && r.color !== peg.kind) || !this.open(r)) return;
      if (r.at) { this.shotCount[i] = (this.shotCount[i] ?? 0) + 1; if (this.shotCount[i] !== r.at) return; }
      if (!(r.n > 0 || (r.give === 'balls' && r.n < 0)) || !this.fires(r, i)) return;
      this.give(this.pick(r, i), peg.x, peg.y, peg, ball, CLONE_COLOR);
    });
  }

  /** A trick (Orange Rush and Whirlwind: the step reached, from 1), on the peg that made it. */
  onTrick(trick: TrickId, step: number, peg: Peg, ball: Ball | null) {
    this.rules.forEach((r, i) => {
      if (r.when !== 'trick' || (r.trick && r.trick !== 'any' && r.trick !== trick) || (r.step && step < r.step) || !this.open(r) || !this.fires(r, i)) return;
      this.give(this.pick(r, i), peg.x, peg.y, peg, ball, CLONE_COLOR);
    });
  }

  /** A bucket catch at (x, y). */
  onBucket(x: number, y: number) {
    this.rules.forEach((r, i) => {
      if (r.when !== 'bucket' || !this.open(r) || !this.fires(r, i)) return;
      this.give(this.pick(r, i), x, y + 0.1, null, null, CLONE_COLOR);
    });
  }

  /** A shot leaves the cannon at (x, y) with `ball` (after the shot took its own power charges: charges it gives are
   *  for the shots after it). Ball clones fly off the shot ball. */
  onShot(x: number, y: number, ball: Ball) {
    this.rules.forEach((r, i) => {
      if (r.when !== 'shot' || !this.open(r) || !this.fires(r, i)) return;
      this.give(this.pick(r, i), x, y - 1, { x, y }, ball, CLONE_COLOR);
    });
  }

  /** The hero's power `p` goes off at `at` (a green peg; for Roxy, where her wheel stopped). A rule's `power` is checked
   *  against `p`. Charges it gives go to the power in force, never into another spin of Roxy's wheel. */
  onPower(p: string, at: Spot, ball: Ball | null) {
    this.rules.forEach((r, i) => {
      if (r.when !== 'power' || (r.power && !powerFits(r.power, p)) || (r.finale === false && this.g.finaleActive) || !this.fires(r, i)) return;
      this.give(this.pick(r, i), at.x, at.y, at, ball, CLONE_COLOR);
    });
  }

  /** What a rule gives. Coins from a trick wait for the level's end (paid only if it is won); coins on a gold peg go
   *  into that peg's own popup. */
  private give(r: RewardRule, x: number, y: number, peg: Spot | null, ball: Ball | null, cloneColor: string) {
    const g = this.g, n = r.n;
    switch (r.give) {
      case 'charges':
        // Roxy: a power charge is a spin of the wheel of fortune (several spins one after the other)
        if (g.hero.power === 'luckyspin' && r.when !== 'power') {
          if (n > 0) { g.luckySpins({ x, y }, ball, n); g.ev.popup(r.label ?? `+${n} spin${n === 1 ? '' : 's'}`, x, y + 1.5, CHARGE_COLOR, true); }
        } else if (CHARGED_POWERS.includes(g.chargePower)) {
          g.powerCharges += n;
          g.ev.popup(r.label ?? `+${n} charge${n === 1 ? '' : 's'}`, x, y + 1.5, CHARGE_COLOR, true);
        } else if (r.instant === 'points' && r.points) g.addScore(r.points);
        break;
      case 'balls':
        // a free ball comes at the end of the shot (as a bucket catch's); balls taken away go at once (never below 0)
        if (n > 0) for (let k = 0; k < n; k++) g.pendingFreeBalls.push({ reason: r.label ?? 'Free Ball!', x, y, reward: true });
        else if (n < 0) {
          const lose = Math.min(g.ballsLeft, -n);
          if (lose > 0) { g.ballsLeft -= lose; g.ev.popup(r.label ?? `−${lose} ball${lose === 1 ? '' : 's'}`, x, y + 1.5, LOSE_COLOR, true); }
        }
        break;
      case 'points':
        g.addScore(n);
        if (r.label) g.ev.popup(r.label, x, y + 1.5, POINTS_COLOR, true);
        break;
      case 'coins':
        if (r.when === 'trick') { const k = r.label ?? 'Tricks'; this.winCoins.set(k, (this.winCoins.get(k) ?? 0) + n); break; }
        if (peg && 'kind' in peg && peg.kind === 'gold') { this.goldExtra += n; break; }
        g.coins += n;
        g.ev.popup(r.label ?? `+${n} coin${n === 1 ? '' : 's'}`, x, y + 0.8, COIN_COLOR, true);
        break;
      case 'boss': {
        // a spark into the nearest boss still standing (none: nothing)
        const B = g.nearBoss(x, y);
        if (!B || n <= 0) break;
        g.vineLinks.push({ ax: x, ay: y, bx: B.peg.x, by: B.peg.y, t: g.time, kind: 'spark' });
        g.ev.popup(r.label ?? 'Storm Spark!', x, y + 1.1, SPARK_COLOR, true);
        g.damageBoss(B, n, B.peg.x, B.peg.y);
        break;
      }
      case 'buddy':
        // n other orange pegs lit, as Orange Buddy's spark does (each pops "Buddy!")
        if (peg && 'kind' in peg) for (let k = 0; k < n; k++) g.buddyFrom(peg as Peg);
        break;
      case 'surge':
        g.shotSurge = true;
        g.ev.popup(r.label ?? 'Multiplier Surge!', x, y, SURGE_COLOR, true);
        break;
      case 'double':
        g.shotDouble = true;
        g.ev.popup(r.label ?? 'Lucky Shot!', x, y, POINTS_COLOR, true);
        break;
      case 'clones':
        if (!peg) break;
        g.spawnBallClones(peg, ball, n, r.direction ?? 'random', r.degree);
        g.ev.popup(r.label ?? 'Ball Clone!', x, y + 0.7, cloneColor, true);
        break;
    }
  }

  /** The coins the rules added to the gold peg just lit (counted once). */
  takeGoldExtra() { const k = this.goldExtra; this.goldExtra = 0; return k; }

  /** A turn starts: every unlit peg still on the field is noted with its kind. */
  noteTurn(pegs: readonly Peg[]) {
    for (const p of pegs) {
      if (p.removed || p.lit || p.kind === 'boss') continue;
      const k = p.kind as PegColor;
      (this.seen.get(k) ?? this.seen.set(k, new Set()).get(k)!).add(p.id);
    }
  }

  /** The peg kinds this player lit in full: every peg that had the kind at the start of a turn was lit by this player
   *  while it had it. Green counts as the run always has: the level's green pegs, lit by this player (`s`: their stats). */
  cleared(s: GameStats): PegColor[] {
    const out: PegColor[] = [];
    if (s.greenTotal && s.greens >= s.greenTotal) out.push('green');
    for (const [k, ids] of this.seen) {
      if (k === 'green' || !ids.size) continue;
      const hit = this.hit.get(k);
      if ([...ids].every((id) => hit?.has(id))) out.push(k);
    }
    return out;
  }

  /** Coins from tricks, per label. */
  trickCoins(): { label: string; n: number }[] { return [...this.winCoins].map(([label, n]) => ({ label, n })); }
}
