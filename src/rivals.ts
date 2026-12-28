// Rivals: heroes played by the computer. A rival plans a shot by playing a number of possible shots through on copies
// of the game (same physics, so a planned shot flies as planned) and takes the one it likes best. How many shots it
// thinks through is its strength; what it likes (its taste) is its character. The two do not depend on each other.
// It never foresees luck: coin tosses, random powers and the wheel roll other dice in its copies than in the game.

import { Game } from './game/Game';
import { FIELD_W } from './levels';
import { BALL_R, DT, mulberry32, type GameEvents, type WireKin } from './game/rules';

/** What a shot can bring that a rival may have a taste for (counts of one shot; `air` in seconds). */
export interface Feats {
  orange: number; longShot: number; bankShot: number; rush: number; whirl: number; purple: number; green: number; peg: number; bucket: number;
  /** pegs that stood alone, with no other peg close by */
  loner: number;
  /** how long the balls stayed in play */
  air: number;
  /** flips of the Tide Paddles */
  flip: number;
}
/** What a rival likes: points on top of what a shot really brings, per count of each feature. */
export interface Taste {
  likes: Partial<Feats>;
  /** the longest it waits for the right moment (seconds) */
  patience: number;
}
export interface RivalStyle { title: string; taste: Taste }

/** Every hero's character (points of a duel, where a good shot brings some thousands). */
export const RIVAL_STYLES: Record<string, RivalStyle> = {
  thistle: { title: 'The Stargazer', taste: { likes: { longShot: 7000 }, patience: 3 } },
  lumi: { title: 'The Dancer', taste: { likes: { air: 350, whirl: 1500 }, patience: 1.5 } },
  ember: { title: 'The Firebrand', taste: { likes: { rush: 8000 }, patience: 0.6 } },
  grumble: { title: 'The Wrecker', taste: { likes: { peg: 250 }, patience: 1 } },
  bog: { title: 'The Angler', taste: { likes: { bucket: 1500 }, patience: 3.5 } },
  mossbeard: { title: 'The Gardener', taste: { likes: { loner: 700 }, patience: 3 } },
  starmane: { title: 'The Jewel Hunter', taste: { likes: { purple: 2500 }, patience: 2 } },
  fennick: { title: 'The Marksman', taste: { likes: { bankShot: 1800 }, patience: 2 } },
  nyx: { title: 'The Thief', taste: { likes: { orange: 700 }, patience: 1.5 } },
  brine: { title: 'The Helmsman', taste: { likes: { green: 2000, flip: 350 }, patience: 2 } },
  roxy: { title: 'The Gambler', taste: { likes: { green: 8000, bucket: -1500 }, patience: 1 } },
};
export const NEUTRAL: Taste = { likes: {}, patience: 2 };

/** One planned shot: the aim, the physics step of the game it leaves at, and how early each flip of the paddles comes (seconds
 *  before the ball arrives; negative: let the ball roll). */
export interface Plan { angle: number; step: number; leads: number[]; value: number; score: number; feats?: Feats }

const SILENT = new Proxy({}, { get: () => () => {} }) as unknown as GameEvents;
const AIM = 1.6;

