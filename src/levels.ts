// Level layouts. World units: field is 20 wide x 15 tall, y points up, origin bottom-left.

export const FIELD_W = 20;
export const FIELD_H = 15;

export type Motion =
  | { type: 'orbit'; cx: number; cy: number; speed: number } // rad/s around a centre
  | { type: 'slide'; dx: number; dy: number; period: number; phase?: number }; // sinusoidal offset

export interface PegDef {
  x: number;
  y: number;
  shape: 'round' | 'brick';
  angle?: number; // brick rotation (rad)
  len?: number; // brick length
  bend?: number; // brick curvature radius (centre on the brick's local +y side if > 0); 0/undefined = straight
  motion?: Motion;
  /** crystal shield: the first ball contact only shatters the shield, a second one lights the peg */
  shield?: boolean;
  /** a boss: a big peg with hit points that is never lit; every ball contact hurts it (see bosses.ts) */
  boss?: BossDef;
}

/** A boss peg. `rage` is what it does each time it loses another third of its hit points. */
export interface BossDef {
  name: string;
  hp: number;
  /** radius (a normal peg has 0.24) */
  r: number;
  /** body colour (0..1) */
  color: [number, number, number];
  rage: BossAbility[];
  /** co-op mastery: besides raging at each third of its health, it uses one ability (in turn) every so many shots */
  every?: number;
  /** co-op mastery: this many more abilities, drawn for each fight from the mastery pool (see Game.bossAbilities) */
  learn?: number;
}

/** What a boss does when it rages (all of them) or acts on its own (one at a time, in turn). */
export type BossAbility = 'shields' | 'regrow' | 'oranges' | 'armor' | 'shuffle' | 'heal'
  // curses on the next shot (mastery)
  | 'fog' | 'shrink' | 'racing' | 'leaky'
  // crystal shields on pegs all over the field (mastery)
  | 'crystals';

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  heroId: string;
  theme: { bg: 'meadow' | 'fairy' | 'ember' | 'quarry' | 'lagoon' | 'cavern' | 'falls' | 'peaks' | 'grotto' | 'frost' | 'pines' | 'isles' | 'colosseum' | 'canyon' | 'summit' | 'reef' | 'windmill' | 'warden' | 'manor' | 'frostmill'; sky1: [number, number, number]; sky2: [number, number, number]; hill: [number, number, number]; accent: [number, number, number]; moon: number; variant: number };
  orangeCount: number;
  balls: number;
  /** score needed for 1, 2 and 3 stars (the stage must be cleared) */
  stars: [number, number, number];
  pegs: PegDef[];
  /** co-op: red pegs on the stage (one at a time; each gives the next shot a mod) */
  red?: number;
  /** green pegs on top of the usual two (co-op mastery) */
  green?: number;
  /** co-op mastery level (0 = the map as it is) */
  mastery?: number;
  /** co-op: each boss's hit points at Mastery I, II and III (tuned per map) */
  masteryHp?: number[];
  /** co-op: score needed for 1, 2 and 3 stars at Mastery I, II and III */
  masteryStars?: [number, number, number][];
}

/** Score needed for 1, 2 and 3 stars, the same on every stage. */
export const STAR_GOALS: [number, number, number] = [60000, 130000, 220000];

const TAU = Math.PI * 2;

export function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number, shape: 'round' | 'brick' = 'round', motion?: Motion): PegDef[] {
  const out: PegDef[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const a = a0 + (a1 - a0) * t;
    const p: PegDef = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, shape, motion };
    if (shape === 'brick') {
      p.angle = a + Math.PI / 2;
      p.len = Math.min(1.3, ((Math.abs(a1 - a0) * r) / Math.max(1, n - 1)) * 0.96);
      p.bend = r;
    }
    out.push(p);
  }
  return out;
}

export function ring(cx: number, cy: number, r: number, n: number, shape: 'round' | 'brick' = 'round', motion?: Motion, offset = 0): PegDef[] {
  const out: PegDef[] = [];
  for (let i = 0; i < n; i++) {
    const a = offset + (i / n) * TAU;
    const p: PegDef = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, shape, motion };
    if (shape === 'brick') {
      p.angle = a + Math.PI / 2;
      p.len = ((TAU * r) / n) * 0.9;
      p.bend = r;
    }
    out.push(p);
  }
  return out;
}

export function line(x0: number, y0: number, x1: number, y1: number, n: number, shape: 'round' | 'brick' = 'round', motion?: Motion): PegDef[] {
  const out: PegDef[] = [];
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const seg = Math.hypot(x1 - x0, y1 - y0) / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const p: PegDef = { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, shape, motion };
    if (shape === 'brick') {
      p.angle = ang;
      p.len = seg * 0.92;
    }
    out.push(p);
  }
  return out;
}

export function mirror(pegs: PegDef[]): PegDef[] {
  return pegs.map((p) => ({ ...p, x: FIELD_W - p.x, angle: p.angle !== undefined ? Math.PI - p.angle : undefined, bend: p.bend ? -p.bend : undefined }));
}


// ---------- overlap cleanup ----------
// Pegs are sampled as discs (round) or chains of discs along the (possibly
// curved) brick centre line, over the whole motion cycle. Any peg that would
// come closer than MIN_GAP to an earlier peg is dropped, so layouts never overlap.
const PEG_R_DEF = 0.24, BRICK_T_DEF = 0.3, MIN_GAP = 0.03;
export function pegDiscs(d: PegDef, t: number): { x: number; y: number; r: number }[] {
  let x = d.x, y = d.y, ang = d.angle ?? 0;
  const m = d.motion;
  if (m?.type === 'orbit') {
    const a = m.speed * t, dx = d.x - m.cx, dy = d.y - m.cy;
    x = m.cx + dx * Math.cos(a) - dy * Math.sin(a); y = m.cy + dx * Math.sin(a) + dy * Math.cos(a); ang += a;
  } else if (m?.type === 'slide') {
    const k = Math.sin((t / m.period) * TAU + (m.phase ?? 0));
    x += m.dx * k; y += m.dy * k;
  }
  if (d.shape === 'round') return [{ x, y, r: d.boss ? d.boss.r : PEG_R_DEF }];
  const len = d.len ?? 0.8, n = Math.max(3, Math.ceil(len / 0.08));
  const c = Math.cos(ang), s = Math.sin(ang), bend = d.bend && Math.abs(d.bend) <= 60 ? d.bend : 0;
  const out: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = Math.max(-len / 2 + BRICK_T_DEF / 2, Math.min(len / 2 - BRICK_T_DEF / 2, -len / 2 + (len * i) / n));
    let lx = u, ly = 0;
    if (bend) { const sg = Math.sign(bend), R = Math.abs(bend), phi = u / R; lx = R * Math.sin(phi); ly = sg * R - sg * R * Math.cos(phi); }
    out.push({ x: x + lx * c - ly * s, y: y + lx * s + ly * c, r: BRICK_T_DEF / 2 });
  }
  return out;
}
/** Lowest a peg may reach (its lowest edge, all along its motion): above the bucket's rim, with room for a ball. */
const PEG_FLOOR = 1.55, SQUASH_TOP = 4.2;
/** Lifts the low band of a map: everything below SQUASH_TOP is squeezed upwards so the lowest edge sits on
 *  PEG_FLOOR. Each peg moves as a whole (a moving peg keeps its path), the rows keep their order. */
