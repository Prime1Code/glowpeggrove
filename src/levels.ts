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
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  heroId: string;
  music: 'meadow' | 'fairy' | 'ember' | 'glade' | 'lagoon' | 'glimmer';
  theme: { bg: 'meadow' | 'fairy' | 'ember' | 'quarry' | 'lagoon' | 'cavern'; sky1: [number, number, number]; sky2: [number, number, number]; hill: [number, number, number]; accent: [number, number, number]; moon: number; variant: number };
  orangeCount: number;
  balls: number;
  /** score needed for 1, 2 and 3 stars (the stage must be cleared) */
  stars: [number, number, number];
  pegs: PegDef[];
}

const TAU = Math.PI * 2;

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number, shape: 'round' | 'brick' = 'round', motion?: Motion): PegDef[] {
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

function ring(cx: number, cy: number, r: number, n: number, shape: 'round' | 'brick' = 'round', motion?: Motion, offset = 0): PegDef[] {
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

function line(x0: number, y0: number, x1: number, y1: number, n: number, shape: 'round' | 'brick' = 'round', motion?: Motion): PegDef[] {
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

function mirror(pegs: PegDef[]): PegDef[] {
  return pegs.map((p) => ({ ...p, x: FIELD_W - p.x, angle: p.angle !== undefined ? Math.PI - p.angle : undefined, bend: p.bend ? -p.bend : undefined }));
}


// ---------- overlap cleanup ----------
// Pegs are sampled as discs (round) or chains of discs along the (possibly
// curved) brick centre line, over the whole motion cycle. Any peg that would
// come closer than MIN_GAP to an earlier peg is dropped, so layouts never overlap.
const PEG_R_DEF = 0.24, BRICK_T_DEF = 0.3, MIN_GAP = 0.03;
function pegDiscs(d: PegDef, t: number): { x: number; y: number; r: number }[] {
  let x = d.x, y = d.y, ang = d.angle ?? 0;
  const m = d.motion;
  if (m?.type === 'orbit') {
    const a = m.speed * t, dx = d.x - m.cx, dy = d.y - m.cy;
    x = m.cx + dx * Math.cos(a) - dy * Math.sin(a); y = m.cy + dx * Math.sin(a) + dy * Math.cos(a); ang += a;
  } else if (m?.type === 'slide') {
    const k = Math.sin((t / m.period) * TAU + (m.phase ?? 0));
    x += m.dx * k; y += m.dy * k;
  }
  if (d.shape === 'round') return [{ x, y, r: PEG_R_DEF }];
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
function clean(pegs: PegDef[]): PegDef[] {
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
  for (const [cx, cy] of [[2.8, 11.2], [17.2, 11.2], [2.6, 3.2], [17.4, 3.2]] as const) {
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

export const LEVELS: LevelDef[] = [
  {
    id: 0, name: 'Mossy Meadow', subtitle: 'Where every journey begins', heroId: 'thistle', music: 'meadow',
    theme: { bg: 'meadow', sky1: [0.45, 0.72, 0.95], sky2: [0.98, 0.86, 0.62], hill: [0.25, 0.55, 0.25], accent: [1.0, 0.95, 0.6], moon: 0, variant: 0 },
    orangeCount: 14, stars: [50000, 110000, 180000], balls: 12, pegs: clean(level1()),
  },
  {
    id: 1, name: 'Fairy Ring', subtitle: 'Where the violet trees whisper', heroId: 'lumi', music: 'fairy',
    theme: { bg: 'fairy', sky1: [0.25, 0.18, 0.45], sky2: [0.95, 0.55, 0.6], hill: [0.18, 0.32, 0.3], accent: [1.0, 0.7, 0.95], moon: 1, variant: 1 },
    orangeCount: 18, stars: [55000, 120000, 195000], balls: 11, pegs: clean(level2()),
  },
  {
    id: 2, name: 'Ember Hollow', subtitle: 'Lanterns in the scarlet wood', heroId: 'ember', music: 'ember',
    theme: { bg: 'ember', sky1: [0.25, 0.06, 0.05], sky2: [0.95, 0.45, 0.15], hill: [0.18, 0.08, 0.06], accent: [1.0, 0.6, 0.2], moon: 0, variant: 2 },
    orangeCount: 20, stars: [60000, 130000, 210000], balls: 10, pegs: clean(level3()),
  },
  {
    id: 3, name: 'Toadstool Glade', subtitle: 'Mushrooms taller than towers', heroId: 'grumble', music: 'glade',
    theme: { bg: 'quarry', sky1: [0.38, 0.5, 0.55], sky2: [0.85, 0.82, 0.68], hill: [0.35, 0.33, 0.28], accent: [0.8, 1.0, 0.5], moon: 0, variant: 3 },
    orangeCount: 22, stars: [65000, 140000, 225000], balls: 10, pegs: clean(level4()),
  },
  {
    id: 4, name: 'Lily Lagoon', subtitle: 'Bamboo, falls and ripples', heroId: 'bog', music: 'lagoon',
    theme: { bg: 'lagoon', sky1: [0.08, 0.3, 0.42], sky2: [0.5, 0.88, 0.8], hill: [0.08, 0.36, 0.3], accent: [0.6, 1.0, 0.8], moon: 1, variant: 4 },
    orangeCount: 23, stars: [70000, 150000, 240000], balls: 10, pegs: clean(level5()),
  },
  {
    id: 5, name: 'Glimmerwood', subtitle: 'Where fireflies hum in the dark', heroId: 'mossbeard', music: 'glimmer',
    theme: { bg: 'cavern', sky1: [0.03, 0.03, 0.12], sky2: [0.3, 0.18, 0.5], hill: [0.08, 0.12, 0.1], accent: [0.75, 0.85, 1.0], moon: 1, variant: 5 },
    orangeCount: 25, stars: [75000, 160000, 260000], balls: 10, pegs: clean(level6()),
  },
];
