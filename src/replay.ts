// Ghost replays: a finished stage played back exactly as it happened.
//
// The game is deterministic (same stage, seed and rule changes give the same flight for the same shot), so a replay
// only keeps what the player did and when: each shot's aim and moment, flipper presses, the lucky wheel, and a check
// of the results at every shot's end. It plays back through the same path as the online duel's watcher (see NetLink
// in Game.ts), paced by the recorded clock. Sparse ball checkpoints keep a replay on track on another browser, whose
// maths may differ in the last digits.

import { DT, Game, type Digest, type GameState, type NetEvent, type NetLink, type WireKin } from './game/Game';
import { HEROES, type PowerId } from './heroes';
import type { Mods } from './game/mods';
import { BUILD } from './version';

export type ReplayMode = 'adventure' | 'quick' | 'challenge' | 'endless' | 'daily' | 'wild';

export interface ReplayHeader {
  v: 1;
  /** build it was recorded with (another build may play out differently) */
  b: number;
  mode: ReplayMode;
  /** stage id (adventure stages, boss stages 100+) */
  lv: number;
  hero: string;
  seed: number;
  mods: Partial<Mods>;
  /** the stage's starting balls and score when they differ from the stage's own (runs, waves, challenges) */
  balls?: number;
  score?: number;
  carry?: boolean;
  chal?: string;
  /** who played, the title and a line under it (e.g. "Daily · 5 Dec 2026") */
  name: string;
  title: string;
  sub?: string;
  res: { score: number; won: boolean; shots: number };
  at: number;
  /** length in ms */
  dur: number;
}

/** One recorded entry: ms since the previous one, a kind letter and its data. */
type Entry = [number, string, ...unknown[]];
export interface Replay { h: ReplayHeader; m: Entry[] }

// ---------------- compact encoding ----------------
const STATES: GameState[] = ['aim', 'shot', 'clearing', 'fever', 'won', 'lost'];
const POWERS = [...new Set(HEROES.map((h) => h.power))];
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