export function lift(pegs: PegDef[]): PegDef[] {
  const times = Array.from({ length: 24 }, (_, i) => i * 0.75);
  const low = (p: PegDef) => Math.min(...(p.motion ? times : [0]).flatMap((t) => pegDiscs(p, t).map((d) => d.y - d.r)));
  const lows = pegs.map(low), m = Math.min(...lows);
  if (m >= PEG_FLOOR) return pegs;
  const f = (y: number) => y >= SQUASH_TOP ? y : PEG_FLOOR + ((y - m) * (SQUASH_TOP - PEG_FLOOR)) / (SQUASH_TOP - m);
  return pegs.map((p, i) => {
    const dy = f(lows[i]) - lows[i];
    if (dy <= 0) return p;
    const q: PegDef = { ...p, y: p.y + dy };
    if (p.motion && 'cy' in p.motion) q.motion = { ...p.motion, cy: (p.motion as { cy: number }).cy + dy } as PegDef['motion'];
    return q;
  });
}

export function clean(pegs: PegDef[]): PegDef[] {
  const times = pegs.some((p) => p.motion) ? Array.from({ length: 24 }, (_, i) => i * 0.75) : [0];
  const keep: PegDef[] = [];
  const discs: { x: number; y: number; r: number }[][][] = []; // [peg][time][disc]
  for (const p of pegs) {
    const mine = times.map((t) => pegDiscs(p, t));
    let ok = true;
    outer: for (let k = 0; k < keep.length; k++) {
      for (let ti = 0; ti < times.length; ti++) {
        for (const a of mine[ti]) for (const b of discs[k][ti]) {
          if (Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r < MIN_GAP) { ok = false; break outer; }
        }
      }
    }
    if (ok) { keep.push(p); discs.push(mine); }
  }
  return keep;
}

// ---------- Level 1: Mossy Meadow ----------
// Airy beginner layout: a curved brick smile, two rolling hills, four flowers
// and a few straight brick ledges. Plenty of space between groups.
function level1(): PegDef[] {
  const p: PegDef[] = [];
  p.push(...arc(10, 10.4, 3.0, Math.PI * 1.15, Math.PI * 1.85, 7, 'brick'));
  p.push(...arc(10, -2, 7.6, Math.PI * 0.2, Math.PI * 0.8, 15));
  p.push(...arc(10, -2, 5.8, Math.PI * 0.27, Math.PI * 0.73, 9));
  for (const [cx, cy] of [[3.3, 10.2], [16.7, 10.2], [3.6, 6.2], [16.4, 6.2]] as const) {
    p.push(...ring(cx, cy, 1.1, 7, 'round', undefined, Math.PI / 2));
    p.push({ x: cx, y: cy, shape: 'round' });
  }
  p.push(...line(5.0, 12.4, 7.2, 12.4, 3, 'brick'), ...mirror(line(5.0, 12.4, 7.2, 12.4, 3, 'brick')));
  p.push(...line(1.2, 3.6, 2.8, 2.6, 2, 'brick'), ...mirror(line(1.2, 3.6, 2.8, 2.6, 2, 'brick')));
  return p;
}

// ---------- Level 2: Fairy Ring ----------
function level2(): PegDef[] {
  const p: PegDef[] = [];
  p.push(...ring(10, 7.2, 1.6, 8));
  p.push(...ring(10, 7.2, 3.1, 16, 'round', undefined, 0.2));
  p.push(...arc(10, 7.2, 4.7, -Math.PI * 0.15, Math.PI * 1.15, 22, 'brick'));
  for (const [cx, cy] of [[2.8, 11.2], [17.2, 11.2], [2.6, 3.7], [17.4, 3.7]] as const) {
    p.push(...ring(cx, cy, 1.25, 8, 'round', { type: 'orbit', cx, cy, speed: cx < 10 ? 0.7 : -0.7 }));
  }
  p.push(...line(1.5, 7.2, 3.6, 7.2, 3), ...line(16.4, 7.2, 18.5, 7.2, 3));
  return p;
}

// ---------- Level 3: Ember Hollow ----------
function level3(): PegDef[] {
  const p: PegDef[] = [];
  // two spinning wheels
  for (const [cx, dir] of [[5.4, 1], [14.6, -1]] as const) {
    const m: Motion = { type: 'orbit', cx, cy: 7.6, speed: 0.55 * dir };
    p.push(...ring(cx, 7.6, 2.8, 14, 'brick', m));
    p.push(...ring(cx, 7.6, 1.5, 7, 'round', m));
  }
  // flame columns
  for (const x of [10]) {
    p.push(...line(x, 3.0, x, 12.0, 8));
  }
  p.push(...arc(10, 13.5, 4.0, Math.PI * 1.15, Math.PI * 1.85, 10, 'brick'));
  p.push(...arc(10, -2.5, 6.0, Math.PI * 0.25, Math.PI * 0.75, 12));
  p.push(...mirror(line(1.2, 12.2, 2.6, 13.2, 3)), ...line(1.2, 12.2, 2.6, 13.2, 3));
  p.push(...line(1.0, 2.4, 3.5, 3.2, 4), ...mirror(line(1.0, 2.4, 3.5, 3.2, 4)));
  return p;
}

