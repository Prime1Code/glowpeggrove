// Online duel, in the game: the device whose turn it is plays and reports; the other replays it a moment
// later, step for step (see NetLink in game/rules.ts).

import type { Game } from '../game/Game';
import type { NetEvent, NetLink } from '../game/rules';
import type { Room, NetMsg } from './room';

/** How far (ms) the watcher stays behind the shooter: enough to ride out a little network jitter. */
const DELAY = 380;
const TICK_MS = 100;

export class OnlineDuel implements NetLink {
  game!: Game;
  private queue: NetEvent[] = [];
  /** when the shooter's steps arrived here: the watcher's clock */
  private line: { at: number; s: number }[] = [];
  private lastTick = 0;
  private aimGoal: number | null = null;
  private aims: { s: number; a: number }[] = [];

  constructor(private room: Room, readonly mySide: number, readonly rid: string) {}

  get watching() {
    const d = this.game?.duel;
    return !!d && d.turn !== this.mySide;
  }

  target() {
    const L = this.line, t = performance.now() - DELAY;
    if (!L.length || t < L[0].at) return this.game.step;
    for (let i = L.length - 1; i > 0; i--) {
      const a = L[i - 1], b = L[i];
      if (t >= a.at) return t >= b.at ? b.s : a.s + ((b.s - a.s) * (t - a.at)) / Math.max(1, b.at - a.at);
    }
    return L[0].s;
  }

  due(step: number) {
    while (this.aims.length && this.aims[0].s <= step) this.aimGoal = this.aims.shift()!.a;
    while (this.queue.length && this.queue[0].s <= step && this.watching) {
      const e = this.queue.shift()!;
      if (e.t === 'shoot') this.aimGoal = null;
      this.game.applyRemote(e);
    }
  }

  local(e: NetEvent) {
    this.room.send({ t: 'g', r: this.rid, e });
    // after handing over the turn, the other device's clock starts afresh
    if (e.t === 'end') { this.line = []; this.aims = []; this.aimGoal = null; }
  }

  /** A message from the room (only this round's game messages are taken). */
  receive(m: NetMsg) {
    if (m.r !== this.rid) return;
    const now = performance.now();
    if (m.t === 'g') {
      const e = m.e as NetEvent;
      this.queue.push(e);
      this.mark(now, e.s);
    } else if (m.t === 'tk') {
      const s = m.s as number;
      if (typeof m.a === 'number') this.aims.push({ s, a: m.a });
      this.mark(now, s);
    }
  }

  private mark(at: number, s: number) {
    const L = this.line;
    if (L.length && s < L[L.length - 1].s) return;
    L.push({ at, s });
    while (L.length > 2 && performance.now() - L[1].at > 6000) L.shift(); // the last few seconds are enough
  }

  /** Every frame: the shooter sends a heartbeat with its step and aim; the watcher eases the cannon. */
  frame(dt: number) {
    const g = this.game;
    if (!this.watching) {
      const t = performance.now();
      if (t - this.lastTick > TICK_MS && g.state !== 'won' && g.state !== 'lost') {
        this.lastTick = t;
        this.room.send({ t: 'tk', r: this.rid, s: g.step, ...(g.state === 'aim' ? { a: Math.round(g.aimAngle * 1e4) / 1e4 } : {}) });
      }
    } else if (this.aimGoal !== null && g.state === 'aim') {
      g.aimAngle += (this.aimGoal - g.aimAngle) * Math.min(1, dt * 14);
    }
  }
}
