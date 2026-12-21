// Online duel, in the game: the device whose turn it is plays and reports; the other replays it a moment
// later, step for step (see NetLink in game/rules.ts).
//
// Short network hiccups must not show. Three things see to that:
// - every message carries the shooter's clock (`w`), and the watcher plays by that clock, not by when messages
//   happened to arrive (as RTP does for calls): a message that comes late but within DELAY changes nothing;
// - when nothing new is there, a flying shot goes on by itself: both devices compute the very same flight, only
//   flippers and the wheels wait for the shooter (`mayRun`);
// - a watcher that fell behind catches up at a slightly quicker pace instead of leaping ahead.

import type { Game } from '../game/Game';
import { DT, type NetEvent, type NetLink } from '../game/rules';
import type { Room, NetMsg } from './room';

/** How far (ms) the watcher stays behind the shooter: a message may be this late without being missed. */
const DELAY = 380;
const TICK_MS = 100;
/** the quickest pace while catching up, and the pace when far behind (e.g. back from another tab) */
const CATCH_UP = 1.25, CATCH_UP_FAR = 2, FAR = 3000;
/** nothing to miss while the shooter only aims: far behind, that part is skimmed through */
const CATCH_UP_AIM = 20;
/** the shooter reports every TICK_MS; a longer hole in its clock means its game stood still (tab in the background) */
const STILL = 400;
/** the two clocks are compared by the quickest messages of this last while (ms) */
const CLOCK_WINDOW = 10000;

export class OnlineDuel implements NetLink {
  game!: Game;
  /** what the shooter did, with its clock */
  private queue: { w: number; e: NetEvent }[] = [];
  /** the shooter's steps by its own clock */
  private line: { w: number; s: number }[] = [];
  /** how much later (ms, by this device's clock) each recent message arrived than it was sent */
  private lags: { at: number; d: number }[] = [];
  /** where the watcher is, on the shooter's clock (null: this turn has not begun here yet) */
  private play: number | null = null;
  /** the shot goes on without the shooter's reports: the (fractional) step it is at */
  private free: number | null = null;
  private lastFrame = 0;
  private lastTick = 0;
  private aimGoal: number | null = null;
  private aims: { s: number; a: number }[] = [];

  constructor(private room: Room, readonly mySide: number, readonly rid: string) {}

  get watching() {
    const d = this.game?.duel;
    return !!d && d.turn !== this.mySide;
  }

  /** The shot can go on without news from the shooter: no flippers and no turning wheel (those are the shooter's call),
   *  and the level is not about to be decided. (Another browser's maths may differ in the last digits; a win seen only
   *  here would leave both devices in different games, so that always waits for the shooter.) */
  private mayRun() {
    const g = this.game;
    return g.state === 'shot' && !g.finaleActive && !g.nearlyOver && g.spinHold <= 0 && !g.spinPending && !g.redPending && !g.flipperBodies.length;
  }
  hold() { return this.clearing() || (this.free !== null && !this.mayRun()); }
  /** The turn is over for the shooter, but the hit pegs are still going one by one here: the next turn (the same
   *  player's again, if the other is out of balls) must not begin meanwhile, or its shot would start late. */
  private clearing() {
    const x = this.queue[0];
    return !!x && x.e.t === 'end' && x.e.s <= this.game.step && this.game.clearingBusy;
  }

  target() {
    const g = this.game, L = this.line, now = performance.now();
    const dt = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    if (!L.length || this.clearing()) return g.step;
    const last = L[L.length - 1];
    if (this.free !== null) {
      if (last.s <= g.step) {
        // still no news of what comes next
        if (!this.mayRun()) { this.free = g.step; return g.step; }
        this.free = Math.max(this.free, g.step) + (Math.min(50, dt) / 1000 / DT) * g.timeScale;
        return this.free;
      }
      // the reports have overtaken this device again: go on by the shooter's clock from this very step
      this.play = this.clockAt(Math.max(g.step, Math.min(this.free, last.s)));
      this.free = null;
    }
    const goal = now - Math.min(...this.lags.map((x) => x.d)) - DELAY;
    if (this.play === null) {
      if (goal < L[0].w) return g.step;
      this.play = L[0].w;
    }
    const behind = goal - this.play;
    const aiming = g.state === 'aim';
    const most = behind > FAR ? (aiming ? CATCH_UP_AIM : CATCH_UP_FAR) : CATCH_UP;
    // (a turning wheel keeps its pace, so it is seen to stop)
    const rate = g.spinHold > 0 ? 1 : behind > FAR ? most : 1 + Math.max(-0.2, Math.min(most - 1, behind / 600));
    let play = this.play + dt * rate;
    // skimming through the aiming stops where the shot begins
    const shot = aiming ? this.queue.find((x) => x.e.t === 'shoot') : undefined;
    if (shot && shot.w >= this.play) play = Math.min(play, shot.w);
    while (L.length > 2 && L[1].w <= play) L.shift();
    // the shooter's game stood still: no need to wait as long here
    if (L.length > 1 && behind > 0 && L[1].w - L[0].w > STILL && play >= L[0].w) play = Math.max(play, Math.min(goal, L[1].w - TICK_MS));
    if (play >= last.w) {
      const over = play - last.w;
      play = last.w;
      if (this.mayRun()) { this.play = play; return (this.free = last.s + (over / 1000 / DT) * g.timeScale); }
    }
    this.play = play;
    return this.stepAt(play);
  }