// ---------- Level 4: Golem's Quarry ----------
function level4(): PegDef[] {
  const p: PegDef[] = [];
  // stepped pyramid of bricks
  for (let row = 0; row < 5; row++) {
    const y = 3 + row * 1.35;
    const n = 9 - row * 2 + 2;
    const w = n * 0.95;
    p.push(...line(10 - w / 2, y, 10 + w / 2, y, n, 'brick'));
  }
  // floating rock clusters
  for (const [cx, cy] of [[3.4, 9.8], [16.6, 9.8], [6.6, 12.0], [13.4, 12.0]] as const) {
    p.push(...ring(cx, cy, 0.95, 6), { x: cx, y: cy, shape: 'round' });
  }
  // side ramps (slow sliding)
  p.push(...line(1.2, 4.0, 4.6, 6.6, 6, 'brick', { type: 'slide', dx: 0, dy: 0.8, period: 5 }));
  p.push(...mirror(line(1.2, 4.0, 4.6, 6.6, 6, 'brick', { type: 'slide', dx: 0, dy: 0.8, period: 5, phase: Math.PI })));
  p.push(...line(8.0, 10.8, 12.0, 10.8, 5));
  return p;
}

// ---------- Level 5: Lily Lagoon ----------
function level5(): PegDef[] {
  const p: PegDef[] = [];
  const rows = [3.2, 5.4, 7.6, 9.8];
  rows.forEach((y, i) => {
    const m: Motion = { type: 'slide', dx: 2.2 * (i % 2 ? -1 : 1), dy: 0, period: 6 + i, phase: i };
    p.push(...line(4.0, y, 16.0, y, 9, i % 2 ? 'round' : 'brick', m));
  });
  for (const [cx, cy] of [[2.4, 12.0], [17.6, 12.0]] as const) {
    p.push(...arc(cx, cy, 1.2, Math.PI * 1.1, Math.PI * 2.9, 9));
  }
  p.push(...arc(10, 12.0, 1.6, Math.PI * 1.15, Math.PI * 1.85, 7));
  p.push(...arc(1.5, 6.5, 1.0, -Math.PI / 2, Math.PI / 2, 5), ...mirror(arc(1.5, 6.5, 1.0, -Math.PI / 2, Math.PI / 2, 5)));
  return p;
}

// ---------- Level 6: Starfall Spire ----------
function level6(): PegDef[] {
  const p: PegDef[] = [];
  const cx = 10, cy = 7.4;
  const m: Motion = { type: 'orbit', cx, cy, speed: 0.32 };
  for (let arm = 0; arm < 4; arm++) {
    for (let i = 0; i < 8; i++) {
      const r = 1.0 + i * 0.52;
      const a = arm * (TAU / 4) + i * 0.34;
      p.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, shape: 'round', motion: m });
    }
  }
  // star outline in the corners
  for (const [sx, sy, dir] of [[3.0, 11.4, 1], [17.0, 11.4, -1], [3.0, 3.4, -1], [17.0, 3.4, 1]] as const) {
    const pts: [number, number][] = [];
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * TAU) / 10;
      const r = k % 2 ? 0.7 : 1.5;
      pts.push([sx + Math.cos(a) * r, sy - Math.sin(a) * r]);
    }
    for (let k = 0; k < 10; k += 2) {
      const [x0, y0] = pts[k];
      const [x1, y1] = pts[(k + 2) % 10];
      p.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, shape: 'brick', angle: Math.atan2(y1 - y0, x1 - x0), len: Math.hypot(x1 - x0, y1 - y0) * 0.55, motion: { type: 'slide', dx: 0.35 * dir, dy: 0, period: 4 } });
    }
  }
  p.push(...arc(cx, cy, 6.0, Math.PI * 1.2, Math.PI * 1.8, 9, 'brick'));
  p.push(...arc(cx, cy - 0.4, 5.3, Math.PI * 0.3, Math.PI * 0.7, 7, 'brick'));
  return p;
}

// ---------- Level 7: Moonfall Falls ----------
// Three flowing cascades of pegs bob up and down above a curved brick pool;
// two moon rings turn on the cliffs.
function level7(): PegDef[] {
  const p: PegDef[] = [];
  [6.2, 10, 13.8].forEach((x, k) => p.push(...line(x, 4.9, x, 11.0, 6, 'round', { type: 'slide', dx: 0, dy: 0.5, period: 2.8, phase: k * 2.1 })));
  p.push(...line(7.3, 8.1, 8.9, 7.3, 2, 'brick'), ...mirror(line(7.3, 8.1, 8.9, 7.3, 2, 'brick')));
  p.push(...line(7.3, 10.6, 8.9, 9.8, 2, 'brick'), ...mirror(line(7.3, 10.6, 8.9, 9.8, 2, 'brick')));
  p.push(...arc(10, 9.5, 7.2, Math.PI * 1.3, Math.PI * 1.7, 11, 'brick'));
  for (const [cx, dir] of [[2.6, 1], [17.4, -1]] as const) {
    p.push(...ring(cx, 10.2, 1.3, 8, 'round', { type: 'orbit', cx, cy: 10.2, speed: 0.6 * dir }));
    p.push({ x: cx, y: 10.2, shape: 'round' });
  }
  p.push(...arc(2.3, 4.2, 1.5, 0.1, Math.PI - 0.1, 6, 'brick'), ...mirror(arc(2.3, 4.2, 1.5, 0.1, Math.PI - 0.1, 6, 'brick')));
  p.push(...line(4.4, 12.7, 6.4, 12.1, 3, 'brick'), ...mirror(line(4.4, 12.7, 6.4, 12.1, 3, 'brick')));
  return p;
}

// ---------- Level 8: Skyreach Peaks ----------
// Two brick mountains with snowy peg fields inside, a drifting cloud between
// them and a gusty shelf bobbing at the bottom.
function level8(): PegDef[] {
  const p: PegDef[] = [];
  const peak = (): PegDef[] => [
    ...line(1.4, 3.0, 5.4, 9.4, 6, 'brick'),
    ...line(5.4, 9.4, 9.0, 3.6, 5, 'brick'),
    ...line(3.4, 4.4, 7.2, 4.4, 5),
    ...line(4.3, 6.0, 6.5, 6.0, 3),
    { x: 5.4, y: 7.6, shape: 'round' },
    ...arc(5.4, 9.6, 1.1, Math.PI * 0.15, Math.PI * 0.85, 5),
  ];
  p.push(...peak(), ...mirror(peak()));
  const cloud: Motion = { type: 'slide', dx: 1.6, dy: 0, period: 7 };
  p.push(...ring(10, 9.0, 1.15, 9, 'round', cloud), { x: 10, y: 9.0, shape: 'round', motion: cloud });
  p.push(...line(8.6, 6.2, 11.4, 6.2, 4, 'round', { type: 'slide', dx: 0, dy: 0.5, period: 3.5 }));
  p.push(...line(8.6, 2.0, 11.4, 2.0, 3, 'brick', { type: 'slide', dx: 0, dy: 0.35, period: 3.2, phase: 1 }));
  p.push(...arc(4.2, 13.4, 1.4, Math.PI * 1.2, Math.PI * 1.8, 5), ...mirror(arc(4.2, 13.4, 1.4, Math.PI * 1.2, Math.PI * 1.8, 5)));
  p.push(...line(0.9, 11.0, 2.4, 11.6, 2, 'brick'), ...mirror(line(0.9, 11.0, 2.4, 11.6, 2, 'brick')));
  return p;
}

