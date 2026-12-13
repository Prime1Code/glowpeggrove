// The Wildwood map's ground, painted once per run onto a canvas: a forest seen from above. Four seasons
// (a sunny glade, a fen of ponds, the thornwood, the violet hollow grove), clearings where the stops sit,
// worn grass along the trails, and trees, pines, rocks, flowers and ponds that keep clear of every path.
// Everything is drawn from the run's seed, so a run keeps its map; the trails themselves are SVG on top.

interface TerrainInput {
  w: number;
  h: number;
  seed: number;
  /** the stops (x, y, radius of their clearing) */
  spots: { x: number; y: number; r: number }[];
  /** every trail, as SVG path data */
  trails: string[];
  /** y of the borders glade|fen, fen|thornwood, thornwood|hollow */
  borders: [number, number, number];
}

type P = { x: number; y: number };
/** a small seeded random source (for drawing: the same seed paints the same picture) */
export const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ground, ground light, tree dark / mid / light, pine, accent
const BIOME = [
  { ground: '#67a53f', light: '#8cc456', dark: '#2f5a1c', mid: '#4b8a2c', hi: '#79bb46', pine: ['#24502a', '#33713a', '#4f9a4c'], out: '#1b3410' },
  { ground: '#4d8a5e', light: '#76b07a', dark: '#22524a', mid: '#2f7564', hi: '#58a68a', pine: ['#1d4a3e', '#2a6656', '#47907a'], out: '#13302a' },
  { ground: '#7a6a36', light: '#a08c4c', dark: '#4a2e1c', mid: '#7a3c22', hi: '#b0603a', pine: ['#33301a', '#4a4626', '#6c6a3a'], out: '#2a160c' },
  { ground: '#463e7e', light: '#6a5cb0', dark: '#2a1a5a', mid: '#4a2f8e', hi: '#7a5ad0', pine: ['#22184e', '#33276e', '#52449a'], out: '#160c34' },
];

/** Which season a point lies in (0 glade … 3 hollow). */
const biomeAt = (y: number, b: number[]) => (y > b[0] ? 0 : y > b[1] ? 1 : y > b[2] ? 2 : 3);

