// Replays: a finished level played back exactly as it happened.
//
// The game is deterministic (same level, seed and rule changes give the same flight for the same shot), so a replay
// only keeps what the player did and when: each shot's aim and moment, flipper presses, the lucky wheel, and a check
// of the results at every shot's end. It plays back through the same path as the online duel's watcher (see NetLink
// in game/rules.ts), paced by the recorded clock. Sparse ball checkpoints keep a replay on track on another browser, whose
// maths may differ in the last digits.

import { Game } from './game/Game';
import { pegPose } from './game/field';
import { DT, type Digest, type GameState, type GameStats, type NetEvent, type NetLink, type WireKin } from './game/rules';
import { HEROES, type PowerId } from './heroes';
import type { CloneDirection, Mods, PegColor, RewardRule } from './game/mods';
import { BUILD } from './version';
import { b64url, unb64url } from './base64url';
import { readKey, writeKey } from './storage';
import { pageUrl } from './desktop';
import type { PlayMode } from './progress';

export type ReplayMode = PlayMode;

/** One player of a replay: the name shown in the game, the hero, the final score and statistics. */
export interface ReplaySide { name: string; hero: string; score: number; stats?: Partial<GameStats> }

export interface ReplayHeader {
  v: 2;
  /** build it was recorded with (another build may play out differently) */
  b: number;
  mode: ReplayMode;
  /** level id (Hero Trail levels 0+, boss levels 100+, co-op maps 200+) */
  stage: number;
  /** co-op: the mastery tier of the map; duel: that of a Rival Trail match (the rival's extra ball) */
  mastery?: number;
  /** Daily Challenge: its date (YYYY-MM-DD) */
  day?: string;
  /** Duel: the round, and the player who shot first */
  round?: number;
  first?: number;
  seed: number;
  mods: Partial<Mods>;
  /** the level's starting balls (Duel and Co-op: each player's) and score when they differ from the level's own */
  balls?: number;
  score?: number;
  carry?: boolean;
  chal?: string;
  /** who played (one player, or two in Duel and Co-op) */
  players: ReplaySide[];
  /** the title and a line under it (e.g. "Daily · 5 Dec 2026") */
  title: string;
  sub?: string;
  /** the result: the score (Co-op and Duel: both players' together), whether the level was won, balls shot */
  res: { score: number; won: boolean; shots: number };
  at: number;
  /** length in ms */
  dur: number;
}
/** Replays recorded before version 99 had one player (`name`, `hero`) and are read as such. */
type ReplayHeaderV1 = Omit<ReplayHeader, 'v' | 'players'> & { v: 1; name: string; hero: string };
function upgradeHeader(h: ReplayHeader | ReplayHeaderV1): ReplayHeader {
  // older names: the Adventure is the Hero Trail since version 124; the level was 'lv' and a Grand Finale bowl 'bin' before 126
  if ((h.mode as string) === 'adventure') h = { ...h, mode: 'herotrail' };
  const old = h as unknown as Rec;
  if ('lv' in old) { const { lv, ...rest } = old; h = { ...rest, stage: lv } as unknown as typeof h; }
  if (h.v === 2) return h.players.some((p) => p.stats && 'bin' in p.stats) ? { ...h, players: h.players.map((p) => ({ ...p, stats: statsNow(p.stats) as ReplaySide['stats'] })) } : h;
  const { name, hero, ...rest } = h;
  return { ...rest, v: 2, players: [{ name, hero, score: h.res.score }] };
}
/** Whether a replay has two players taking turns (Duel, Co-op). */
export const isTwoPlayer = (h: ReplayHeader) => h.mode === 'duel' || h.mode === 'coop';

/** One recorded entry: ms since the previous one, a kind letter and its data. */
type Entry = [number, string, ...unknown[]];
export interface Replay { h: ReplayHeader; m: Entry[] }

// ---------------- compact encoding ----------------
const STATES: GameState[] = ['aim', 'shot', 'clearing', 'finale', 'won', 'lost'];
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