// ---------- Level 9: Crystal Grotto ----------
// A giant brick crystal with a spinning gem core, stalactites hanging from the
// roof and two gem wheels turning on the cave floor.
function level9(): PegDef[] {
  const p: PegDef[] = [];
  const cx = 10, cy = 7.4;
  const pts: [number, number][] = [[cx, cy + 3.6], [cx + 3.0, cy], [cx, cy - 3.4], [cx - 3.0, cy]];
  for (let k = 0; k < 4; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % 4];
    p.push(...line(x0 + (x1 - x0) * 0.1, y0 + (y1 - y0) * 0.1, x1 - (x1 - x0) * 0.1, y1 - (y1 - y0) * 0.1, 4, 'brick'));
  }
  p.push(...ring(cx, cy, 1.4, 8, 'round', { type: 'orbit', cx, cy, speed: 0.9 }), { x: cx, y: cy, shape: 'round' });
  for (const [x, len] of [[1.8, 4], [3.6, 3], [5.4, 2]] as const) {
    p.push(...line(x, 12.9, x, 12.9 - (len - 1) * 0.85, len), ...mirror(line(x, 12.9, x, 12.9 - (len - 1) * 0.85, len)));
  }
  for (const [wx, dir] of [[3.6, 1], [16.4, -1]] as const) {
    const m: Motion = { type: 'orbit', cx: wx, cy: 4.4, speed: 0.7 * dir };
    p.push(...ring(wx, 4.4, 1.7, 10, 'brick', m), ...ring(wx, 4.4, 0.8, 5, 'round', m));
  }
  p.push(...arc(10, -3.6, 6.2, Math.PI * 0.32, Math.PI * 0.68, 8));
  p.push(...line(6.6, 11.6, 7.6, 12.4, 2, 'brick'), ...mirror(line(6.6, 11.6, 7.6, 12.4, 2, 'brick')));
  return p;
}

// ---------- Level 10: Frostthorn Thicket ----------
// A great snowflake turns in the middle, thorny brick vines curl up both
// sides, icicles hang from above and two ice shelves glide along the floor.
function level10(): PegDef[] {
  const p: PegDef[] = [];
  const cx = 10, cy = 7.6;
  const m: Motion = { type: 'orbit', cx, cy, speed: 0.38 };
  for (let arm = 0; arm < 6; arm++) {
    const a = arm * (TAU / 6) + 0.26;
    for (let i = 0; i < 4; i++) {
      const r = 0.95 + i * 0.75;
      p.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, shape: 'round', motion: m });
    }
    for (const side of [-1, 1]) {
      const r = 2.6, b = a + side * 0.42;
      p.push({ x: cx + Math.cos(b) * (r + 0.45), y: cy + Math.sin(b) * (r + 0.45), shape: 'round', motion: m });
    }
  }
  const vine = (): PegDef[] => [
    ...arc(1.9, 4.2, 1.2, -Math.PI / 2, Math.PI / 2, 4, 'brick'),
    ...arc(1.9, 6.6, 1.2, Math.PI / 2, Math.PI * 1.5, 4, 'brick').map((q) => ({ ...q, x: q.x + 2.0 })),
    ...arc(1.9, 9.0, 1.2, -Math.PI / 2, Math.PI / 2, 4, 'brick'),
  ];
  p.push(...vine(), ...mirror(vine()));
  for (const [x, n] of [[5.6, 3], [7.0, 2]] as const) {
    p.push(...line(x, 12.9, x, 12.9 - (n - 1) * 0.8, n), ...mirror(line(x, 12.9, x, 12.9 - (n - 1) * 0.8, n)));
  }
  const shelf: Motion = { type: 'slide', dx: 1.3, dy: 0, period: 5 };
  p.push(...line(4.6, 2.4, 8.6, 2.4, 4, 'brick', shelf), ...line(11.4, 2.4, 15.4, 2.4, 4, 'brick', shelf));
  for (const sx of [2.9, 17.1]) p.push(...ring(sx, 12.0, 0.85, 6), { x: sx, y: 12.0, shape: 'round' });
  return p;
}

// ---------- Level 11: Starlit Pines ----------
// Three pine trees of pegs under a turning ring of stars; shooting-star bricks glide in the corners.
function level11(): PegDef[] {
  const p: PegDef[] = [];
  const tree = (cx: number, y0: number, rows: number[], dy: number) => {
    rows.forEach((n, r) => p.push(...line(cx - (n - 1) * 0.45, y0 + r * dy, cx + (n - 1) * 0.45, y0 + r * dy, n)));
    p.push({ x: cx, y: y0 + rows.length * dy, shape: 'round' });
    p.push(...line(cx, y0 - 1.5, cx, y0 - 0.5, 1, 'brick'));
  };
  tree(4.2, 4.3, [5, 4, 3, 2], 1.25);
  tree(15.8, 4.3, [5, 4, 3, 2], 1.25);
  tree(10, 3.6, [6, 5, 4, 3], 1.15);
  p.push(...ring(10, 10.4, 1.3, 7, 'round', { type: 'orbit', cx: 10, cy: 10.4, speed: 0.5 }));
  p.push(...line(0.9, 11.4, 3.2, 12.2, 3, 'brick', { type: 'slide', dx: 0.9, dy: 0, period: 5 }));
  p.push(...mirror(line(0.9, 11.4, 3.2, 12.2, 3, 'brick', { type: 'slide', dx: 0.9, dy: 0, period: 5 })));
  p.push(...arc(10, -4.5, 7.4, Math.PI * 0.36, Math.PI * 0.64, 7));
  p.push(...arc(1.6, 8.6, 1.1, -Math.PI / 2, Math.PI / 2, 5), ...mirror(arc(1.6, 8.6, 1.1, -Math.PI / 2, Math.PI / 2, 5)));
  p.push(...line(6.6, 10.6, 7.8, 11.4, 2, 'brick'), ...mirror(line(6.6, 10.6, 7.8, 11.4, 2, 'brick')));
  return p;
}