  /** the shooter's step at a moment of its clock, and the other way round */
  private stepAt(w: number) {
    const L = this.line;
    for (let i = L.length - 1; i >= 0; i--) {
      if (L[i].w > w) continue;
      const a = L[i], b = L[i + 1];
      return b ? a.s + ((b.s - a.s) * (w - a.w)) / (b.w - a.w) : a.s;
    }
    return L[0].s;
  }
  private clockAt(s: number) {
    const L = this.line, i = L.findIndex((x) => x.s > s);
    if (i < 0) return L[L.length - 1].w;
    if (i === 0) return L[0].w;
    const a = L[i - 1], b = L[i];
    return a.w + ((b.w - a.w) * (s - a.s)) / (b.s - a.s);
  }

  due(step: number) {
    const g = this.game;
    while (this.aims.length && this.aims[0].s <= step) this.aimGoal = this.aims.shift()!.a;
    while (this.queue.length && this.queue[0].e.s <= step && this.watching) {
      const e = this.queue[0].e;
      if (this.clearing()) return;
      this.queue.shift();
      if (e.t === 'shoot') this.aimGoal = null;
      // where the balls were at a step already played here: nothing to put right any more (a recording still gets it)
      if (e.t === 'ck' && e.s < step) { g.tap?.(e); continue; }
      g.applyRemote(e);
    }
  }

  local(e: NetEvent) {
    this.room.send({ t: 'g', r: this.rid, w: Math.round(performance.now()), e });
    // after handing over the turn, the other device's clock starts afresh
    if (e.t === 'end') { this.line = []; this.lags = []; this.aims = []; this.aimGoal = null; this.play = null; this.free = null; }
  }

  /** A message from the room (only this round's game messages are taken). */
  receive(m: NetMsg) {
    if (m.r !== this.rid) return;
    const now = performance.now(), w = typeof m.w === 'number' && Number.isFinite(m.w) ? m.w : now;
    if (m.t === 'g') {
      const e = m.e as NetEvent;
      this.queue.push({ w, e });
      this.mark(now, w, e.s);
    } else if (m.t === 'tk') {
      const s = m.s as number;
      if (typeof m.a === 'number') this.aims.push({ s, a: m.a });
      this.mark(now, w, s);
    }
  }

  private mark(now: number, w: number, s: number) {
    this.lags.push({ at: now, d: now - w });
    while (now - this.lags[0].at > CLOCK_WINDOW) this.lags.shift();
    const L = this.line, b = L[L.length - 1];
    if (b && (s < b.s || w < b.w)) return;
    if (b && w === b.w) b.s = s; else L.push({ w, s });
  }

  /** Every frame: the shooter sends a heartbeat with its step and aim; the watcher eases the cannon. */
  frame(dt: number) {
    const g = this.game;
    if (!this.watching) {
      const t = performance.now();
      if (t - this.lastTick > TICK_MS && g.state !== 'won' && g.state !== 'lost') {
        this.lastTick = t;
        this.room.send({ t: 'tk', r: this.rid, w: Math.round(t), s: g.step, ...(g.state === 'aim' ? { a: Math.round(g.aimAngle * 1e4) / 1e4 } : {}) });
      }
    } else if (this.aimGoal !== null && g.state === 'aim') {
      g.aimAngle += (this.aimGoal - g.aimAngle) * Math.min(1, dt * 14);
    }
  }
}
