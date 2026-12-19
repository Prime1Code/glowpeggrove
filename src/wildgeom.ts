// The Wildwood map's layout: where the stops stand, the shape of the trails between them and where a Wayside Stop
// finds room beside a trail. Shared by the map maker (wildwood.ts, which places the Wayside Stops) and the drawing
// (wildview.ts). Pure maths, no DOM.

export type Pt = { x: number; y: number };

export const MAP_W = 640;
export const BOSS_Y = 205;
/** the height of a Progress step on the map (step 0 at the bottom) */
export const stepY = (f: number) => 1670 - f * 150;
/** the camp the run sets out from */
export const START: Pt = { x: 320, y: stepY(0) + 148 };
export const MAP_H = START.y + 62;
/** the season borders (top of season I, II and III, which is the bottom of the boss grove) */
export const BORDER: [number, number, number] = [(stepY(2) + stepY(3)) / 2 - 20, (stepY(5) + stepY(6)) / 2 - 20, 345];
/** where the stops of a row stand across the map */
export const ROW_X: Record<number, number[]> = { 1: [320], 2: [200, 440], 3: [130, 320, 510], 4: [104, 248, 392, 536] };
/** a Wayside Stop's plinth radius on the map */
export const WAY_R = 21;
/** how far a Wayside Stop keeps from every other trail, stop and label (its plinth 26 and half a trail 12) */
export const WAY_CLEAR = 38;

/** the little random number source of the map's look (the same as wildterrain.ts's) */
const lcg = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** Where every stop stands: even lanes across the row, each nudged a little by the run's seed; the boss on top. */
export function nodePositions(rows: { length: number }[], seed: number): Pt[][] {
  const J = lcg((seed % 100000) + 7), last = rows.length - 1;
  return rows.map((row, f) => Array.from({ length: row.length }, (_, i) => {
    if (f === last) return { x: 320, y: BOSS_Y };
    const x = (ROW_X[row.length] ?? ROW_X[4])[i] ?? 320;
    return { x: x + (J() - 0.5) * 22, y: stepY(f) + (J() - 0.5) * 18 };
  }));
}

/** a trail: leaves a stop straight up and swings gently into the next one (a cubic curve) */
export function curveD(a: Pt, b: Pt) {
  const k = Math.abs(b.y - a.y) * 0.55;
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}C${a.x.toFixed(1)} ${(a.y - k).toFixed(1)} ${b.x.toFixed(1)} ${(b.y + k).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}
/** the point at t (0…1) on that trail, with the unit normal there */
export function curveAt(a: Pt, b: Pt, t: number) {
  const k = Math.abs(b.y - a.y) * 0.55, P1 = { x: a.x, y: a.y - k }, P2 = { x: b.x, y: b.y + k }, u = 1 - t;
  const x = u * u * u * a.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * b.x;
  const y = u * u * u * a.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * b.y;
  const dx = 3 * u * u * (P1.x - a.x) + 6 * u * t * (P2.x - P1.x) + 3 * t * t * (b.x - P2.x);
  const dy = 3 * u * u * (P1.y - a.y) + 6 * u * t * (P2.y - P1.y) + 3 * t * t * (b.y - P2.y);
  const L = Math.hypot(dx, dy) || 1;
  return { x, y, nx: -dy / L, ny: dx / L };
}
/** the short side path from a trail to its Wayside Stop */
export function spurD(a: Pt, p: Pt) {
  const mx = (a.x + p.x) / 2, my = (a.y + p.y) / 2 + 6;
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
}

/** every trail of the map as [from step, from node, to step, to node]; the first ones leave the camp (step -1) */
export function mapEdges(rows: { next: number[] }[][]): [number, number, number, number][] {
  const out: [number, number, number, number][] = rows[0].map((_, i) => [-1, 0, 0, i]);
  rows.forEach((row, f) => row.forEach((n, i) => n.next.forEach((j) => out.push([f, i, f + 1, j]))));
  return out;
}

export interface WaySpot { score: number; p: Pt; anchor: Pt }

/** Finds room for Wayside Stops beside the trails of a map (its rows already linked). */
export function wayPlacer(rows: { next: number[] }[][], seed: number) {
  const pos = nodePositions(rows, seed);
  const at = (f: number, i: number) => (f < 0 ? START : pos[f][i]);
  // samples of every trail, so a stop keeps clear of all the others
  const samples: (Pt & { e: string })[] = [];
  for (const [f, i, g, j] of mapEdges(rows)) for (let s = 0; s <= 20; s++) { const p = curveAt(at(f, i), at(g, j), s / 20); samples.push({ x: p.x, y: p.y, e: `${f}:${i}>${g}:${j}` }); }
  // the stops and their score plates below them
  const flat = pos.flat();
  const blocks = [...flat, ...flat.flatMap((q) => [-24, 0, 24].map((dx) => ({ x: q.x + dx, y: q.y + 56 })))];
  const OFF = 66;
  /** the spots beside each trail, with the room each has before any Wayside Stop stands (worked out once) */
  const cands = new Map<string, WaySpot[]>();
  const spots = (f: number, i: number, j: number, fixed?: { side: number; t: number }): WaySpot[] => {
    const id = `${f}:${i}>${f + 1}:${j}`, ck = fixed ? `${id}/${fixed.side}/${fixed.t}` : id;
    const known = cands.get(ck);
    if (known) return known;
    const a = at(f, i), b = at(f + 1, j);
    const others = samples.filter((q) => q.e !== id);
    const clear = (p: Pt) => { let m = 1e18; for (const q of others) { const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
    const out: WaySpot[] = [];
    for (const t of fixed ? [fixed.t] : [0.25, 0.32, 0.39, 0.46, 0.54, 0.61, 0.68, 0.75]) {
      const m = curveAt(a, b, t);
      for (const [s, off] of fixed ? [[fixed.side, OFF]] : [[-1, OFF], [1, OFF], [-1, 56], [1, 56], [-1, 80], [1, 80]]) {
        const p = fixed ? { x: m.x + off * 1.15 * s, y: m.y } : { x: m.x + m.nx * off * s, y: m.y + m.ny * off * s };
        if (p.x < 70 || p.x > MAP_W - 60) continue;
        // the stop and its side path keep clear of every other trail
        const spur = Math.min(...[0.45, 0.7].map((k) => clear({ x: m.x + (p.x - m.x) * k, y: m.y + (p.y - m.y) * k }))) + 14;
        const dN = blocks.reduce((mm, q) => Math.min(mm, Math.hypot(q.x - p.x, q.y - p.y)), 1e9);
        out.push({ score: Math.min(clear(p), spur, dN - 30), p, anchor: { x: m.x, y: m.y } });
      }
    }
    cands.set(ck, out);
    return out;
  };
  /** the best spot beside trail f:i > f+1:j (`placed`: Wayside Stops already standing). `fixed` puts it at the
   *  trail's middle, straight to one side (the choice before the boss). Its score is the room it has left. */
  const place = (f: number, i: number, j: number, placed: Pt[], fixed?: { side: number; t: number }): WaySpot => {
    let best: WaySpot | null = null;
    for (const c of spots(f, i, j, fixed)) {
      const dW = placed.reduce((mm, q) => Math.min(mm, Math.hypot(q.x - c.p.x, q.y - c.p.y) - 30), 1e9);
      const score = Math.min(c.score, dW);
      if (!best || score > best.score) best = { score, p: c.p, anchor: c.anchor };
    }
    const a = at(f, i);
    return best ?? { score: -1e9, p: a, anchor: a };
  };
  return { place };
}