/** The Tide Paddles: flips as a falling ball is about to reach a paddle. Runs before every physics step. */
export class Paddler {
  private n = 0;
  private until = 0;
  constructor(private g: Game, private leads: readonly number[]) {}
  get flips() { return this.n; }
  step() {
    const g = this.g;
    if (g.state !== 'shot' || !g.flipperBodies.length) { if (g.flipHeld) g.setFlip(false); return; }
    if (g.flipHeld) { if (g.step >= this.until) { g.setFlip(false); this.until = g.step + 14; } return; }
    if (g.step < this.until || g.flipsLeft <= 0) return;
    const F = g.flip;
    for (const b of g.balls) {
      const p = b.body.getPosition(), v = b.body.getLinearVelocity();
      const d = p.x < FIELD_W / 2 ? p.x - F.px : FIELD_W - F.px - p.x;
      if (d > F.len + 0.2) continue;
      const top = F.py + Math.sin(F.rest) * d + F.r0 + (F.r1 - F.r0) * (d / F.len) + BALL_R;
      const lead = this.leads[this.n % this.leads.length];
      if (p.y < top - 0.5) continue;
      // falling: `lead` seconds before it lands; rolling along the paddle: near the tip
      const falling = v.y < -1.5 && (p.y - top) / -v.y < Math.abs(lead);
      const rolling = p.y - top < 0.12 && Math.abs(v.y) <= 1.5 && d > F.len * 0.55;
      if (!falling && !rolling) continue;
      this.n++;
      if (lead < 0) { this.until = g.step + 30; return; }
      g.setFlip(true);
      this.until = g.step + 22;
      return;
    }
  }
}

/** A copy of a game to try a shot on. `dice`: its own luck. */
export function copyGame(g: Game, dice: number): Game {
  const c = new Game(g.level, g.hero.id, SILENT, undefined, g.seed, g.mods);
  c.settingsSlowMo = false;
  g.pegs.forEach((p, i) => {
    const q = c.pegs[i];
    q.kind = p.kind; q.lit = p.lit; q.shield = p.shield; q.shielded = p.shielded; q.removed = p.removed; q.partner = p.partner;
    q.x = p.x; q.y = p.y; q.angle = p.angle;
  });
  c.orangeTotal = g.orangeTotal; c.shotIndex = g.shotIndex; c.time = g.time; c.bucketX = c.bucketPrevX = g.bucketX;
  if (g.duel) {
    const sides = g.duelSides.map((s) => ({ ...s, stats: { ...s.stats } }));
    c.startDuel([sides[0].heroId, sides[1].heroId], 0, g.duel.turn);
    c.duel!.sides = sides;
    c.loadSide(g.duel.turn);
  } else {
    c.score = g.score; c.ballsLeft = g.ballsLeft; c.powerCharges = g.powerCharges; c.spunPower = g.spunPower;
    c.spunChain = g.spunChain.map((x) => ({ ...x })); c.stats = { ...g.stats };
  }
  // the bucket and the moving pegs exactly where they are now
  const ws = c.buildWorld(g.captureState(), g.lilyActive, g.flipperBodies.length > 0);
  c.world = ws.world; c.bucketBody = ws.bucket;
  c.adoptWorld(ws);
  c.rng = mulberry32(dice);
  return c;
}

/** What a ball in hand is worth at the end of a shot, and an orange peg on the way to a higher multiplier. */
export interface Worth { ball: number; orange: number }
export const DUEL_WORTH: Worth = { ball: 2500, orange: 350 };
export const SOLO_WORTH: Worth = { ball: 15000, orange: 1500 };