/** Paints the ground and resolves to an object URL of the picture. */
export function paintTerrain(o: TerrainInput, scale = 2): Promise<string | null> {
  const cv = document.createElement('canvas');
  cv.width = Math.round(o.w * scale); cv.height = Math.round(o.h * scale);
  const c = cv.getContext('2d');
  if (!c) return Promise.resolve(null);
  c.scale(scale, scale);
  const R = rng((o.seed % 100000) + 3);
  const B = o.borders;

  // --- ground: one colour per season, blending across each border ---
  const g = c.createLinearGradient(0, 0, 0, o.h);
  const stop = (y: number, col: string) => g.addColorStop(Math.min(1, Math.max(0, y / o.h)), col);
  stop(0, BIOME[3].ground); stop(B[2] - 30, BIOME[3].ground); stop(B[2] + 30, BIOME[2].ground);
  stop(B[1] - 35, BIOME[2].ground); stop(B[1] + 35, BIOME[1].ground);
  stop(B[0] - 35, BIOME[1].ground); stop(B[0] + 35, BIOME[0].ground); stop(o.h, BIOME[0].ground);
  c.fillStyle = g; c.fillRect(0, 0, o.w, o.h);
  // soft patches of lighter and darker ground
  for (let i = 0; i < 260; i++) {
    const x = R() * o.w, y = R() * o.h, r = 18 + R() * 55, bi = BIOME[biomeAt(y, B)];
    c.globalAlpha = 0.1 + R() * 0.12; c.fillStyle = R() < 0.5 ? bi.light : bi.dark;
    blob(c, x, y, r, R); c.fill();
  }
  c.globalAlpha = 1;

  // --- trail and clearing geometry, for keeping things off the paths ---
  const trailPts: P[] = [];
  const paths = o.trails.map((d) => new Path2D(d));
  for (const d of o.trails) trailPts.push(...samplePath(d, 7));
  const grid = new Map<string, P[]>();
  const key = (x: number, y: number) => `${Math.floor(x / 40)},${Math.floor(y / 40)}`;
  for (const p of trailPts) { const k = key(p.x, p.y); (grid.get(k) ?? grid.set(k, []).get(k)!).push(p); }
  const trailDist = (x: number, y: number) => {
    let best = 1e9;
    const gx = Math.floor(x / 40), gy = Math.floor(y / 40);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of grid.get(`${gx + i},${gy + j}`) ?? []) best = Math.min(best, Math.hypot(p.x - x, p.y - y));
    return best;
  };
  const spotDist = (x: number, y: number) => Math.min(...o.spots.map((s) => Math.hypot(s.x - x, s.y - y) - s.r));

  // --- clearings round the stops and worn grass along the trails ---
  for (const s of o.spots) {
    const bi = BIOME[biomeAt(s.y, B)], rg = c.createRadialGradient(s.x, s.y, s.r * 0.3, s.x, s.y, s.r * 1.25);
    rg.addColorStop(0, bi.light); rg.addColorStop(0.7, bi.light + 'aa'); rg.addColorStop(1, bi.light + '00');
    c.fillStyle = rg; c.beginPath(); c.arc(s.x, s.y, s.r * 1.25, 0, 6.283); c.fill();
  }
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(255, 246, 200, 0.16)'; c.lineWidth = 58; paths.forEach((p) => c.stroke(p));
  c.strokeStyle = 'rgba(40, 24, 8, 0.18)'; c.lineWidth = 40; paths.forEach((p) => c.stroke(p));

  // --- ground details by season ---
  const free = (x: number, y: number, m: number) => trailDist(x, y) > 22 + m && spotDist(x, y) > 8 + m;
  // glade: flowers and grass tufts
  for (let i = 0; i < 900; i++) {
    const x = R() * o.w, y = B[0] + R() * (o.h - B[0]);
    if (!free(x, y, 2)) continue;
    if (R() < 0.45) {
      c.fillStyle = ['#fff6d8', '#ffd84a', '#ff9ac0', '#c8a8ff'][Math.floor(R() * 4)];
      for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + (R() - 0.5) * 9, y + (R() - 0.5) * 9, 1.6 + R(), 0, 6.283); c.fill(); }
    } else tuft(c, x, y, BIOME[0].dark, R);
  }
  // fen: ponds with lily pads, reeds
  const ponds: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < 160 && ponds.length < 8; i++) {
    const r = 15 + R() * 15, x = 24 + R() * (o.w - 48), y = B[1] + 30 + R() * (B[0] - B[1] - 60);
    if (!free(x, y, r + 4) || ponds.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r + 14)) continue;
    ponds.push({ x, y, r });
    pond(c, x, y, r, R);
  }
  for (let i = 0; i < 500; i++) {
    const x = R() * o.w, y = B[1] + R() * (B[0] - B[1]);
    if (free(x, y, 2)) tuft(c, x, y, R() < 0.5 ? BIOME[1].dark : '#9ac46a', R);
  }
  // thornwood: brambles and fallen leaves
  for (let i = 0; i < 260; i++) {
    const x = R() * o.w, y = B[2] + R() * (B[1] - B[2]);
    if (!free(x, y, 6)) continue;
    if (R() < 0.35) bramble(c, x, y, R);
    else { c.fillStyle = ['#d0702a', '#e8a040', '#a03a20'][Math.floor(R() * 3)]; c.beginPath(); c.ellipse(x, y, 3, 1.8, R() * 3, 0, 6.283); c.fill(); }
  }
  // hollow grove: glowing mushrooms
  for (let i = 0; i < 160; i++) {
    const x = R() * o.w, y = R() * B[2];
    if (free(x, y, 4)) shroom(c, x, y, R);
  }
  // rocks everywhere
  for (let i = 0; i < 70; i++) {
    const x = R() * o.w, y = R() * o.h, r = 4 + R() * 8;
    if (free(x, y, r + 4)) rock(c, x, y, r, R);
  }

  // --- trees: dense at the edges, thinner in the middle, never on a trail or a clearing ---
  const trees: { x: number; y: number; r: number; b: number; pine: boolean }[] = [];
  for (let y = -10; y < o.h + 20; y += 17) for (let x = -10; x < o.w + 20; x += 17) {
    const tx = x + (R() - 0.5) * 14, ty = y + (R() - 0.5) * 14, b = biomeAt(ty, B);
    const r = (b === 3 ? 15 : b === 2 ? 12 : 13) + R() * 9;
    const edge = Math.min(tx, o.w - tx);
    const p = edge < 70 ? 0.9 : edge < 140 ? 0.55 : 0.32;
    if (R() > p) continue;
    if (trailDist(tx, ty) < 21 + r * 0.8 || spotDist(tx, ty) < r * 0.75 || ponds.some((q) => Math.hypot(q.x - tx, q.y - ty) < q.r + r * 0.6)) continue;
    trees.push({ x: tx, y: ty, r, b, pine: R() < (b === 2 ? 0.35 : b === 0 ? 0.22 : b === 1 ? 0.15 : 0.1) });
  }
  trees.sort((a, b) => a.y - b.y);
  for (const t of trees) (t.pine ? pine : tree)(c, t.x, t.y, t.r, BIOME[t.b], R, t.b === 3);

  // --- a soft vignette, so the map sits in the frame ---
  const v = c.createRadialGradient(o.w / 2, o.h / 2, o.w * 0.45, o.w / 2, o.h / 2, o.h * 0.62);
  v.addColorStop(0, 'rgba(10, 6, 20, 0)'); v.addColorStop(1, 'rgba(10, 6, 20, 0.35)');
  c.fillStyle = v; c.fillRect(0, 0, o.w, o.h);
  const side = c.createLinearGradient(0, 0, o.w, 0);
  side.addColorStop(0, 'rgba(8, 14, 6, 0.4)'); side.addColorStop(0.12, 'rgba(8, 14, 6, 0)'); side.addColorStop(0.88, 'rgba(8, 14, 6, 0)'); side.addColorStop(1, 'rgba(8, 14, 6, 0.4)');
  c.fillStyle = side; c.fillRect(0, 0, o.w, o.h);

  return new Promise((res) => cv.toBlob((b) => res(b ? URL.createObjectURL(b) : null), 'image/webp', 0.9));
}