function bits(n: number, ids: number[]) {
  const b = new Uint8Array(Math.ceil(n / 8));
  for (const i of ids) if (i < n) b[i >> 3] |= 1 << (i & 7);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unbits(s: string) {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const b = Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
  const out: number[] = [];
  b.forEach((x, k) => { for (let j = 0; j < 8; j++) if (x & (1 << j)) out.push(k * 8 + j); });
  return out;
}

function encDigest(g: Game, d: Digest): unknown[] {
  const s = d.solo!;
  const n = g.pegs.length;
  return [s.score, s.balls, s.charges, s.spun ? POWERS.indexOf(s.spun) : -1, s.motes, d.boss ?? -1, STATES.indexOf(d.state), d.fever ? 1 : 0,
    bits(n, d.lit), bits(n, d.removed), bits(n, d.broken), bits(n, d.armor ?? []), Object.values(s.stats)];
}
function decDigest(g: Game, a: unknown[]): Digest {
  const [score, balls, charges, spun, motes, boss, state, fever, lit, removed, broken, armor, stats] = a as [number, number, number, number, number, number, number, number, string, string, string, string, number[]];
  const keys = Object.keys(g.stats);
  const st = Object.fromEntries(keys.map((k, i) => [k, stats[i] ?? 0])) as Game['stats'];
  // (the same key order as Game.digest(): the two are compared as JSON)
  return {
    sides: [], lit: unbits(lit), removed: unbits(removed), broken: unbits(broken), state: STATES[state], fever: !!fever,
    solo: { score, balls, charges, spun: spun >= 0 ? (POWERS[spun] as PowerId) : null, stats: st, motes },
    ...(boss >= 0 ? { boss } : {}), armor: unbits(armor),
  };
}

/** Moving pegs follow their path almost exactly: each value is kept as its tiny difference from the path,
 *  counted in steps of 2^-56 (normally 0, ±1, ±2 …), or in full where that would not give the very same number. */
const ULP = 2 ** 56;
const pathOf = (g: Game, id: number, time: number) => {
  const peg = g.pegs[id], P = Game.pegPose(peg.def, time + DT), P0 = Game.pegPose(peg.def, time);
  return [P.x, P.y, P.a, (P.x - P0.x) / DT, (P.y - P0.y) / DT, (P.a - P0.a) / DT];
};
function encKin(g: Game, w: WireKin): unknown[] {
  const extra: unknown[][] = [];
  for (const row of w.pegs) {
    const pred = pathOf(g, row[0], w.time);
    const vals = pred.map((p, i) => {
      const v = row[i + 1], k = (v - p) * ULP;
      return Number.isInteger(k) && Math.abs(k) < 1e6 && p + k / ULP === v ? k : [v];
    });
    if (vals.some((v) => v !== 0)) extra.push([row[0], ...vals]);
  }
  return [w.time, ...w.bucket, extra];
}
function decKin(g: Game, a: unknown[]): WireKin {
  const [time, bx, by, bvx, bvy, extra] = a as [number, number, number, number, number, unknown[][]];
  const given = new Map(extra.map((r) => [r[0] as number, r.slice(1) as (number | number[])[]]));
  const pegs: number[][] = [];
  for (const peg of g.pegs) {
    if (!peg.def.motion || peg.removed) continue;
    const pred = pathOf(g, peg.id, time), d = given.get(peg.id);
    pegs.push([peg.id, ...pred.map((p, i) => { const v = d?.[i]; return v === undefined ? p : Array.isArray(v) ? v[0] : p + v / ULP; })]);
  }
  return { time, bucket: [bx, by, bvx, bvy], pegs };
}

// ---------------- recording ----------------
const TICK_MS = 250;
/** a ball checkpoint every this many reported ones (they come every 12 steps) */
const CK_EVERY = 5;

/** Records a solo stage while it is played (the game reports through it as if to an online watcher). */
export class ReplayRecorder implements NetLink {
  readonly watching = false;
  game!: Game;
  private m: Entry[] = [];
  private t = 0;
  private lastT = 0;
  private lastTick = -1e9;
  private lastAim = NaN;
  private ckN = 0;
  constructor(private head: Omit<ReplayHeader, 'v' | 'b' | 'res' | 'at' | 'dur'>) {}

  target() { return this.game.step; }
  due() {}
  private push(kind: string, ...data: unknown[]) {
    const ms = Math.round(this.t);
    this.m.push([ms - this.lastT, kind, ...data]);
    this.lastT = ms;
  }
  local(e: NetEvent) {
    const g = this.game;
    switch (e.t) {
      case 'shoot': this.push('s', e.s, e.a, encKin(g, e.st)); this.lastAim = e.a; break;
      case 'flip': this.push('f', e.s, e.h ? 1 : 0); break;
      case 'spin': this.push('p', e.s); break;
      case 'shotEnd': this.push('e', e.s, encDigest(g, e.d)); break;
      case 'end': this.push('n', e.s, encDigest(g, e.d)); break;
      case 'ck': if (this.ckN++ % CK_EVERY === 0) this.push('c', e.s, e.b.map((b) => b.map(r5)), e.f.map(r5)); break;
    }
  }
  /** Every frame the game runs (not while paused): the clock, a heartbeat and the aim while it moves. */
  frame(dt: number) {
    const g = this.game;
    this.t += dt * 1000;
    const aimMoved = g.state === 'aim' && Math.abs(g.aimAngle - this.lastAim) > 0.002;
    if (this.t - this.lastTick >= TICK_MS || (aimMoved && this.t - this.lastTick >= 60)) {
      this.lastTick = this.t;
      if (g.state === 'aim') { this.lastAim = g.aimAngle; this.push('t', g.step, Math.round(g.aimAngle * 1e4) / 1e4); }
      else this.push('t', g.step);
    }
  }
  /** The finished replay (at the end of the stage). */
  finish(res: ReplayHeader['res']): Replay {
    this.push('t', this.game.step);
    return { h: { v: 1, b: BUILD, ...this.head, res, at: Date.now(), dur: Math.round(this.t) }, m: this.m };
  }
}

// ---------------- playback ----------------
type Ev = NetEvent;
/** Plays a replay back (the game watches it like an online watcher). */
export class ReplayPlayer implements NetLink {
  game!: Game;
  /** playback speed */
  speed = 1;
  private clock = 0;
  private marks: { at: number; s: number }[] = [];
  private events: Ev[] = [];
  private aims: { s: number; a: number }[] = [];
  private mi = 0;
  private ready = false;
  private aimGoal: number | null = null;
  constructor(readonly replay: Replay) {}

  get watching() { return true; }
  get duration() { return this.replay.h.dur; }
  get time() { return this.clock; }
  /** everything recorded has been played */
  get over() { return this.ready && this.clock >= this.duration && !this.events.length; }

  private prepare() {
    if (this.ready) return;
    this.ready = true;
    const g = this.game;
    let at = 0;
    for (const [d, kind, ...a] of this.replay.m) {
      at += d;
      const s = a[0] as number;
      this.marks.push({ at, s });
      switch (kind) {
        case 's': this.events.push({ t: 'shoot', s, a: a[1] as number, st: decKin(g, a[2] as unknown[]) }); break;
        case 'f': this.events.push({ t: 'flip', s, h: !!a[1] }); break;
        case 'p': this.events.push({ t: 'spin', s }); break;
        case 'e': this.events.push({ t: 'shotEnd', s, d: decDigest(g, a[1] as unknown[]) }); break;
        case 'n': this.events.push({ t: 'end', s, d: decDigest(g, a[1] as unknown[]) }); break;
        case 'c': this.events.push({ t: 'ck', s, b: a[1] as number[][], f: a[2] as number[] }); break;
        case 't': if (typeof a[1] === 'number') this.aims.push({ s, a: a[1] }); break;
      }
    }
    // marks are in recording order and steps never go back
    for (let i = 1; i < this.marks.length; i++) if (this.marks[i].s < this.marks[i - 1].s) this.marks[i].s = this.marks[i - 1].s;
  }

  target() {
    this.prepare();
    const M = this.marks, t = this.clock;
    if (!M.length) return this.game.step;
    while (this.mi < M.length - 2 && M[this.mi + 1].at <= t) this.mi++;
    const a = M[this.mi], b = M[Math.min(M.length - 1, this.mi + 1)];
    if (t <= a.at) return a.s;
    if (t >= b.at) return b.s;
    return a.s + ((b.s - a.s) * (t - a.at)) / Math.max(1, b.at - a.at);
  }
  due(step: number) {
    this.prepare();
    while (this.aims.length && this.aims[0].s <= step) this.aimGoal = this.aims.shift()!.a;
    while (this.events.length && this.events[0].s <= step) {
      const e = this.events.shift()!;
      if (e.t === 'shoot') this.aimGoal = null;
      this.game.applyRemote(e);
    }
  }
  local() {}
  frame(dt: number) {
    this.clock += dt * 1000;
    const g = this.game;
    if (this.aimGoal !== null && g.state === 'aim') g.aimAngle += (this.aimGoal - g.aimAngle) * Math.min(1, dt * 14);
  }
}

// ---------------- packing, storage, links ----------------
const b64u = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (s: string) => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
};
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
/** A replay as a short text: deflated JSON in base64url ("z…"), or plain where the browser cannot deflate ("j…"). */
export async function packReplay(r: Replay) {
  const raw = new TextEncoder().encode(JSON.stringify(r));
  if (typeof CompressionStream === 'function') return 'z' + b64u(await pipe(raw, new CompressionStream('deflate-raw')));
  return 'j' + b64u(raw);
}
export async function unpackReplay(s: string): Promise<Replay | null> {
  try {
    const raw = s[0] === 'z' ? await pipe(unb64u(s.slice(1)), new DecompressionStream('deflate-raw')) : unb64u(s.slice(1));
    const r = JSON.parse(new TextDecoder().decode(raw)) as Replay;
    return r?.h?.v === 1 && Array.isArray(r.m) ? r : null;
  } catch {
    return null;
  }
}