/** Plays one shot through on a copy and says how much the rival likes the result. */
export function tryShot(g: Game, p: Plan, at: WireKin, taste: Taste, worth: Worth, dice: number): number {
  const c = copyGame(g, dice), was = { ...c.stats }, score = c.score, charges = c.powerCharges, balls = c.ballsLeft;
  const pad = new Paddler(c, p.leads);
  c.pilot = () => pad.step();
  c.shoot({ a: p.angle, st: at });
  for (let n = 0; (c.state === 'shot' || c.state === 'finale') && n < 800; n++) c.update(0.05);
  const s = c.stats, d = (k: keyof typeof was) => s[k] - was[k];
  p.score = c.score - score;
  let v = p.score + d('orange') * worth.orange + Math.max(0, c.powerCharges - charges) * worth.ball * 0.5;
  if (c.finaleActive && c.duel) {
    // the round is over: balls in hand are worth nothing any more, and neither are the other player's
    v += (c.duel.sides[1 - c.duel.turn].balls - balls) * worth.ball * ballShare(g);
  } else if (c.finaleActive) v += c.state === 'won' ? c.ballBonusLeft * Game.BALL_BONUS - balls * worth.ball + 60000 : 0;
  else v += (c.ballsLeft - balls) * worth.ball * (c.duel ? ballShare(c) : 1);
  const lit = c.pegs.filter((q, i) => q.lit && !g.pegs[i].lit && !g.pegs[i].removed);
  const alone = (q: { x: number; y: number }) => g.pegs.filter((o) => !o.removed && !o.lit && Math.hypot(o.x - q.x, o.y - q.y) < 1.3).length <= 1;
  p.feats = {
    orange: d('orange'), longShot: d('longShots'), bankShot: d('bankShots'), rush: d('rushes'), whirl: d('whirls'), purple: d('purple'), green: d('greens'),
    peg: d('pegsHit'), bucket: d('bucket'), loner: c.finaleActive ? 0 : lit.filter((q) => alone(g.pegs[q.id])).length, air: c.time - at.time, flip: pad.flips,
  };
  for (const [k, n] of Object.entries(taste.likes)) v += p.feats[k as keyof Feats] * n;
  return v;
}

/** Duel: how much a ball is still worth: less once few orange pegs are left (else both would only fish for free balls
 *  over an empty field and the round would never end). */
const ballShare = (g: Game) => Math.min(1, g.orangeLeft / (0.4 * g.orangeTotal));

/** Thinks `shots` shots through, one per step of the generator, so the work can be spread over frames while the game goes
 *  on: no shot leaves sooner than `lead` seconds after the start (a plan ready too late is still shot, but flies differently). */
export function* think(g: Game, shots: number, taste: Taste, rnd: () => number, worth = g.duel ? DUEL_WORTH : SOLO_WORTH, lead0 = 0.5): Generator<void, Plan> {
  // the moments it could shoot at, seen on a copy that just lets time pass
  const idle = copyGame(g, 1), moments: { step: number; at: WireKin }[] = [], now = g.step;
  const step = Math.round(0.15 / DT), first = Math.round(lead0 / DT), last = Math.round((lead0 + taste.patience) / DT);
  let n = 0;
  idle.pilot = () => { if (n >= first && n <= last && (n - first) % step === 0) moments.push({ step: now + n, at: idle.toWire(idle.captureState()) }); n++; };
  while (n <= last) idle.update(0.05);
  yield;
  const paddles = g.shotFlippers(), lead = () => (rnd() < 0.12 ? -0.05 : 0.01 + rnd() * 0.1);
  let best: Plan | null = null, bestAt = moments[0];
  for (let i = 0; i < shots; i++) {
    let p: Plan, m = moments[Math.floor(rnd() * moments.length)];
    if (paddles && best && i >= shots / 3) {
      // the best shot so far again, with other flips from one of them on (up to there it flies the same)
      const k = Math.floor(rnd() * 5);
      p = { ...best, leads: best.leads.map((x, j) => (j < k ? x : lead())) };
      m = bestAt;
    } else p = { angle: -AIM + (2 * AIM * (i + rnd())) / (paddles ? Math.ceil(shots / 3) : shots), step: m.step, leads: [lead(), lead(), lead(), lead(), lead()], value: 0, score: 0 };
    p.value = tryShot(g, p, m.at, taste, worth, Math.floor(rnd() * 1e9));
    if (!best || p.value > best.value) { best = p; bestAt = m; }
    yield;
  }
  return best!;
}

/** Plays a plan in the real game, to the step. */
export function play(g: Game, p: Plan) {
  const pad = new Paddler(g, p.leads);
  let shot = false;
  g.pilot = () => {
    if (!shot) {
      if (g.step < p.step) return;
      shot = true;
      g.aimAngle = p.angle;
      g.trajCache = null; // from this very moment, not from the last aim preview
      g.shoot();
    }
    pad.step();
  };
}