/** points along SVG path data (M, Q and C segments, absolute) */
function samplePath(d: string, step: number): P[] {
  const n = d.match(/-?\d+(\.\d+)?/g)!.map(Number), cmds = d.match(/[MQC]/g)!;
  const out: P[] = [];
  let k = 0, x = 0, y = 0;
  for (const cmd of cmds) {
    if (cmd === 'M') { x = n[k++]; y = n[k++]; continue; }
    const pts = cmd === 'Q' ? [x, y, n[k++], n[k++], n[k++], n[k++]] : [x, y, n[k++], n[k++], n[k++], n[k++], n[k++], n[k++]];
    const ex = pts[pts.length - 2], ey = pts[pts.length - 1], len = Math.hypot(ex - x, ey - y), m = Math.max(2, Math.ceil(len / step));
    for (let i = 0; i <= m; i++) {
      const t = i / m, u = 1 - t;
      if (cmd === 'Q') out.push({ x: u * u * pts[0] + 2 * u * t * pts[2] + t * t * pts[4], y: u * u * pts[1] + 2 * u * t * pts[3] + t * t * pts[5] });
      else out.push({ x: u * u * u * pts[0] + 3 * u * u * t * pts[2] + 3 * u * t * t * pts[4] + t * t * t * pts[6], y: u * u * u * pts[1] + 3 * u * u * t * pts[3] + 3 * u * t * t * pts[5] + t * t * t * pts[7] });
    }
    x = ex; y = ey;
  }
  return out;
}

/** an irregular round shape */
function blob(c: CanvasRenderingContext2D, x: number, y: number, r: number, R: () => number, n = 9) {
  const a0 = R() * 6.283, k = Array.from({ length: n }, () => 0.78 + R() * 0.3);
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * 6.283, rr = r * k[i % n], px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) c.moveTo(px, py);
    else { const am = a0 + ((i - 0.5) / n) * 6.283, rm = r * (k[i % n] + k[i - 1]) / 2 * 1.05; c.quadraticCurveTo(x + Math.cos(am) * rm, y + Math.sin(am) * rm, px, py); }
  }
  c.closePath();
}

function tree(c: CanvasRenderingContext2D, x: number, y: number, r: number, b: typeof BIOME[0], R: () => number, glow: boolean) {
  // shadow, falling to the lower right
  c.fillStyle = 'rgba(10, 16, 6, 0.32)'; c.beginPath(); c.ellipse(x + r * 0.35, y + r * 0.45, r * 1.05, r * 0.95, 0, 0, 6.283); c.fill();
  const lobes: [number, number, number][] = [[x, y, r * 0.72]];
  const n = 6 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R() * 0.5; lobes.push([x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.48, r * (0.46 + R() * 0.14)]); }
  const shape = () => { c.beginPath(); for (const [lx, ly, lr] of lobes) { c.moveTo(lx + lr, ly); c.arc(lx, ly, lr, 0, 6.283); } };
  shape(); c.lineWidth = 3.2; c.strokeStyle = b.out; c.stroke();
  c.fillStyle = b.dark; c.fill();
  // the lit crown, up and to the left
  c.fillStyle = b.mid; c.beginPath();
  for (const [lx, ly, lr] of lobes) { const hx = lx - r * 0.1, hy = ly - r * 0.12, hr = lr * 0.78; c.moveTo(hx + hr, hy); c.arc(hx, hy, hr, 0, 6.283); }
  c.fill();
  c.fillStyle = b.hi; c.beginPath();
  for (const [lx, ly, lr] of lobes.slice(0, 4)) { const hx = lx - r * 0.24, hy = ly - r * 0.26, hr = lr * 0.42; c.moveTo(hx + hr, hy); c.arc(hx, hy, hr, 0, 6.283); }
  c.fill();
  if (glow && R() < 0.5) {
    c.fillStyle = '#c8f6ff';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + (R() - 0.5) * r * 1.2, y + (R() - 0.5) * r * 1.2, 1.4, 0, 6.283); c.fill(); }
  }
}

