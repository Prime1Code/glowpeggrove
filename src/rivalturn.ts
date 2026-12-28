// The computer's turns in a game on screen: it thinks a little in every frame (src/rivals.ts), turns the cannon to the
// shot it likes best so far and fires at the moment it planned. The GameView asks it before every step of the game.

import type { Game } from './game/Game';
import { DT, mulberry32 } from './game/rules';
import { play, tasteOf, think, type Plan } from './rivals';

/** The computer's seat in a duel or co-op fight: which side it plays and how many shots it thinks through. */
export interface RivalSeat { side: number; shots: number }

/** time for thinking per frame (ms): the picture has to stay smooth */
const BUDGET = 6;
/** the soonest a shot leaves after the turn began (seconds): the player reads whose turn it is */
const LEAD_MIN = 1.4, LEAD_MAX = 8;
/** how fast the computer's turns are shown (1, 2 or 4 times); kept while the game is open */
let speed = 1;

export class RivalTurn {
  private thought: Generator<void, Plan> | null = null;
  private plan: Plan | null = null;
  private best: Plan | null = null;
  /** the shot it is thinking about (Game.shotIndex), -1: none */
  private shot = -1;
  private began = 0;
  /** seconds of game time it gives itself, learned from the turns before (a slow device needs more) */
  private lead: number;
  private cut = false;
  constructor(private g: Game, private seat: RivalSeat) { this.lead = Math.max(LEAD_MIN, 0.6 + seat.shots * 0.1); }

  /** it is the computer's turn (its shot and the clearing after it included) */
  get on() { return this.g.duel?.turn === this.seat.side && this.g.state !== 'won' && this.g.state !== 'lost'; }
  get thinking() { return this.on && this.g.state === 'aim'; }
  static get speed() { return speed; }
  static faster() { speed = speed >= 4 ? 1 : speed * 2; return speed; }
  /** how many steps of the game this frame shows: thinking needs its real time, the rest can go faster */
  get pace() { return this.on && !(this.thinking && !this.plan) ? speed : 1; }

  /** Before the game's step: `dt` seconds have passed. */
  frame(dt: number) {
    const g = this.g;
    if (!this.on) { if (this.shot >= 0) this.drop(); return; }
    if (g.state !== 'aim') return;
    if (this.shot !== g.shotIndex) this.begin();
    try {
      if (this.thought) {
        const t0 = performance.now();
        do {
          const x = this.thought.next();
          if (x.done) { this.ready(x.value); break; }
        } while (performance.now() - t0 < BUDGET);
      }
    } catch (e) {
      // the player must never wait for a computer that has lost its thread: it fires somewhere instead
      console.warn('the computer could not think this shot through', e);
      this.thought = null;
      this.ready(this.best ?? { angle: (Math.random() - 0.5) * 2, step: g.step, leads: [0.05], value: 0, score: 0 });
    }
    const to = this.plan ?? this.best;
    if (to) g.aimAngle += (to.angle - g.aimAngle) * Math.min(1, dt * 7);
  }
  private begin() {
    const g = this.g;
    this.drop();
    this.shot = g.shotIndex; this.began = g.step; this.cut = false;
    const end = g.step + this.lead / DT - 6;
    this.thought = think(g, this.seat.shots, tasteOf(g.hero.id), mulberry32(Math.floor(Math.random() * 1e9)), undefined, this.lead, {
      best: (p) => { this.best = p; },
      stop: () => (this.cut = g.step >= end),
    });
  }
  private ready(p: Plan) {
    this.thought = null;
    this.plan = p;
    // the next turn: a third more time than this one took; more still if time ran out
    const took = (this.g.step - this.began) * DT;
    this.lead = Math.min(LEAD_MAX, Math.max(LEAD_MIN, this.cut ? this.lead * 1.5 : took * 1.35));
    play(this.g, p);
  }
  private drop() {
    this.thought = null; this.plan = null; this.best = null; this.shot = -1;
    this.g.pilot = null;
  }
}
