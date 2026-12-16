// Rewards inside a level (Mods.rewards): a bucket catch, a lit peg, a trick or the last ball gives power charges,
// points, coins or ball clones. One LevelRewards per player: in a duel or co-op each side keeps its own counts, as it
// keeps its own rules. It also notes which peg kinds the player lit in full (the run's "colour cleared" rewards).

import { CHARGED_POWERS, type Ball, type GameStats, type Peg } from './rules';
import type { PegColor, RewardRule, TrickId } from './mods';
import type { Game } from './Game';

/** where a reward's text pops up, and in which colour */
const CLONE_COLOR = '#ffe6a0', LAST_BALL_COLOR = '#fff3b0', CHARGE_COLOR = '#9fe8ff', COIN_COLOR = '#ffd76a', POINTS_COLOR = '#ffe066';

/** What a player's level rewards leave for after the level: coins from tricks (paid if it is won), the peg kinds lit
 *  in full. */
export interface LevelPayout { trickCoins: { label: string; n: number }[]; cleared: PegColor[] }

export class LevelRewards {
  /** per rule: how often it went off in this level, and the lit pegs it counted in this shot (rules with `at`) */
  private times: number[] = [];
  private shotCount: number[] = [];
  /** coins from tricks, paid only if the level is won: per label */
  readonly winCoins = new Map<string, number>();
  /** coins from rules for a gold peg's own popup (it shows them together with the peg's coins) */
  private goldExtra = 0;
  /** per peg kind: the pegs that had it at the start of a turn, and those this player lit while they had it */
  private seen = new Map<PegColor, Set<number>>();
  private hit = new Map<PegColor, Set<number>>();

  constructor(private readonly g: Game) {}

  private get rules(): RewardRule[] { return this.g.mods.rewards; }

  /** A new shot: the `at` counts start again. */
  newShot() { this.shotCount = []; }

  /** Rule i may go off (its power, the Grand Finale, its count per level); `go` counts it as gone off. */
  private open(r: RewardRule, i: number) {
    if (r.power && r.power !== this.g.hero.power) return false;
    if (r.finale === false && this.g.finaleActive) return false;
    return !(r.perLevel && (this.times[i] ?? 0) >= r.perLevel);
  }
  private go(i: number) { this.times[i] = (this.times[i] ?? 0) + 1; }

  /** A peg is lit (`ball`: the ball that lit it, null for a power; `chained`: lit by a power or another peg). The last
   *  ball's rules first, then the lit peg's, in the order of the rules. */
  onPeg(peg: Peg, ball: Ball | null, chained: boolean) {
    const g = this.g, list = this.rules;
    (this.hit.get(peg.kind as PegColor) ?? this.hit.set(peg.kind as PegColor, new Set()).get(peg.kind as PegColor)!).add(peg.id);
    if (!list.length) return;
    // the last ball: the player's own (no clone), on the first peg it lights itself
    if (ball && !ball.clone && !chained && g.ballsLeft === 0) list.forEach((r, i) => {
      if (r.when !== 'lastBall' || !this.open(r, i)) return;
      this.go(i);
      this.give(r, peg.x, peg.y, peg, ball, LAST_BALL_COLOR);
    });
    list.forEach((r, i) => {
      if (r.when !== 'peg' || (r.color && r.color !== 'any' && r.color !== peg.kind) || !this.open(r, i)) return;
      if (r.at) { this.shotCount[i] = (this.shotCount[i] ?? 0) + 1; if (this.shotCount[i] !== r.at) return; }
      if (r.n <= 0) return;
      this.go(i);
      this.give(r, peg.x, peg.y, peg, ball, CLONE_COLOR);
    });
  }

  /** A trick (Orange Rush and Whirlwind: the step reached, from 1), on the peg that made it. */
  onTrick(trick: TrickId, step: number, peg: Peg, ball: Ball | null) {
    this.rules.forEach((r, i) => {
      if (r.when !== 'trick' || (r.trick && r.trick !== 'any' && r.trick !== trick) || (r.step && step < r.step) || !this.open(r, i)) return;
      this.go(i);
      this.give(r, peg.x, peg.y, peg, ball, CLONE_COLOR);
    });
  }

  /** A bucket catch at (x, y). */
  onBucket(x: number, y: number) {
    this.rules.forEach((r, i) => {
      if (r.when !== 'bucket' || !this.open(r, i)) return;
      this.go(i);
      this.give(r, x, y + 0.1, null, null, CLONE_COLOR);
    });
  }

  /** What a rule gives. Coins from a trick wait for the level's end (paid only if it is won); coins on a gold peg go
   *  into that peg's own popup. */
  private give(r: RewardRule, x: number, y: number, peg: Peg | null, ball: Ball | null, cloneColor: string) {
    const g = this.g, n = r.n;
    switch (r.give) {
      case 'charges':
        // Roxy: a power charge is a spin of the wheel of fortune (several spins one after the other)
        if (g.hero.power === 'luckyspin') {
          if (n > 0) { g.luckySpins({ x, y }, ball, n); g.ev.popup(r.label ?? `+${n} spin${n === 1 ? '' : 's'}`, x, y + 1.5, CHARGE_COLOR, true); }
        } else if (CHARGED_POWERS.includes(g.chargePower)) {
          g.powerCharges += n;
          g.ev.popup(r.label ?? `+${n} charge${n === 1 ? '' : 's'}`, x, y + 1.5, CHARGE_COLOR, true);
        } else if (r.instant === 'points' && r.points) g.addScore(r.points);
        break;
      case 'points':
        g.addScore(n);
        if (r.label) g.ev.popup(r.label, x, y + 1.5, POINTS_COLOR, true);
        break;
      case 'coins':
        if (r.when === 'trick') { const k = r.label ?? 'Tricks'; this.winCoins.set(k, (this.winCoins.get(k) ?? 0) + n); break; }
        if (peg?.kind === 'gold') { this.goldExtra += n; break; }
        g.coins += n;
        g.ev.popup(r.label ?? `+${n} coin${n === 1 ? '' : 's'}`, x, y + 0.8, COIN_COLOR, true);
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