function pine(c: CanvasRenderingContext2D, x: number, y: number, r: number, b: typeof BIOME[0], R: () => number) {
  c.fillStyle = 'rgba(10, 16, 6, 0.32)'; c.beginPath(); c.ellipse(x + r * 0.35, y + r * 0.45, r, r * 0.9, 0, 0, 6.283); c.fill();
  const star = (rr: number, rot: number, col: string, line = 0) => {
    const n = 9; c.beginPath();
    for (let i = 0; i <= n * 2; i++) { const a = rot + (i / (n * 2)) * 6.283, q = i % 2 ? rr * 0.62 : rr; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    c.closePath();
    if (line) { c.lineWidth = line; c.strokeStyle = b.out; c.stroke(); }
    c.fillStyle = col; c.fill();
  };
  const rot = R() * 6;
  star(r, rot, b.pine[0], 3);
  star(r * 0.72, rot + 0.3, b.pine[1]);
  star(r * 0.42, rot + 0.6, b.pine[2]);
}

function tuft(c: CanvasRenderingContext2D, x: number, y: number, col: string, R: () => number) {
  c.strokeStyle = col; c.lineWidth = 1.4; c.lineCap = 'round'; c.globalAlpha = 0.7;
  c.beginPath();
  for (let i = -1; i <= 1; i++) { c.moveTo(x + i * 2, y + 2); c.lineTo(x + i * 3.4 + (R() - 0.5), y - 4 - R() * 2); }
  c.stroke(); c.globalAlpha = 1;
}

function pond(c: CanvasRenderingContext2D, x: number, y: number, r: number, R: () => number) {
  blob(c, x, y, r + 5, R, 8); c.fillStyle = '#8a7a4a'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#3a3018'; c.stroke();
  blob(c, x, y, r, R, 8); c.fillStyle = '#2f7fa6'; c.fill();
  c.fillStyle = '#4fa8cc'; blob(c, x - r * 0.15, y - r * 0.15, r * 0.7, R, 7); c.fill();
  c.strokeStyle = 'rgba(255, 255, 255, 0.55)'; c.lineWidth = 2; c.lineCap = 'round';
  c.beginPath(); c.arc(x - r * 0.1, y - r * 0.05, r * 0.55, 3.6, 4.5); c.stroke();
  for (let i = 0; i < 3; i++) {
    const a = R() * 6.283, d = r * (0.3 + R() * 0.45), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, pr = 4 + R() * 3;
    c.fillStyle = '#5fae4a'; c.strokeStyle = '#1e4a1a'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(px, py); c.arc(px, py, pr, a + 0.4, a + 6.0); c.closePath(); c.fill(); c.stroke();
    if (R() < 0.4) { c.fillStyle = '#ffb8d8'; c.beginPath(); c.arc(px, py, 1.8, 0, 6.283); c.fill(); }
  }
}

function bramble(c: CanvasRenderingContext2D, x: number, y: number, R: () => number) {
  c.strokeStyle = '#3a1a10'; c.lineWidth = 2; c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i < 4; i++) { const a = R() * 6.283, l = 6 + R() * 7; c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.6, y + Math.sin(a + 0.6) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l); }
  c.stroke();
  c.fillStyle = '#c0283a';
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + (R() - 0.5) * 12, y + (R() - 0.5) * 12, 1.8, 0, 6.283); c.fill(); }
}

function shroom(c: CanvasRenderingContext2D, x: number, y: number, R: () => number) {
  const col = R() < 0.5 ? '#7af0ff' : '#ff9ae8';
  c.globalAlpha = 0.28; c.fillStyle = col; c.beginPath(); c.arc(x, y, 7, 0, 6.283); c.fill(); c.globalAlpha = 1;
  c.fillStyle = col; c.strokeStyle = '#1a0c3a'; c.lineWidth = 1.2;
  c.beginPath(); c.arc(x, y, 2.6, 0, 6.283); c.fill(); c.stroke();
  if (R() < 0.6) { c.beginPath(); c.arc(x + 4, y + 3, 1.8, 0, 6.283); c.fill(); c.stroke(); }
}

function rock(c: CanvasRenderingContext2D, x: number, y: number, r: number, R: () => number) {
  c.fillStyle = 'rgba(10, 16, 6, 0.3)'; c.beginPath(); c.ellipse(x + r * 0.3, y + r * 0.4, r, r * 0.8, 0, 0, 6.283); c.fill();
  blob(c, x, y, r, R, 6); c.fillStyle = '#8a8a90'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#2a2a30'; c.stroke();
  c.fillStyle = '#b8b8c0'; blob(c, x - r * 0.25, y - r * 0.25, r * 0.5, R, 5); c.fill();
}