// ---------- Level 12: Skyharbor Isles ----------
// Four floating islands bob up and down around a lighthouse whose lamp spins at the top.
function level12(): PegDef[] {
  const p: PegDef[] = [];
  const isle = (cx: number, cy: number, phase: number) => {
    const m: Motion = { type: 'slide', dx: 0, dy: 0.45, period: 4.2, phase };
    p.push(...arc(cx, cy + 1.3, 1.8, Math.PI * 1.22, Math.PI * 1.78, 5, 'brick', m));
    p.push(...line(cx - 1.25, cy + 0.55, cx + 1.25, cy + 0.55, 4, 'round', m));
    p.push({ x: cx, y: cy + 1.4, shape: 'round', motion: m });
  };
  isle(3.6, 8.8, 0); isle(16.4, 8.8, 1.6); isle(6.4, 3.6, 3.1); isle(13.6, 3.6, 4.7);
  p.push(...arc(3.2, 5.6, 1.2, Math.PI * 1.1, Math.PI * 1.9, 4), ...mirror(arc(3.2, 5.6, 1.2, Math.PI * 1.1, Math.PI * 1.9, 4)));
  p.push(...line(6.2, 7.0, 7.6, 7.6, 2), ...mirror(line(6.2, 7.0, 7.6, 7.6, 2)));
  p.push(...line(10, 2.6, 10, 8.8, 6));
  p.push(...line(9.1, 3.2, 9.1, 6.2, 2, 'brick'), ...line(10.9, 3.2, 10.9, 6.2, 2, 'brick'));
  p.push(...ring(10, 10.4, 0.95, 6, 'round', { type: 'orbit', cx: 10, cy: 10.4, speed: 1.1 }));
  p.push(...line(1.0, 2.4, 3.6, 2.4, 3, 'brick', { type: 'slide', dx: 0.8, dy: 0, period: 6 }));
  p.push(...mirror(line(1.0, 2.4, 3.6, 2.4, 3, 'brick', { type: 'slide', dx: 0.8, dy: 0, period: 6 })));
  p.push(...arc(10, 14.5, 4.6, Math.PI * 1.13, Math.PI * 1.32, 3, 'brick'), ...mirror(arc(10, 14.5, 4.6, Math.PI * 1.13, Math.PI * 1.32, 3, 'brick')));
  return p;
}

// ---------- Level 13: Sunken Colosseum ----------
// Two arcs of an old arena, broken columns inside, a turning anchor ring and bubbles rising at the sides.
function level13(): PegDef[] {
  const p: PegDef[] = [];
  p.push(...arc(10, 3.6, 7.2, Math.PI * 0.07, Math.PI * 0.93, 17, 'brick'));
  p.push(...arc(10, 3.6, 5.1, Math.PI * 0.1, Math.PI * 0.9, 12));
  for (const x of [5.6, 7.9, 12.1, 14.4]) p.push(...line(x, 2.4, x, 4.2, 3, 'round'));
  p.push(...ring(10, 6.0, 1.2, 7, 'round', { type: 'orbit', cx: 10, cy: 6.0, speed: -0.7 }), { x: 10, y: 6.0, shape: 'round' });
  p.push(...line(1.1, 3.6, 1.1, 9.3, 4, 'round', { type: 'slide', dx: 0, dy: 0.9, period: 3.4 }));
  p.push(...mirror(line(1.1, 3.6, 1.1, 9.3, 4, 'round', { type: 'slide', dx: 0, dy: 0.9, period: 3.4, phase: Math.PI })));
  p.push(...line(2.6, 12.4, 5.0, 11.6, 3, 'brick'), ...mirror(line(2.6, 12.4, 5.0, 11.6, 3, 'brick')));
  return p;
}

// ---------- Level 14: Emberstone Canyon ----------
// Switchback brick ramps zigzag down the canyon, boulders roll around them and a lava geyser bubbles in the middle.
function level14(): PegDef[] {
  const p: PegDef[] = [];
  p.push(...line(1.4, 10.6, 7.4, 9.0, 5, 'brick'));
  p.push(...line(18.6, 8.2, 12.6, 6.6, 5, 'brick'));
  p.push(...line(1.4, 5.6, 7.4, 4.0, 5, 'brick'));
  p.push(...line(18.6, 3.6, 13.2, 2.4, 4, 'brick'));
  for (const [cx, cy, dir] of [[13.6, 10.6, 1], [6.4, 6.9, -1], [14.6, 4.4, 1], [3.4, 2.4, -1]] as const) {
    p.push(...ring(cx, cy, 1.0, 6, 'round', { type: 'orbit', cx, cy, speed: 0.9 * dir }), { x: cx, y: cy, shape: 'round' });
  }
  p.push(...line(10, 2.6, 10, 5.0, 3, 'round', { type: 'slide', dx: 0, dy: 0.8, period: 2.2 }));
  p.push(...line(8.6, 7.6, 11.4, 7.6, 4));
  p.push(...line(9.2, 11.0, 11.0, 10.2, 3));
  p.push(...line(16.4, 12.0, 18.6, 11.2, 3), ...line(4.0, 7.6, 5.0, 7.6, 2));
  return p;
}

// ---------- Level 15: Cloudcrest Summit ----------
// The finale: a great double crown turns slowly in the clouds, four flower wheels spin in the corners.
function level15(): PegDef[] {
  const p: PegDef[] = [];
  const cx = 10, cy = 7.3;
  p.push(...ring(cx, cy, 4.3, 22, 'brick', { type: 'orbit', cx, cy, speed: 0.22 }));
  p.push(...ring(cx, cy, 2.7, 12, 'round', { type: 'orbit', cx, cy, speed: -0.4 }));
  p.push({ x: cx, y: cy, shape: 'round' }, { x: cx - 0.8, y: cy - 0.5, shape: 'round' }, { x: cx + 0.8, y: cy - 0.5, shape: 'round' }, { x: cx, y: cy + 0.9, shape: 'round' });
  for (const [fx, fy, dir] of [[2.4, 11.7, 1], [17.6, 11.7, -1], [2.4, 3.5, -1], [17.6, 3.5, 1]] as const) {
    p.push(...ring(fx, fy, 1.0, 7, 'round', { type: 'orbit', cx: fx, cy: fy, speed: 0.8 * dir }), { x: fx, y: fy, shape: 'round' });
  }
  p.push(...line(1.0, 7.3, 3.6, 7.3, 3, 'brick', { type: 'slide', dx: 0, dy: 1.2, period: 4.5 }));
  p.push(...mirror(line(1.0, 7.3, 3.6, 7.3, 3, 'brick', { type: 'slide', dx: 0, dy: 1.2, period: 4.5 })));
  return p;
}