/** A digest with its peg lists as bit sets (the lists are in peg order, so nothing is lost). */
const BIT_LISTS = ['lit', 'removed', 'broken', 'shielded', 'gr', 'orange'] as const;
function encDigest(g: Game, d: Digest): unknown {
  const n = g.pegs.length, o: Record<string, unknown> = { ...d };
  for (const k of BIT_LISTS) if (d[k]) o[k] = bits(n, d[k]!);
  return o;
}
function decDigest(g: Game, a: unknown): Digest {
  if (Array.isArray(a)) return decDigestV1(g, a);
  const o: Record<string, unknown> = { ...(a as Record<string, unknown>) };
  for (const k of [...BIT_LISTS, 'armor']) if (typeof o[k] === 'string') o[k] = unbits(o[k] as string);
  return renameOld(o) as unknown as Digest;
}
// Digests of older replays use the code's earlier names: coins were 'motes', a shielded peg list was 'armor' and a
// game's Grand Finale bowl was 'bin' (stats). They are renamed in place, so the key order (compared as JSON) stays the same.
type Rec = Record<string, unknown>;
const renameKeys = (o: Rec, names: Record<string, string>): Rec => Object.fromEntries(Object.entries(o).map(([k, v]) => [names[k] ?? k, v]));
const statsNow = (s: unknown) => (s && typeof s === 'object' ? renameKeys(s as Rec, { bin: 'bowl' }) : s);
function renameOld(o: Rec): Rec {
  const d = renameKeys(o, { armor: 'shielded' });
  if (d.solo && typeof d.solo === 'object') { const so = renameKeys(d.solo as Rec, { motes: 'coins' }); so.stats = statsNow(so.stats); d.solo = so; }
  if (Array.isArray(d.sides)) d.sides = d.sides.map((s: Rec) => ({ ...s, stats: statsNow(s.stats) }));
  return d;
}
/** Replays from before version 99 (solo only) kept a digest as a list of values. */
function decDigestV1(g: Game, a: unknown[]): Digest {
  const [score, balls, charges, spun, coins, boss, state, finale, lit, removed, broken, shielded, stats] = a as [number, number, number, number, number, number, number, number, string, string, string, string, number[]];
  const keys = Object.keys(g.stats);
  const st = Object.fromEntries(keys.map((k, i) => [k, stats[i] ?? 0])) as Game['stats'];
  // (the same key order as Game.digest(): the two are compared as JSON)
  return {
    sides: [], lit: unbits(lit), removed: unbits(removed), broken: unbits(broken), state: STATES[state], finale: !!finale,
    solo: { score, balls, charges, spun: spun >= 0 ? (POWERS[spun] as PowerId) : null, stats: st, coins },
    ...(boss >= 0 ? { boss } : {}), shielded: unbits(shielded),
  };
}

/** Moving pegs follow their path almost exactly: each value is kept as its tiny difference from the path,
 *  counted in steps of 2^-56 (normally 0, ±1, ±2 …), or in full where that would not give the very same number. */