export interface StoredReplay { id: string; h: ReplayHeader; d: string; saved: boolean }
const KEY = 'glowpeg.nc.replays.v1';
/** recent replays kept automatically; saved ones stay until deleted */
const RECENT_MAX = 8, SAVED_MAX = 40;

export function listReplays(): StoredReplay[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeReplays(list: StoredReplay[]) {
  // the oldest recent ones give way first if storage is full
  for (let k = 0; k < 20; k++) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch {
      const i = list.map((r) => !r.saved).lastIndexOf(true);
      if (i < 0) return false;
      list.splice(i, 1);
    }
  }
  return false;
}
/** Keep a finished replay among the recent ones (newest first); returns its id. */
export async function keepReplay(r: Replay) {
  const list = listReplays();
  const id = `${r.h.at.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  list.unshift({ id, h: r.h, d: await packReplay(r), saved: false });
  let recent = 0;
  const out = list.filter((x) => x.saved || ++recent <= RECENT_MAX);
  writeReplays(out);
  return id;
}
export function saveReplay(id: string) {
  const list = listReplays(), r = list.find((x) => x.id === id);
  if (!r) return false;
  if (!r.saved && list.filter((x) => x.saved).length >= SAVED_MAX) return false;
  r.saved = true;
  return writeReplays(list);
}
export function deleteReplay(id: string) {
  writeReplays(listReplays().filter((x) => x.id !== id));
}
export function getReplay(id: string) {
  return listReplays().find((x) => x.id === id) ?? null;
}
/** Add a replay that came in through a link (as saved), unless it is already here. */
export function importReplay(r: Replay, d: string) {
  const list = listReplays();
  const same = list.find((x) => x.d === d);
  if (same) return same.id;
  const id = `${r.h.at.toString(36)}i${Math.floor(Math.random() * 1296).toString(36)}`;
  list.unshift({ id, h: r.h, d, saved: true });
  writeReplays(list);
  return id;
}

export const replayLink = (d: string) => `${location.origin}${location.pathname}#replay=${d}`;

/** A replay link the page was opened with (kept until the menu can show it). */
export function takeReplayHash() {
  const m = location.hash.match(/^#replay=([zj][A-Za-z0-9_-]+)$/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return m[1];
}