// ---------- Level 16: Barnacle Reef ----------
// A ship's wheel turns over the reef; the lower corners stay open for Captain Brine's flippers.
function level16(): PegDef[] {
  const p: PegDef[] = [];
  const cx = 10, cy = 8.3;
  p.push(...ring(cx, cy, 2.3, 12, 'round', { type: 'orbit', cx, cy, speed: 0.5 }));
  p.push(...ring(cx, cy, 1.15, 6, 'brick', { type: 'orbit', cx, cy, speed: -0.5 }), { x: cx, y: cy, shape: 'round' });
  p.push(...arc(3.6, 10.4, 2.4, Math.PI * 0.08, Math.PI * 0.92, 7), ...mirror(arc(3.6, 10.4, 2.4, Math.PI * 0.08, Math.PI * 0.92, 7)));
  p.push(...line(1.6, 13.1, 5.8, 12.3, 4, 'brick'), ...mirror(line(1.6, 13.1, 5.8, 12.3, 4, 'brick')));
  p.push(...line(1.3, 8.1, 4.2, 7.5, 4), ...mirror(line(1.3, 8.1, 4.2, 7.5, 4)));
  for (const x of [7.0, 13.0]) p.push(...line(x, 2.2, x, 5.2, 4));
  p.push(...arc(10, 2.0, 2.1, Math.PI * 0.15, Math.PI * 0.85, 5, 'brick'));
  p.push(...line(6.0, 6.2, 6.0, 10.4, 3, 'round', { type: 'slide', dx: 0, dy: 0.7, period: 3.2 }));
  p.push(...mirror(line(6.0, 6.2, 6.0, 10.4, 3, 'round', { type: 'slide', dx: 0, dy: 0.7, period: 3.2, phase: Math.PI })));
  return p;
}

// ---------- Level 17: Fortune Mill ----------
// The windmill's sails sweep round inside a ring of lucky pegs; coins are stacked in the corners.
function level17(): PegDef[] {
  const p: PegDef[] = [];
  const cx = 10, cy = 8.2, m: Motion = { type: 'orbit', cx, cy, speed: 0.45 };
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    p.push(...line(cx + Math.cos(a) * 1.0, cy + Math.sin(a) * 1.0, cx + Math.cos(a) * 3.3, cy + Math.sin(a) * 3.3, 3, 'brick', m));
  }
  p.push({ x: cx, y: cy, shape: 'round' });
  p.push(...ring(cx, cy, 4.3, 22, 'round', undefined, Math.PI / 22));
  const stack = (x0: number, y0: number) => { for (let r = 0; r < 3; r++) p.push(...line(x0 - r * 0.55, y0 - r * 0.6, x0 + r * 0.55, y0 - r * 0.6, r + 1)); };
  stack(2.4, 12.6); stack(17.6, 12.6);
  p.push(...line(1.4, 3.0, 5.0, 4.8, 5), ...mirror(line(1.4, 3.0, 5.0, 4.8, 5)));
  p.push(...arc(10, 1.0, 2.8, Math.PI * 0.2, Math.PI * 0.8, 5, 'brick'));
  p.push(...line(1.1, 6.6, 1.1, 9.0, 3, 'round', { type: 'slide', dx: 0.7, dy: 0, period: 4 }));
  p.push(...mirror(line(1.1, 6.6, 1.1, 9.0, 3, 'round', { type: 'slide', dx: 0.7, dy: 0, period: 4 })));
  return p;
}

// ---------- Level 18: Warden's Watch ----------
// A fortress of crystal-shielded pegs: every shield has to be cracked before its peg can be lit.
function level18(): PegDef[] {
  const p: PegDef[] = [];
  const sh = (a: PegDef[]) => a.map((d) => ({ ...d, shield: true }));
  p.push(...sh(line(1.4, 10.2, 18.6, 10.2, 13)));
  for (let i = 0; i < 6; i++) p.push({ x: 2.0 + i * 3.2, y: 11.3, shape: 'brick', angle: 0, len: 1.0 });
  p.push(...sh(ring(10, 6.5, 1.6, 8)), { x: 10, y: 6.5, shape: 'round' });
  for (const tx of [3.4, 16.6]) p.push(...sh(ring(tx, 5.4, 1.05, 6)), { x: tx, y: 5.4, shape: 'round' });
  p.push(...arc(10, 1.8, 2.3, Math.PI * 0.15, Math.PI * 0.85, 5, 'brick'));
  p.push(...line(5.4, 8.7, 7.8, 8.1, 3), ...mirror(line(5.4, 8.7, 7.8, 8.1, 3)));
  p.push(...line(6.4, 3.6, 13.6, 3.6, 5, 'round', { type: 'slide', dx: 1.1, dy: 0, period: 5 }));
  p.push(...sh(line(2.2, 13.0, 5.2, 12.4, 3)), ...sh(mirror(line(2.2, 13.0, 5.2, 12.4, 3))));
  p.push(...line(1.0, 2.6, 1.0, 4.0, 2), ...mirror(line(1.0, 2.6, 1.0, 4.0, 2)));
  return p;
}

// ---------- Level 19: Mushroom Manor ----------
// A great toadstool with two little ones under crystal-capped hats; spores drift across the top.
function level19(): PegDef[] {
  const p: PegDef[] = [];
  const sh = (a: PegDef[]) => a.map((d) => ({ ...d, shield: true }));
  // the big cap: a brick dome with a row of spots beneath it
  p.push(...arc(10, 5.6, 3.6, Math.PI * 0.06, Math.PI * 0.94, 11, 'brick'));
  p.push(...arc(10, 5.6, 2.5, Math.PI * 0.18, Math.PI * 0.82, 6));
  // its stem
  p.push(...line(9.1, 2.3, 9.1, 4.9, 4), ...line(10.9, 2.3, 10.9, 4.9, 4));
  // two little mushrooms whose caps are shielded
  for (const mx of [3.7, 16.3]) {
    p.push(...sh(arc(mx, 8.9, 1.7, Math.PI * 0.08, Math.PI * 0.92, 6)));
    p.push(...line(mx, 7.0, mx, 8.4, 2));
  }
  // spores drifting to and fro
  p.push(...line(5.6, 12.2, 14.4, 12.2, 7, 'round', { type: 'slide', dx: 1.0, dy: 0, period: 5.5 }));
  p.push(...line(1.5, 12.8, 3.9, 11.9, 3), ...mirror(line(1.5, 12.8, 3.9, 11.9, 3)));
  // a path of stepping stones down each side
  p.push(...line(1.3, 2.6, 4.2, 4.2, 4), ...mirror(line(1.3, 2.6, 4.2, 4.2, 4)));
  p.push(...line(6.0, 6.2, 6.4, 9.4, 3, 'brick'), ...mirror(line(6.0, 6.2, 6.4, 9.4, 3, 'brick')));
  p.push(...arc(10, 0.6, 2.0, Math.PI * 0.22, Math.PI * 0.78, 4, 'brick'));
  return p;
}