const ULP = 2 ** 56;
const pathOf = (g: Game, id: number, time: number) => {
  const peg = g.pegs[id], P = pegPose(peg.def, time + DT), P0 = pegPose(peg.def, time);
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

/** What a recording knows before the level starts (the rest comes from the game and the result). */
export type ReplayStart = Omit<ReplayHeader, 'v' | 'b' | 'res' | 'at' | 'dur' | 'seed' | 'players'>;

/** Records a level while it is played: every shot of every player, as the game reports it (see Game.tap). */
export class ReplayRecorder {
  game!: Game;
  private m: Entry[] = [];
  private t = 0;
  private lastT = 0;
  private lastTick = -1e9;
  private lastAim = NaN;
  private ckN = 0;
  constructor(private head: ReplayStart) {}

  private push(kind: string, ...data: unknown[]) {
    const ms = Math.round(this.t);
    this.m.push([ms - this.lastT, kind, ...data]);
    this.lastT = ms;
  }
  /** Something happened in the game (this device's own shots, and online the other player's as they are replayed). */
  tap(e: NetEvent) {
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
  /** The finished replay (at the end of the level), with its players and result. */
  finish(players: ReplaySide[], res: ReplayHeader['res']): Replay {
    this.push('t', this.game.step);
    return { h: { v: 2, b: BUILD, ...this.head, seed: this.game.seed, players, res, at: Date.now(), dur: Math.round(this.t) }, m: this.m };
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
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
/** A replay as a short text: deflated JSON in base64url ("z…"), or plain where the browser cannot deflate ("j…"). */
async function packReplay(r: Replay) {
  const raw = new TextEncoder().encode(JSON.stringify(r));
  if (typeof CompressionStream === 'function') return 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw')));
  return 'j' + b64url(raw);
}
export async function unpackReplay(s: string): Promise<Replay | null> {
  try {
    const raw = s[0] === 'z' ? await pipe(unb64url(s.slice(1)), new DecompressionStream('deflate-raw')) : unb64url(s.slice(1));
    const r = JSON.parse(new TextDecoder().decode(raw)) as { h: ReplayHeader | ReplayHeaderV1; m: Entry[] };
    return (r?.h?.v === 1 || r?.h?.v === 2) && Array.isArray(r.m) ? { h: upgradeHeader(r.h), m: r.m } : null;
  } catch {
    return null;
  }
}

/** A replay kept in the browser: its header, the packed replay, whether it was saved (recent ones give way to newer
 *  ones), and the profile it was recorded in ("name|created"; replays opened from a link have none). */
export interface StoredReplay { id: string; h: ReplayHeader; d: string; saved: boolean; by?: string }
const KEY = 'glowpeg.replays';
/** recent replays kept automatically; saved ones stay until deleted */
const RECENT_MAX = 8, SAVED_MAX = 40;
/** the profile replays are recorded in (set by the game when a profile is loaded) */
let owner: string | undefined;
export const setReplayOwner = (by: string | undefined) => { owner = by; };

let cache: StoredReplay[] | null = null;
/** At the start: replays found under the old keys are kept under the new one; replays with the rule names from
 *  before build 176 are rewritten with the new ones (done when the returned promise settles). */
export function initReplays() {
  cache = null; // read what is stored
  if (readKey<unknown>(KEY, null) === null) writeReplays(legacyReplays());
  // replay headers with older names (the Adventure before version 124, 'lv' before 126) are kept under the new ones
  else if ((readKey<{ list?: { h?: Rec }[] }>(KEY, {}).list ?? []).some((r) => r.h?.mode === 'adventure' || (r.h && 'lv' in r.h))) writeReplays(listReplays());
  ready = renameOldMods().catch((e) => console.warn('Replays: the rule names could not be brought up to date', e));
  return ready;
}
let ready: Promise<void> = Promise.resolve();
/** Resolves once the replays are up to date (watch a stored replay only then). */
export const replaysReady = () => ready;
export function listReplays(): StoredReplay[] {
  if (!cache) {
    const o = readKey<{ list?: StoredReplay[] } | null>(KEY, null);
    cache = o ? (o.list ?? []).map((r) => ({ ...r, h: upgradeHeader(r.h) })) : legacyReplays();
  }
  return cache.map((r) => ({ ...r }));
}
function writeReplays(list: StoredReplay[]) {
  // the oldest recent ones give way first if storage is full
  for (let k = 0; k < 20; k++) {
    if (writeKey(KEY, { list })) { cache = list; return true; }
    const i = list.map((r) => !r.saved).lastIndexOf(true);
    if (i < 0) return false;
    list.splice(i, 1);
  }
  return false;
}
/** Keep a finished replay among the recent ones (newest first); returns its id. */
export async function keepReplay(r: Replay) {
  const list = listReplays();
  const id = `${r.h.at.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  list.unshift({ id, h: r.h, d: await packReplay(r), saved: false, ...(owner ? { by: owner } : {}) });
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
/** The Daily Challenge's best replay of a day in this profile (kept as a saved replay). */
export function dailyBestReplay(day: string) {
  return listReplays().filter((r) => r.h.mode === 'daily' && r.h.day === day && r.by === owner && r.saved)
    .sort((a, b) => b.h.res.score - a.h.res.score)[0] ?? null;
}

// ---------------- migration of the replays' rules (before build 176) ----------------
// Build 176 put every reward inside a level into one list, `rewards` (see RewardRule in game/mods.ts). The fields
// before it: `ballClones` and `lastLight` (build 172 to 175; earlier `hydra`, `split`, `twinBalls`, `lastSplit`),
// `bucketCharge` with `chargePoints`, `chargeOnHit`, `echo` with `echoPoints`, `goldCoins`. Each stored replay with
// one of them is rewritten once, its header and its packed replay. One that cannot be read is left as it is; nothing
// is written if the storage is full; a replay recorded meanwhile is kept. A replay link from an older build is
// rewritten the same way when it comes in.
type OldClone = { color: PegColor | 'any'; n: number; at?: number; direction: CloneDirection; degree?: number; power?: string; label: string };
type OldMods = Rec & {
  hydra?: boolean; split?: { color: PegColor | 'any'; at: number; balls: number }[]; twinBalls?: { color: PegColor | 'any'; n: number }[]; lastSplit?: boolean;
  ballClones?: OldClone[]; lastLight?: boolean; bucketCharge?: number; chargePoints?: number; chargeOnHit?: { color: PegColor | 'any'; n: number }[];
  echo?: boolean; echoPoints?: number; goldCoins?: number; rewards?: RewardRule[];
};
const OLD_MOD_KEYS = ['hydra', 'split', 'twinBalls', 'lastSplit', 'ballClones', 'lastLight', 'bucketCharge', 'chargePoints', 'chargeOnHit', 'echo', 'echoPoints', 'goldCoins'];
const hasOldMods = (m: unknown) => !!m && typeof m === 'object' && OLD_MOD_KEYS.some((k) => k in m);
/** The rules of a replay with the old fields, as rewards: in the order the game went through them then (the last
 *  ball, ball clones, charges on lit pegs, Echo; the bucket; gold pegs). */
export function newModNames(m: OldMods): Partial<Mods> {
  const { hydra, split, twinBalls, lastSplit, ballClones, lastLight, bucketCharge, chargePoints, chargeOnHit, echo, echoPoints, goldCoins, ...rest } = m;
  const clones: OldClone[] = [
    ...(ballClones ?? []),
    ...(hydra ? [{ color: 'any' as const, n: 1, at: 1, direction: 'random' as const, label: 'Hydra!' }] : []),
    ...(split ?? []).map((x) => ({ color: x.color, n: x.balls, at: Math.max(1, x.at), direction: 'random' as const, label: 'Hydra!' })),
    ...(twinBalls ?? []).map((x) => ({ color: x.color, n: x.n, direction: 'random' as const, power: 'twinspark', label: 'Twin Flame!' })),
  ];
  const rules: RewardRule[] = [
    ...(rest.rewards ?? []),
    ...(lastLight || lastSplit ? [{ when: 'lastBall' as const, perLevel: 1, give: 'clones' as const, n: 1, direction: 'mirror' as const, label: 'Last Light!' }] : []),
    ...clones.map((x): RewardRule => ({ when: 'peg', color: x.color, ...(x.at ? { at: x.at } : {}), ...(x.power ? { power: x.power } : {}), give: 'clones', n: x.n,
      direction: x.direction, ...(x.direction === 'degree' ? { degree: x.degree ?? 0 } : {}), label: x.label })),
    ...(chargeOnHit ?? []).map((x): RewardRule => ({ when: 'peg', color: x.color, finale: false, give: 'charges', n: x.n })),
    ...(echo ? [{ when: 'peg' as const, color: 'green' as const, perLevel: 1, give: 'charges' as const, n: 1, instant: 'points' as const, points: echoPoints ?? 2500, label: 'Echo: +1 charge' }] : []),
    ...(bucketCharge ? [{ when: 'bucket' as const, give: 'charges' as const, n: bucketCharge, instant: 'points' as const, points: bucketCharge * (chargePoints ?? 2500) }] : []),
    ...(goldCoins ? [{ when: 'peg' as const, color: 'gold' as const, give: 'coins' as const, n: goldCoins }] : []),
  ];
  return { ...rest, ...(rules.length ? { rewards: rules } : {}) } as Partial<Mods>;
}
/** A replay's rules as this build shows them: the skill Last Light is Fork Shot since build 234, so its popup in a
 *  replay recorded before reads "Fork Shot!". Only for playing it back: the stored replay keeps its text as it is (the
 *  rule itself, the last ball's split, plays out as it was recorded). */
export function shownMods(m: Partial<Mods>): Partial<Mods> {
  const list = (m as { rewards?: unknown }).rewards;
  if (!Array.isArray(list) || !list.some((r) => (r as RewardRule | null)?.label === 'Last Light!')) return m;
  return { ...m, rewards: list.map((r) => ((r as RewardRule | null)?.label === 'Last Light!' ? { ...(r as RewardRule), label: 'Fork Shot!' } : r)) } as Partial<Mods>;
}
/** A replay link: kept (as saved) with its rules brought up to date. */
export async function importReplayLink(rep: Replay, d: string) {
  if (!hasOldMods(rep.h.mods)) return importReplay(rep, d);
  const now = { h: { ...rep.h, mods: newModNames(rep.h.mods as OldMods) }, m: rep.m };
  return importReplay(now, await packReplay(now));
}
async function renameOldMods() {
  const done = new Map<string, { was: string; now: StoredReplay }>();
  for (const r of listReplays()) {
    if (!hasOldMods(r.h.mods)) continue;
    const rep = await unpackReplay(r.d);
    if (!rep) continue;
    const d = await packReplay({ h: { ...rep.h, mods: newModNames(rep.h.mods as OldMods) }, m: rep.m });
    done.set(r.id, { was: r.d, now: { ...r, h: { ...r.h, mods: newModNames(r.h.mods as OldMods) }, d } });
  }
  if (!done.size) return;
  // the list as it is now (a replay may have been recorded, saved or deleted meanwhile): only unchanged ones are rewritten
  const list = listReplays().map((x) => { const n = done.get(x.id); return n && n.was === x.d ? { ...n.now, saved: x.saved } : x; });
  if (writeKey(KEY, { list })) cache = list;
}

// ---------------- migration of the replays from before version 99 ----------------
// Replays had their own key with one-player headers, and each day's best Daily replay was pointed to by a key per
// profile and day. These are only read while the new key does not exist yet; they are left as they are.
function legacyReplays(): StoredReplay[] {
  const list = readKey<(Omit<StoredReplay, 'h'> & { h: ReplayHeader | ReplayHeaderV1 })[]>('glowpeg.nc.replays.v1', []);
  const daily = new Map<string, [string, string]>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i), m = k?.match(/^glowpeg\.nc\.dailyrep\.(.+)\.(\d{4}-\d{2}-\d{2})$/);
      const id = m && localStorage.getItem(k!);
      if (m && id) daily.set(id, [m[1], m[2]]);
    }
  } catch { /* storage blocked */ }
  return Array.isArray(list) ? list.map((r) => {
    const h = upgradeHeader(r.h), day = daily.get(r.id);
    if (day && day[0] !== 'guest') return { ...r, h: { ...h, day: day[1] }, by: day[0] };
    return { ...r, h };
  }) : [];
}

export const replayLink = (d: string) => `${pageUrl()}#replay=${d}`;

// ---------------- short links: the replay kept on the replay server (server/replays) ----------------
/** The replay server; on a local dev machine another one from ?replays=<url>. */
const REPLAY_SERVER = 'https://gpgreplays.hejapp.com';
const replayServer = () => {
  const q = new URLSearchParams(location.search).get('replays');
  return q && location.hostname === 'localhost' ? q : REPLAY_SERVER;
};
const SHORT_ID = /^[A-Za-z0-9_-]{12}$/;
export const shortLink = (id: string) => `${pageUrl()}#r=${id}`;

/** fetch that gives up after `ms` */
async function fetchWithin(url: string, ms: number, init: RequestInit = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } finally { clearTimeout(t); }
}
const uploads = new Map<string, Promise<string | null>>();
/** The short id of a packed replay, uploaded once per replay and page. null where the server cannot keep it (offline,
 *  server down or refusing): then the long link is shared, as before. */
export function shortId(d: string): Promise<string | null> {
  let p = uploads.get(d);
  if (!p) {
    p = (async () => {
      try {
        const res = await fetchWithin(`${replayServer()}/r`, 10000, { method: 'POST', body: d, headers: { 'Content-Type': 'text/plain' } });
        if (!res.ok) { console.warn('replay server refused the upload:', res.status); return null; }
        const id = ((await res.json()) as { id?: unknown })?.id;
        return typeof id === 'string' && SHORT_ID.test(id) ? id : null;
      } catch (e) {
        console.warn('replay server not reached:', e);
        return null;
      }
    })();
    uploads.set(d, p);
    void p.then((id) => { if (!id) uploads.delete(d); }); // a failed upload is tried again next time
  }
  return p;
}
/** The packed replay of a short link from the replay server: 'missing' when the server does not have it, null when
 *  it could not be reached or sent something that is not a packed replay. */
export async function fetchShort(id: string): Promise<string | 'missing' | null> {
  try {
    const res = await fetchWithin(`${replayServer()}/r/${id}`, 15000);
    if (res.status === 404) return 'missing';
    if (!res.ok) return null;
    const d = (await res.text()).trim();
    return /^[zj][A-Za-z0-9_-]+$/.test(d) ? d : null;
  } catch (e) {
    console.warn('replay server not reached:', e);
    return null;
  }
}

/** A replay link the page was opened with (kept until the menu can show it): the packed replay itself
 *  (`#replay=…`) or the short id of one on the replay server (`#r=…`). */
export type ReplayHash = { d: string } | { id: string };
export function takeReplayHash(): ReplayHash | null {
  const long = location.hash.match(/^#replay=([zj][A-Za-z0-9_-]+)$/), short = location.hash.match(/^#r=([A-Za-z0-9_-]{12})$/);
  if (!long && !short) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return long ? { d: long[1] } : { id: short![1] };
}