// ---------- Level 20: Frostmill Ruins ----------
// The broken mill still turns its three remaining sails; frozen snowflakes hide under ice shields.
function level20(): PegDef[] {
  const p: PegDef[] = [];
  const sh = (a: PegDef[]) => a.map((d) => ({ ...d, shield: true }));
  const cx = 10, cy = 7.6, m: Motion = { type: 'orbit', cx, cy, speed: -0.4 };
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + (k * TAU) / 3;
    p.push(...line(cx + Math.cos(a) * 1.0, cy + Math.sin(a) * 1.0, cx + Math.cos(a) * 3.2, cy + Math.sin(a) * 3.2, 3, 'brick', m));
  }
  p.push({ x: cx, y: cy, shape: 'round', shield: true });
  p.push(...ring(cx, cy, 4.2, 20, 'round', undefined, Math.PI / 20));
  // snowflakes: a shielded hexagon round a plain centre
  for (const fx of [3.3, 16.7]) p.push(...sh(ring(fx, 11.4, 1.0, 6)), { x: fx, y: 11.4, shape: 'round' });
  // icicles hanging from the top edge
  for (const ix of [6.2, 13.8]) p.push(...line(ix, 12.9, ix, 11.4, 3));
  // snowdrifts along the bottom
  p.push(...arc(4.6, 1.1, 3.0, Math.PI * 0.12, Math.PI * 0.7, 5, 'brick'), ...mirror(arc(4.6, 1.1, 3.0, Math.PI * 0.12, Math.PI * 0.7, 5, 'brick')));
  p.push(...line(1.2, 5.4, 1.2, 8.2, 4, 'round', { type: 'slide', dx: 0.6, dy: 0, period: 4.4 }));
  p.push(...mirror(line(1.2, 5.4, 1.2, 8.2, 4, 'round', { type: 'slide', dx: 0.6, dy: 0, period: 4.4, phase: Math.PI })));
  p.push(...sh(line(8.4, 2.2, 11.6, 2.2, 3)));
  return p;
}

/** A level's pegs: overlaps dropped, then the low band lifted clear of the bucket. */
const fit = (pegs: PegDef[]) => clean(lift(clean(pegs)));

export const LEVELS: LevelDef[] = [
  {
    id: 0, name: 'Mossy Meadow', subtitle: 'Where every journey begins', heroId: 'thistle',
    theme: { bg: 'meadow', sky1: [0.45, 0.72, 0.95], sky2: [0.98, 0.86, 0.62], hill: [0.25, 0.55, 0.25], accent: [1.0, 0.95, 0.6], moon: 0, variant: 0 },
    orangeCount: 14, stars: STAR_GOALS, balls: 12, pegs: fit(level1()),
  },
  {
    id: 1, name: 'Fairy Ring', subtitle: 'Where the violet trees whisper', heroId: 'lumi',
    theme: { bg: 'fairy', sky1: [0.25, 0.18, 0.45], sky2: [0.95, 0.55, 0.6], hill: [0.18, 0.32, 0.3], accent: [1.0, 0.7, 0.95], moon: 1, variant: 1 },
    orangeCount: 18, stars: STAR_GOALS, balls: 11, pegs: fit(level2()),
  },
  {
    id: 2, name: 'Ember Hollow', subtitle: 'Lanterns in the scarlet wood', heroId: 'ember',
    theme: { bg: 'ember', sky1: [0.25, 0.06, 0.05], sky2: [0.95, 0.45, 0.15], hill: [0.18, 0.08, 0.06], accent: [1.0, 0.6, 0.2], moon: 0, variant: 2 },
    orangeCount: 20, stars: STAR_GOALS, balls: 10, pegs: fit(level3()),
  },
  {
    id: 3, name: 'Toadstool Glade', subtitle: 'Mushrooms taller than towers', heroId: 'grumble',
    theme: { bg: 'quarry', sky1: [0.38, 0.5, 0.55], sky2: [0.85, 0.82, 0.68], hill: [0.35, 0.33, 0.28], accent: [0.8, 1.0, 0.5], moon: 0, variant: 3 },
    orangeCount: 22, stars: STAR_GOALS, balls: 10, pegs: fit(level4()),
  },
  {
    id: 4, name: 'Lily Lagoon', subtitle: 'Bamboo, falls and ripples', heroId: 'bog',
    theme: { bg: 'lagoon', sky1: [0.08, 0.3, 0.42], sky2: [0.5, 0.88, 0.8], hill: [0.08, 0.36, 0.3], accent: [0.6, 1.0, 0.8], moon: 1, variant: 4 },
    orangeCount: 23, stars: STAR_GOALS, balls: 10, pegs: fit(level5()),
  },
  {
    id: 5, name: 'Glimmerwood', subtitle: 'Where fireflies hum in the dark', heroId: 'mossbeard',
    theme: { bg: 'cavern', sky1: [0.03, 0.03, 0.12], sky2: [0.3, 0.18, 0.5], hill: [0.08, 0.12, 0.1], accent: [0.75, 0.85, 1.0], moon: 1, variant: 5 },
    orangeCount: 25, stars: STAR_GOALS, balls: 10, pegs: fit(level6()),
  },
  {
    id: 6, name: 'Moonfall Falls', subtitle: 'Where the river pours into the night', heroId: 'lumi',
    theme: { bg: 'falls', sky1: [0.12, 0.12, 0.3], sky2: [0.45, 0.6, 0.9], hill: [0.1, 0.16, 0.3], accent: [0.6, 0.85, 1.0], moon: 1, variant: 4 },
    orangeCount: 25, stars: STAR_GOALS, balls: 10, pegs: fit(level7()),
  },
  {
    id: 7, name: 'Skyreach Peaks', subtitle: 'Above the clouds the wind sings', heroId: 'grumble',
    theme: { bg: 'peaks', sky1: [0.3, 0.7, 0.9], sky2: [0.95, 0.9, 0.85], hill: [0.4, 0.28, 0.35], accent: [1.0, 0.9, 0.75], moon: 0, variant: 0 },
    orangeCount: 26, stars: STAR_GOALS, balls: 10, pegs: fit(level8()),
  },
  {
    id: 8, name: 'Crystal Grotto', subtitle: 'Old bones, new light', heroId: 'ember',
    theme: { bg: 'grotto', sky1: [0.15, 0.15, 0.18], sky2: [0.5, 0.45, 0.6], hill: [0.2, 0.2, 0.22], accent: [0.75, 0.55, 1.0], moon: 0, variant: 7 },
    orangeCount: 27, stars: STAR_GOALS, balls: 10, pegs: fit(level9()),
  },
  {
    id: 9, name: 'Frostthorn Thicket', subtitle: 'The last frost before the bloom', heroId: 'thistle',
    theme: { bg: 'frost', sky1: [0.35, 0.55, 0.8], sky2: [0.85, 0.92, 1.0], hill: [0.25, 0.35, 0.5], accent: [0.8, 0.92, 1.0], moon: 1, variant: 6 },
    orangeCount: 28, stars: STAR_GOALS, balls: 10, pegs: fit(level10()),
  },
  {
    id: 10, name: 'Starlit Pines', subtitle: 'A unicorn grazes under the stars', heroId: 'starmane',
    theme: { bg: 'pines', sky1: [0.06, 0.1, 0.22], sky2: [0.3, 0.45, 0.6], hill: [0.08, 0.14, 0.22], accent: [0.75, 0.8, 1.0], moon: 1, variant: 5 },
    orangeCount: 28, stars: STAR_GOALS, balls: 10, pegs: fit(level11()),
  },
  {
    id: 11, name: 'Skyharbor Isles', subtitle: 'Islands drifting on the wind', heroId: 'fennick',
    theme: { bg: 'isles', sky1: [0.3, 0.55, 0.5], sky2: [0.9, 0.9, 0.7], hill: [0.3, 0.4, 0.25], accent: [0.95, 1.0, 0.7], moon: 0, variant: 0 },
    orangeCount: 29, stars: STAR_GOALS, balls: 10, pegs: fit(level12()),
  },
  {
    id: 12, name: 'Sunken Colosseum', subtitle: 'An old arena beneath the waves', heroId: 'nyx',
    theme: { bg: 'colosseum', sky1: [0.1, 0.45, 0.45], sky2: [0.6, 0.95, 0.85], hill: [0.15, 0.35, 0.3], accent: [0.6, 1.0, 0.9], moon: 0, variant: 4 },
    orangeCount: 29, stars: STAR_GOALS, balls: 10, pegs: fit(level13()),
  },
  {
    id: 13, name: 'Emberstone Canyon', subtitle: 'Red rock and rolling boulders', heroId: 'ember',
    theme: { bg: 'canyon', sky1: [0.4, 0.2, 0.12], sky2: [0.95, 0.7, 0.45], hill: [0.35, 0.18, 0.1], accent: [1.0, 0.7, 0.4], moon: 0, variant: 2 },
    orangeCount: 30, stars: STAR_GOALS, balls: 10, pegs: fit(level14()),
  },
  {
    id: 14, name: 'Cloudcrest Summit', subtitle: 'The crown of the grove', heroId: 'starmane',
    theme: { bg: 'summit', sky1: [0.35, 0.65, 0.8], sky2: [0.95, 0.85, 0.85], hill: [0.45, 0.3, 0.35], accent: [1.0, 0.9, 0.8], moon: 0, variant: 0 },
    orangeCount: 30, stars: STAR_GOALS, balls: 10, pegs: fit(level15()),
  },
  {
    id: 15, name: 'Barnacle Reef', subtitle: 'Where the old ship\'s wheel still turns', heroId: 'brine',
    theme: { bg: 'reef', sky1: [0.08, 0.35, 0.5], sky2: [0.5, 0.85, 0.9], hill: [0.1, 0.3, 0.35], accent: [0.55, 0.95, 1.0], moon: 0, variant: 4 },
    orangeCount: 24, stars: STAR_GOALS, balls: 10, pegs: fit(level16()),
  },
  {
    id: 16, name: 'Fortune Mill', subtitle: 'Round and round the lucky sails', heroId: 'roxy',
    theme: { bg: 'windmill', sky1: [0.4, 0.7, 0.9], sky2: [0.98, 0.88, 0.55], hill: [0.55, 0.45, 0.15], accent: [1.0, 0.9, 0.5], moon: 0, variant: 0 },
    orangeCount: 26, stars: STAR_GOALS, balls: 10, pegs: fit(level17()),
  },
  {
    id: 17, name: 'Warden\'s Watch', subtitle: 'Crack the crystal shields of the old fort', heroId: 'roxy',
    theme: { bg: 'warden', sky1: [0.4, 0.7, 0.9], sky2: [0.9, 0.95, 0.8], hill: [0.3, 0.55, 0.25], accent: [0.75, 0.92, 1.0], moon: 0, variant: 3 },
    orangeCount: 22, stars: STAR_GOALS, balls: 12, pegs: fit(level18()),
  },
  {
    id: 18, name: 'Mushroom Manor', subtitle: 'A house beneath a toadstool roof', heroId: 'starmane',
    theme: { bg: 'manor', sky1: [0.35, 0.72, 0.95], sky2: [0.9, 0.95, 0.8], hill: [0.3, 0.6, 0.25], accent: [1.0, 0.75, 0.45], moon: 0, variant: 0 },
    orangeCount: 24, stars: STAR_GOALS, balls: 10, pegs: fit(level19()),
  },
  {
    id: 19, name: 'Frostmill Ruins', subtitle: 'The old mill turns in the snow', heroId: 'nyx',
    theme: { bg: 'frostmill', sky1: [0.35, 0.4, 0.75], sky2: [0.85, 0.9, 1.0], hill: [0.3, 0.45, 0.7], accent: [0.8, 0.92, 1.0], moon: 1, variant: 6 },
    orangeCount: 25, stars: STAR_GOALS, balls: 10, pegs: fit(level20()),
  },
];
