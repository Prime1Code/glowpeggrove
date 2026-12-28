// Wildwood Run's two big pictures, drawn as SVG: the trek map (a forest seen from above, painted once per run
// by wildterrain.ts, with wide sandy trails, stone plinths for the stops, mist over what lies ahead and the hero
// travelling along) and the skill tree
// (a glowing tree in the night grove whose pegs you light with Seeds of Light). Only static art: no tinting.

import { nextFrame } from './background';
import { paintTerrain, rng } from './wildterrain';
import { heroById, heroImg } from './heroes';
import { BRANCHES, SKILLS, waysOn, wayKey, trailKey, type RunState, type MapNode, type NodeKind, type Wayside } from './wildwood';
import { curveAt, BORDER, BOSS_Y, MAP_H as H, MAP_W as W, START, WAY_R, curveD, mapEdges, nodePositions, spurD, type Pt } from './wildgeom';

const BASE = import.meta.env.BASE_URL;
const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number | null | undefined>;
const el = (tag: string, a: Attrs = {}, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const k in a) if (a[k] !== null && a[k] !== undefined) e.setAttribute(k, String(a[k]));
  parent?.appendChild(e);
  return e;
};
const OUT = '#2a1204';

/** the game's pegs and coin, as images */
export const PEG_ART = {
  blue: `${BASE}ui/peg_blue.webp`, orange: `${BASE}ui/peg_orange.webp`, green: `${BASE}ui/peg_green.webp`, purple: `${BASE}ui/peg_purple.webp`,
  gold: `${BASE}ui/peg_gold.webp`, red: `${BASE}ui/peg_red.webp`, coin: `${BASE}hud/coin_win.webp`,
};
type PegArt = keyof typeof PEG_ART;
const ART = {
  ring: `${BASE}hud/hero_ring.webp`,
  lock: `${BASE}ui/lock.webp`, star: `${BASE}ui/star.webp`,
};

/** The hero ring on the map: 62 units across, plus the picture's room for the gem's glow (30 px round 300). */
const RING_BOX = { x: -37.2, y: -37.2, width: 74.4, height: 74.4 };

const SYMBOLS = `
  <symbol id="wv-flag" viewBox="-12 -12 24 24" overflow="visible"><path d="M-6 10V-10M-5.5-10 9-5.5-5.5-1Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-skull" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-10C-6.5-10-9-5.5-9-1.5c0 3 1.5 4.8 3.5 5.8V8h11V4.3C7.5 3.3 9 1.5 9-1.5 9-5.5 6.5-10 0-10ZM-3.6-4a2.4 2.4 0 1 0 .01 0ZM3.6-4a2.4 2.4 0 1 0 .01 0Z" fill-rule="evenodd"/></symbol>
  <symbol id="wv-drop" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-11C-3-5-8-1.5-8 3.5a8 8 0 0 0 16 0C8-1.5 3-5 0-11Z"/></symbol>
  <symbol id="wv-gate" viewBox="-12 -12 24 24" overflow="visible"><path d="M-11-10Q0-13 11-10V-6.5Q0-9-11-6.5ZM-8-4h16v2.6H-8ZM-7-7h3v18h-3ZM4-7h3v18H4Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-crown" viewBox="-12 -12 24 24" overflow="visible"><path d="M-10 6-11.5-7-5-1 0-10 5-1 11.5-7 10 6ZM-10 7.5h20v3.2h-20Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-bag" viewBox="-12 -12 24 24" overflow="visible"><path d="M-4.5-11h9L2.5-6.5h-5ZM-3-6.5h6C8-3.5 10.5 1.5 10.5 5c0 3.6-2.6 5.5-6 5.5h-9C-7.9 10.5-10.5 8.6-10.5 5-10.5 1.5-8-3.5-3-6.5Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-ball" viewBox="-12 -12 24 24" overflow="visible"><circle r="9"/></symbol>
  <symbol id="wv-gem" viewBox="-12 -12 24 24" overflow="visible"><path d="M-6-8H6L10-3 0 10-10-3Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-coin" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-11 2.2-4 8-7.8 4.2-2 11 0 4.2 2 8 7.8 2.2 4 0 11-2.2 4-8 7.8-4.2 2-11 0-4.2-2-8-7.8-2.2-4Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-flame" viewBox="-12 -12 24 24" overflow="visible"><path d="M1-11C3-6 9-3.5 9 3a9 8 0 0 1-18 0c0-4 2.5-6.5 4-8 0 3 1.5 4.5 3 5C-1-4-1-8 1-11Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-seed" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-11C1.2-3 3-1.2 11 0 3 1.2 1.2 3 0 11-1.2 3-3 1.2-11 0-3-1.2-1.2-3 0-11Z" stroke-linejoin="round"/></symbol>
  <filter id="wv-blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="wv-soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3"/></filter>
  <filter id="wv-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="wv-cloud" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="14"/></filter>
  <filter id="wv-grey"><feColorMatrix type="matrix" values="0.21 0.5 0.07 0 0.02  0.21 0.5 0.07 0 0.02  0.21 0.5 0.07 0 0.04  0 0 0 1 0"/></filter>`;

const peg = (p: Element, art: PegArt, r: number) => el('image', { href: PEG_ART[art], x: -r, y: -r, width: 2 * r, height: 2 * r }, p);
const icon = (p: Element, id: string, size: number, a: Attrs = {}) => el('use', { href: '#wv-' + id, x: -size / 2, y: -size / 2, width: size, height: size, fill: '#fff', stroke: '#1e1250', 'stroke-width': 2.6, 'paint-order': 'stroke', 'stroke-linecap': 'round', ...a }, p);
const txt = (p: Element, s: string, a: Attrs) => { const t = el('text', { 'text-anchor': 'middle', 'font-family': 'Lilita One, sans-serif', fill: '#fff', stroke: '#1e1250', 'paint-order': 'stroke', ...a }, p); t.textContent = s; return t; };
/** a name plate on the map: a dark pill with a golden rim */
const plaque = (g: Element, label: string) => {
  const w = 30 + label.length * 8.4;
  el('rect', { x: -w / 2 + 2, y: -11, width: w, height: 28, rx: 14, fill: '#000', opacity: 0.3 }, g);
  el('rect', { x: -w / 2, y: -14, width: w, height: 28, rx: 14, fill: '#2a1650', stroke: '#f0c45a', 'stroke-width': 2.5 }, g);
  txt(g, label, { y: 5.5, 'font-size': 15, fill: '#fff', stroke: '#1e1250', 'stroke-width': 3, 'letter-spacing': 0.4 });
};
const keyable = (g: Element, fn: () => void) => {
  g.addEventListener('click', fn);
  g.addEventListener('keydown', (e) => { const k = (e as KeyboardEvent).key; if (k === 'Enter' || k === ' ') { e.preventDefault(); fn(); } });
};

/* ================================ THE MAP ================================ */

export const NODE_ART: Record<NodeKind, { peg: PegArt; icon: string | null }> = {
  stage: { peg: 'blue', icon: 'flag' }, elite: { peg: 'red', icon: 'skull' }, shop: { peg: 'gold', icon: 'bag' },
  shrine: { peg: 'green', icon: 'gate' }, boss: { peg: 'orange', icon: 'crown' },
};
export const SEASONS = [
  { name: 'Mossy Glade', steps: [0, 2], bg: 'meadow' },
  { name: 'Glimmer Fen', steps: [3, 5], bg: 'cavern' },
  { name: 'Thornwood', steps: [6, 8], bg: 'ember' },
  { name: 'The Hollow Grove', steps: [9, 9], bg: 'fairy' },
];
export const seasonOf = (progress: number) => SEASONS.findIndex((c) => Math.max(0, progress) <= c.steps[1]);

/** a stop on the map; `way`: the Wayside Stop (its wayKey) beside a trail from stop i of step f */
export interface MapPick { f: number; i: number; way?: string }
interface MapOpts {
  /** the node the player looks at (null: the one they stand on) */
  sel: MapPick | null;
  bossName: string;
  target(n: MapNode): number;
  /** the score a played stop left (null: none kept, e.g. played before build 136) */
  result?(f: number, i: number): number | null;
  onSelect(p: MapPick | null): void;
  /** a Wayside Stop tapped (its trail and the stop) */
  onWay?(f: number, i: number, w: Wayside): void;
}
/** a played level's score on the map: 43,210 → 43.2K */
const scoreK = (v: number) => `${(Math.floor(v / 100) / 10).toFixed(1)}K`;

export class WildMap {
  readonly svg: SVGSVGElement;
  private pos: { x: number; y: number }[][];
  private busy = false;
  private hero: SVGGElement | null = null;
  private lastZ = 0;
  private groundUrl: string | null = null;
  private onResize = () => { if (this.z() !== this.lastZ && !this.busy) this.render(); };

  constructor(private R: RunState, private o: MapOpts, heroSrc: string) {
    this.svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wm-svg', role: 'img', 'aria-label': 'Wildwood map' }) as SVGSVGElement;
    // node positions: even lanes across the row, each step nudged a little by the run's seed
    this.pos = nodePositions(R.map, R.seed);
    this.build(heroSrc);
    window.addEventListener('resize', this.onResize);
  }
  dispose() { window.removeEventListener('resize', this.onResize); if (this.groundUrl) URL.revokeObjectURL(this.groundUrl); }

  /** bigger pegs when the map is phone-narrow */
  private z() { const w = this.svg.clientWidth || W; return w < 460 ? 1.4 : 1; }
  private at(f: number, i: number) { return f < 0 ? START : this.pos[f][i]; }
  private walked(): { f: number; i: number }[] {
    const p = this.R.path ?? [];
    const out = p.map((i, f) => ({ f, i }));
    if (this.R.progress >= 0 && (out.length !== this.R.progress + 1 || out[this.R.progress].i !== this.R.node)) return [{ f: this.R.progress, i: this.R.node }];
    return out;
  }
  private reach() { const R = this.R; return new Set((R.progress < 0 ? R.map[0].map((_, i) => i) : R.map[R.progress][R.node].next).map((i) => `${R.progress + 1}:${i}`)); }
  private known(f: number, i: number) {
    const R = this.R;
    return f === R.map.length - 1 || seasonOf(f) <= seasonOf(R.progress) || this.reach().has(`${f}:${i}`) || this.walked().some((w) => w.f === f && w.i === i);
  }
  /** a trail: leaves a stop straight up and swings gently into the next one */
  private curve(a: Pt, b: Pt) { return curveD(a, b); }
  private edges() { return mapEdges(this.R.map); }
  /** every Wayside Stop of the map with its trail */
  private ways() { return this.R.map.flatMap((row, f) => row.flatMap((n, i) => (n.ways ?? []).map((w) => ({ f, i, w, key: wayKey(f, i, w) })))); }
  /** where the hero stands: on the trail at the last Wayside Stop met on the way, else at their stop */
  private heroAt(): Pt {
    const R = this.R, T = R.trail;
    if (T && T.f === R.progress + 1) {
      const met = waysOn(R, R.progress, R.node, T.i).filter((w) => R.ways?.[wayKey(R.progress, R.node, w)] !== undefined);
      if (met.length) { const w = met[met.length - 1]; return { x: w.ax, y: w.ay }; }
      if (R.ambush === trailKey(R.progress, R.node, T.i)) return this.mid(T.i);
    }
    return this.at(R.progress, R.node);
  }

  /** the middle of the trail from the player's stop to stop `j` of the next step (an ambush) */
  mid(j: number): Pt { const R = this.R, p = curveAt(this.at(R.progress, R.node), this.at(R.progress + 1, j), 0.5); return { x: p.x, y: p.y }; }

  private build(heroSrc: string) {
    const svg = this.svg;
    const defs = el('defs', {}, svg);
    defs.innerHTML = SYMBOLS + `
      <radialGradient id="wm-vign" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#0a0418" stop-opacity="0"/><stop offset="1" stop-color="#0a0418" stop-opacity=".7"/></radialGradient>
      <radialGradient id="wm-boss"><stop offset="0" stop-color="#ffb03a" stop-opacity=".75"/><stop offset=".45" stop-color="#ff5a8a" stop-opacity=".3"/><stop offset="1" stop-color="#ff5a8a" stop-opacity="0"/></radialGradient>
      <radialGradient id="wm-fire"><stop offset="0" stop-color="#ffc85a" stop-opacity=".8"/><stop offset="1" stop-color="#ffc85a" stop-opacity="0"/></radialGradient>
      <linearGradient id="wm-mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ddd2fa" stop-opacity=".66"/><stop offset=".8" stop-color="#ddd2fa" stop-opacity=".56"/><stop offset="1" stop-color="#ddd2fa" stop-opacity="0"/></linearGradient>
      <clipPath id="wm-face"><circle r="23"/></clipPath>`;
    // the ground: a forest from above, painted once for this run (a plain ground colour until it is ready)
    el('rect', { width: W, height: H, fill: '#4f7a3a' }, svg);
    const ground = el('image', { x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none', opacity: 0 }, svg);
    const spots = this.pos.flatMap((row, f) => row.map((p) => ({ ...p, r: f === this.R.map.length - 1 ? 105 : 52 })));
    spots.push({ ...START, r: 58 });
    const ways = this.ways();
    ways.forEach(({ w }) => spots.push({ x: w.x, y: w.y, r: 34 }));
    const trails = [...this.edges().map(([f, i, g, j]) => this.curve(this.at(f, i), this.at(g, j))), ...ways.map(({ w }) => spurD({ x: w.ax, y: w.ay }, w))];
    void paintTerrain({ w: W, h: H, seed: this.R.seed, spots, trails, borders: BORDER }).then((url) => {
      if (!url) return;
      this.groundUrl = url;
      ground.setAttribute('href', url);
      (ground as SVGElement).style.transition = 'opacity .4s';
      requestAnimationFrame(() => ground.setAttribute('opacity', '1'));
    });
    // the boss's ring of standing stones
    const ring = el('g', { transform: `translate(320 ${BOSS_Y})` }, svg);
    el('circle', { r: 112, fill: 'url(#wm-boss)' }, ring);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * 6.283 + 0.31, x = Math.cos(a) * 96, y = Math.sin(a) * 84;
      el('ellipse', { cx: x + 4, cy: y + 6, rx: 9, ry: 7, fill: '#000', opacity: 0.3 }, ring);
      el('rect', { x: x - 8, y: y - 9, width: 16, height: 18, rx: 6, fill: '#8f8aa8', stroke: '#1a1430', 'stroke-width': 2.5 }, ring);
      el('rect', { x: x - 4.5, y: y - 6, width: 7, height: 6, rx: 3, fill: '#c8c4e0' }, ring);
      el('circle', { class: 'wv-fly', cx: x, cy: y + 1, r: 2.2, fill: '#9ff0ff', filter: 'url(#wv-glow)', style: `animation-delay:${(k * 0.23).toFixed(2)}s` }, ring);
    }
    const F = rng(5);
    for (let i = 0; i < 22; i++) el('circle', { class: 'wv-fly', cx: F() * W, cy: 30 + F() * (BORDER[2] - 40), r: 1.8 + F() * 1.6, fill: '#fff59a', filter: 'url(#wv-glow)', style: `animation-delay:${(F() * 2.4).toFixed(2)}s` }, svg);
    // the camp you set out from, seen from above
    const camp = el('g', { transform: `translate(${START.x} ${START.y})` }, svg);
    el('circle', { r: 64, fill: 'url(#wm-fire)' }, camp);
    for (let a = 0; a < 9; a++) el('circle', { cx: Math.cos((a / 9) * 6.283) * 21, cy: Math.sin((a / 9) * 6.283) * 21, r: 6, fill: '#9a96a4', stroke: '#2a2430', 'stroke-width': 2.2 }, camp);
    el('path', { d: 'M-16-10 16 10M-16 10 16-10', stroke: '#5a3212', 'stroke-width': 7, 'stroke-linecap': 'round' }, camp);
    el('path', { d: 'M-16-10 16 10M-16 10 16-10', stroke: '#8a5a2a', 'stroke-width': 3, 'stroke-linecap': 'round' }, camp);
    const fl = el('g', { class: 'wv-flame' }, camp);
    el('circle', { r: 11, fill: '#ff8a1a', stroke: '#8a2a00', 'stroke-width': 2 }, fl);
    el('circle', { r: 6, fill: '#ffe27a' }, fl);
    // two tents by the fire
    for (const [tx, ty, rot] of [[-56, 16, -15], [56, 14, 20]] as const) {
      const t = el('g', { transform: `translate(${tx} ${ty}) rotate(${rot})` }, camp);
      el('path', { d: 'M-13-15 13-15 15 15-15 15Z', fill: '#000', opacity: 0.25, transform: 'translate(4 5)' }, t);
      el('path', { d: 'M-13-15 13-15 15 15-15 15Z', fill: '#c8643a', stroke: '#4a1a0a', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, t);
      el('path', { d: 'M0-15V15', stroke: '#7a2a14', 'stroke-width': 2.5 }, t);
      el('path', { d: 'M-13-15 0-15 1 15-15 15Z', fill: '#e88a52' }, t);
    }
    for (const L of ['trails', 'mist', 'nodes', 'banners', 'top']) el('g', { class: 'wm-' + L }, svg);
    const bn = svg.querySelector('.wm-banners')!;
    // season names stand upright in the forest strip at the left edge, in the middle of their forest colour
    const mids = [(BORDER[0] + H) / 2, (BORDER[1] + BORDER[0]) / 2, (BORDER[2] + BORDER[1]) / 2, BORDER[2] / 2];
    SEASONS.forEach((season, si) => {
      const g = el('g', { class: 'wm-bnr', 'data-x': 22, 'data-y': mids[si] }, bn);
      plaque(el('g', { transform: 'rotate(-90)' }, g), `Season ${['I', 'II', 'III', 'IV'][si]} · ${season.name}`);
    });
    // soft mist over the seasons not reached yet
    const mg = svg.querySelector('.wm-mist')!;
    [1, 2, 3].forEach((si) => {
      const bottom = BORDER[si - 1], top = si === 3 ? 0 : BORDER[si];
      const g = el('g', { class: 'wm-fog', 'data-season': si }, mg);
      el('rect', { x: 0, y: top, width: W, height: bottom - top + 50, fill: 'url(#wm-mist)', opacity: si === 3 ? 0.5 : 1 }, g);
      const M = rng(si * 31), drift = el('g', { class: 'wv-drift', style: `animation-delay:-${si * 3}s` }, g);
      for (let x = -60; x < W + 80; x += 70 + M() * 40) el('ellipse', { cx: x, cy: bottom + 10 + M() * 20, rx: 70 + M() * 40, ry: 26 + M() * 12, fill: '#fbf8ff', opacity: 0.9, filter: 'url(#wv-cloud)' }, drift);
    });
    // the hero token
    const h = el('g', { class: 'wm-hero' }, svg.querySelector('.wm-top')!) as SVGGElement, b = el('g', { class: 'wv-bob' }, h);
    el('path', { d: 'M-8-24 0-12 8-24Z', fill: '#e8b64a', stroke: OUT, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, b);
    const face = el('g', { transform: 'translate(0 -50)' }, b);
    el('circle', { r: 24, fill: '#2a1550' }, face);
    el('image', { class: 'wm-face', href: heroSrc, x: -24, y: -24, width: 48, height: 48, 'clip-path': 'url(#wm-face)', preserveAspectRatio: 'xMidYMid slice' }, face);
    el('image', { href: ART.ring, ...RING_BOX }, face);
    this.hero = h;
  }

  select(p: MapPick | null) { this.o.sel = p; this.render(); }

  setHero(src: string) { this.svg.querySelector('.wm-face')?.setAttribute('href', src); }

  /** Co-op: the friend's token at the stop they stand on (a little smaller, with their name; beside the hero
   *  when both stand on one stop). null takes it away. */
  private mate: SVGGElement | null = null;
  private mateAt: { f: number; i: number } | null = null;
  setPartner(p: { f: number; i: number; src: string; name: string } | null) {
    if (!p || p.f >= this.pos.length || (p.f >= 0 && !this.pos[p.f]?.[p.i])) { this.mate?.remove(); this.mate = null; this.mateAt = null; return; }
    if (!this.mate) {
      const h = el('g', { class: 'wm-mate' }) as SVGGElement, b = el('g', { class: 'wv-bob', style: 'animation-delay:-0.7s' }, h);
      this.svg.querySelector('.wm-top')!.insertBefore(h, this.hero);
      el('path', { d: 'M-7-22 0-11 7-22Z', fill: '#7fd8ff', stroke: OUT, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, b);
      const face = el('g', { transform: 'translate(0 -44) scale(0.82)' }, b);
      el('circle', { r: 24, fill: '#2a1550' }, face);
      el('image', { class: 'wm-mface', x: -24, y: -24, width: 48, height: 48, 'clip-path': 'url(#wm-face)', preserveAspectRatio: 'xMidYMid slice' }, face);
      el('image', { href: ART.ring, ...RING_BOX }, face);
      txt(b, '', { class: 'wm-mname', y: -76, 'font-size': 14, 'stroke-width': 3.5 });
      this.mate = h;
    }
    // set again only when changed (it comes with every status of the friend; a picture set anew can blink)
    const face = this.mate.querySelector('.wm-mface')!, nm = this.mate.querySelector('.wm-mname')!;
    if (face.getAttribute('href') !== p.src) face.setAttribute('href', p.src);
    const n = p.name.length > 14 ? `${p.name.slice(0, 13)}…` : p.name;
    if (nm.textContent !== n) nm.textContent = n;
    this.mateAt = { f: p.f, i: p.i };
    this.placeMate();
  }
  private placeMate(z = this.z()) {
    if (!this.mate || !this.mateAt) return;
    const { f, i } = this.mateAt, a = this.at(f, i);
    const same = f === this.R.progress && (f < 0 || i === this.R.node);
    this.mate.setAttribute('transform', `translate(${(a.x + (same ? 46 * z : 0)).toFixed(1)} ${a.y.toFixed(1)}) scale(${z})`);
  }

  render() {
    const R = this.R, svg = this.svg, z = this.z(), next = this.reach(), walked = this.walked(), curSeason = seasonOf(R.progress);
    this.lastZ = z;
    svg.querySelectorAll<SVGGElement>('.wm-bnr').forEach((b) => b.setAttribute('transform', `translate(${b.dataset.x} ${b.dataset.y}) scale(${Math.min(1.2, z)})`));
    const isWalked = (f: number, i: number) => walked.some((w) => w.f === f && w.i === i);
    const tg = svg.querySelector('.wm-trails')!; tg.innerHTML = '';
    // wide sandy trails in layers (rim, sand, a lighter middle), so crossings at the stops merge cleanly;
    // walked trails glow golden with footsteps, the next ones carry marching lights
    const layers = ['rim', 'sand', 'mid', 'glow', 'top'].map((k) => el('g', { class: 'wm-t-' + k }, tg));
    /** one trail in all its layers; `narrow`: the side path to a Wayside Stop */
    const trail = (d: string, w: boolean, nx: boolean, id: string | null, narrow = false) => {
      const k = narrow ? 0.62 : 1;
      el('path', { d, fill: 'none', stroke: '#3a220c', 'stroke-width': 32 * k, 'stroke-linecap': 'round', opacity: 0.8 }, layers[0]);
      el('path', { d, fill: 'none', stroke: w ? '#e8c37a' : '#d2ad6c', 'stroke-width': 25 * k, 'stroke-linecap': 'round' }, layers[1]);
      el('path', { d, fill: 'none', stroke: w ? '#f6dc9e' : '#e2c48a', 'stroke-width': 11 * k, 'stroke-linecap': 'round', opacity: 0.85 }, layers[2]);
      if (w) el('path', { d, fill: 'none', stroke: '#ffd84a', 'stroke-width': 30 * k, 'stroke-linecap': 'round', opacity: 0.35, filter: 'url(#wv-soft)' }, layers[3]);
      el('path', {
        d, 'data-e': id, fill: 'none', class: nx ? 'wv-march' : null, 'stroke-linecap': 'round',
        stroke: w ? '#a8743a' : nx ? '#ffe45a' : '#b89058', 'stroke-width': w ? 5 : nx ? 9 : 4, 'stroke-dasharray': w ? '5 11' : nx ? '0.1 17' : '0.1 13',
        opacity: w ? 0.9 : nx ? 1 : 0.55, filter: nx ? 'url(#wv-glow)' : null,
      }, layers[4]);
    };
    for (const [f, i, g, j] of this.edges()) {
      const w = isWalked(g, j) && (f < 0 || isWalked(f, i));
      const nx = f === R.progress && (f < 0 || i === R.node);
      trail(this.curve(this.at(f, i), this.at(g, j)), w, nx, `${f}:${i}>${g}:${j}`);
    }
    const ways = this.ways();
    for (const { w, key } of ways) trail(spurD({ x: w.ax, y: w.ay }, w), R.ways?.[key] === 1, false, null, true);
    const ng = svg.querySelector('.wm-nodes')!; ng.innerHTML = '';
    R.map.forEach((row, f) => row.forEach((n, i) => {
      const p = this.pos[f][i], art = NODE_ART[n.kind], boss = n.kind === 'boss', show = this.known(f, i);
      const can = next.has(`${f}:${i}`), here = f === R.progress && i === R.node, done = isWalked(f, i) && !here;
      const sel = this.o.sel?.f === f && this.o.sel?.i === i && !this.o.sel.way;
      const r = boss ? 52 : n.kind === 'elite' ? 36 : 30;
      const g = el('g', { class: 'wm-node' + (can ? ' reach' : '') + (sel ? ' sel' : ''), transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${z})`, tabindex: 0, role: 'button', 'aria-label': show ? n.kind : 'unknown' }, ng);
      if (done || here) el('circle', { r: r + 12, fill: '#fff2a0', opacity: 0.7, filter: 'url(#wv-blur)' }, g);
      if (can) el('circle', { class: 'wv-halo', r: r + 7, fill: 'none', stroke: '#ffd23a', 'stroke-width': 4 }, g);
      el('circle', { class: 'wv-ringsel', r: r + 11, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '6 5' }, g);
      el('ellipse', { rx: r * 0.95, ry: r * 0.42, cy: r * 0.9, fill: '#000', opacity: 0.5, filter: 'url(#wv-soft)' }, g);
      if (show) {
        el('circle', { r: r + 7, fill: '#8a8070', stroke: '#2e2418', 'stroke-width': 3 }, g);
        el('circle', { r: r + 3, fill: 'none', stroke: can || here ? '#ffd76a' : '#b8ac94', 'stroke-width': 3 }, g);
        peg(g, art.peg, r);
        if (art.icon) icon(g, art.icon, boss ? 48 : 28);
        if (n.target && !done && !here) {
          el('rect', { x: -26, y: r + 8, width: 52, height: 22, rx: 11, fill: '#2a1650', stroke: '#f0c45a', 'stroke-width': 2.2 }, g);
          txt(g, `${Math.round(this.o.target(n) / 1000)}k`, { y: r + 24.5, 'font-size': 15, fill: '#ffe39a', 'stroke-width': 3, 'letter-spacing': 0.4 });
        }
        // a played level: its score where the target stood (green rim: done)
        const got = done || here ? this.o.result?.(f, i) ?? null : null;
        if (got !== null) {
          const label = scoreK(got), w = 16 + label.length * 8.6;
          el('rect', { x: -w / 2, y: r + 8, width: w, height: 22, rx: 11, fill: '#163a1a', stroke: '#7ee06a', 'stroke-width': 2.2 }, g);
          txt(g, label, { y: r + 24.5, 'font-size': 15, fill: '#d8ffc8', 'stroke-width': 3, 'letter-spacing': 0.4 });
        }
        if (done) {
          el('circle', { cx: r * 0.7, cy: r * 0.7, r: 10, fill: '#4fe04a', stroke: '#0a3a08', 'stroke-width': 2.5 }, g);
          el('path', { d: `M${r * 0.7 - 5} ${r * 0.7}l3.5 3.5 6-7`, stroke: '#fff', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        }
      } else {
        el('circle', { r: r + 7, fill: '#8a8070', stroke: '#2e2418', 'stroke-width': 3, opacity: 0.85 }, g);
        el('circle', { r: r - 1, fill: '#5a5266', stroke: '#2e2418', 'stroke-width': 2 }, g);
        txt(g, '?', { y: 9, 'font-size': 24, fill: '#f4efff', 'stroke-width': 3 });
      }
      if (boss) {
        const bn = el('g', { transform: `translate(0 ${-r - 38})` }, g);
        plaque(bn, this.o.bossName);
      }
      keyable(g, () => { if (!this.busy) this.o.onSelect(here ? null : { f, i }); });
    }));
    // Wayside Stops: a smaller plinth beside the trail; grey once walked past, a tick once stopped at, a dashed
    // golden ring where the next trails lead past
    const last = R.map.length - 1;
    for (const { f, i, w, key } of ways) {
      const met = R.ways?.[key], passed = met === 0, visited = met === 1;
      const show = seasonOf(f + 1) <= curSeason || f === R.progress || f === last - 1 || met !== undefined;
      const onNext = f === R.progress && i === R.node && met === undefined;
      const r = WAY_R;
      const g = el('g', { class: 'wm-node wm-way' + (this.o.sel?.way === key ? ' sel' : ''), transform: `translate(${w.x.toFixed(1)} ${w.y.toFixed(1)}) scale(${z})`, tabindex: 0, role: 'button', 'aria-label': show ? `wayside ${w.kind}` : 'unknown', filter: passed ? 'url(#wv-grey)' : null }, ng);
      el('circle', { class: 'wv-ringsel', r: r + 10, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '6 5' }, g);
      if (onNext) el('circle', { r: r + 6, fill: 'none', stroke: '#ffd23a', 'stroke-width': 3, 'stroke-dasharray': '5 4' }, g);
      el('ellipse', { rx: r * 0.95, ry: r * 0.42, cy: r * 0.9, fill: '#000', opacity: 0.5, filter: 'url(#wv-soft)' }, g);
      if (show) {
        el('circle', { r: r + 5, fill: '#8a8070', stroke: '#2e2418', 'stroke-width': 2.5 }, g);
        el('circle', { r: r + 2, fill: 'none', stroke: onNext ? '#ffd76a' : '#b8ac94', 'stroke-width': 2 }, g);
        if (w.kind === 'rival') {
          // the rival's face as on the hero's token, their name plate above
          const k = (r + 2) / 24, face = el('g', { transform: `scale(${k.toFixed(3)})` }, g);
          el('circle', { r: 24, fill: '#2a1550' }, face);
          if (w.hero) el('image', { href: heroImg(heroById(w.hero)), x: -24, y: -24, width: 48, height: 48, 'clip-path': 'url(#wm-face)', preserveAspectRatio: 'xMidYMid slice' }, face);
          el('image', { href: ART.ring, ...RING_BOX }, face);
          plaque(el('g', { transform: `translate(0 ${-r - 15}) scale(.78)` }, g), 'Rival');
        } else {
          peg(g, NODE_ART[w.kind].peg, r);
          icon(g, NODE_ART[w.kind].icon!, 20);
        }
        if (visited) {
          el('circle', { cx: r * 0.75, cy: r * 0.75, r: 8, fill: '#4fe04a', stroke: '#0a3a08', 'stroke-width': 2 }, g);
          el('path', { d: `M${r * 0.75 - 4} ${r * 0.75}l3 3 5-6`, stroke: '#fff', 'stroke-width': 2.5, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        }
      } else {
        el('circle', { r: r + 5, fill: '#8a8070', stroke: '#2e2418', 'stroke-width': 2.5, opacity: 0.85 }, g);
        el('circle', { r: r - 1, fill: '#5a5266', stroke: '#2e2418', 'stroke-width': 2 }, g);
        txt(g, '?', { y: 7, 'font-size': 18, fill: '#f4efff', 'stroke-width': 3 });
      }
      keyable(g, () => { if (!this.busy) this.o.onWay?.(f, i, w); });
    }
    // before the boss: a shrine or a shop, a small "or" between them
    const or = ways.find(({ w }) => w.or);
    if (or) {
      const g = el('g', { transform: `translate(${or.w.ax.toFixed(1)} ${(or.w.ay + 2).toFixed(1)}) scale(${z})` }, ng);
      el('rect', { x: -17, y: -12, width: 34, height: 22, rx: 11, fill: '#2a1650', stroke: '#f0c45a', 'stroke-width': 2 }, g);
      txt(g, 'or', { y: 4.5, 'font-size': 14, fill: '#ffe39a', 'stroke-width': 3 });
    }
    svg.querySelectorAll<SVGGElement>('.wm-fog').forEach((m) => { m.style.opacity = Number(m.dataset.season) > curSeason ? '1' : '0'; });
    if (!this.busy) this.placeHero(this.heroAt(), z);
    this.placeMate(z);
  }
  private placeHero(p: { x: number; y: number }, z = this.z()) { this.hero?.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${z})`); }

  /** scroll the map so this point (map units) sits a little below the middle */
  scrollTo(box: HTMLElement, f?: number, i?: number, smooth = false) {
    const k = (this.svg.clientWidth || W) / W, p = f === undefined || i === undefined ? this.heroAt() : this.at(f, i);
    box.scrollTo({ top: Math.max(0, p.y * k - box.clientHeight * 0.6), behavior: smooth ? 'smooth' : 'auto' });
  }

  /** The hero walks the trail to the node; `done` runs once they are there. `from` / `to`: only the part of the trail
   *  between these points (a Wayside Stop's side path leaves it there); without `to` they arrive at the node. */
  travel(f: number, i: number, box: HTMLElement, done: () => void, part: { from?: Pt; to?: Pt } = {}) {
    const R = this.R, path = this.svg.querySelector<SVGPathElement>(`[data-e="${R.progress}:${R.progress < 0 ? 0 : R.node}>${f}:${i}"]`);
    if (!path || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    this.busy = true;
    const L = path.getTotalLength(), z = this.z();
    // the length along the trail nearest to a point
    const along = (q: Pt) => {
      let best = 0, d = 1e9;
      for (let k = 0; k <= 120; k++) { const p = path.getPointAtLength((L * k) / 120), e = Math.hypot(p.x - q.x, p.y - q.y); if (e < d) { d = e; best = (L * k) / 120; } }
      return best;
    };
    const l0 = part.from ? along(part.from) : 0, l1 = part.to ? along(part.to) : L;
    const t0 = performance.now(), dur = 1100 * Math.max(0.4, (l1 - l0) / L);
    if (!part.to) this.scrollTo(box, f, i, true);
    else { const k = (this.svg.clientWidth || W) / W; box.scrollTo({ top: Math.max(0, part.to.y * k - box.clientHeight * 0.6), behavior: 'smooth' }); }
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const p = path.getPointAtLength(l0 + (l1 - l0) * e);
      this.placeHero({ x: p.x, y: p.y - Math.sin(Math.PI * e * 3) ** 2 * 10 }, z);
      if (t < 1) nextFrame(step);
      else if (part.to) { this.busy = false; done(); }
      else {
        const to = this.at(f, i), fx = el('circle', { class: 'wv-burst', cx: to.x, cy: to.y, r: 30, fill: 'none', stroke: '#ffd23a', 'stroke-width': 6 }, this.svg.querySelector('.wm-top')!);
        setTimeout(() => { fx.remove(); this.busy = false; done(); }, 450);
      }
    };
    nextFrame(step);
  }

  /** The hero steps along the side path from the trail to a Wayside Stop. */
  visit(w: Wayside, done: () => void) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    this.busy = true;
    const a = { x: w.ax, y: w.ay }, t0 = performance.now(), dur = 420, z = this.z();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      this.placeHero({ x: a.x + (w.x - a.x) * e, y: a.y + (w.y - a.y) * e - Math.sin(Math.PI * e) * 8 }, z);
      if (t < 1) nextFrame(step);
      else {
        const fx = el('circle', { class: 'wv-burst', cx: w.x, cy: w.y, r: 20, fill: 'none', stroke: '#ffd23a', 'stroke-width': 5 }, this.svg.querySelector('.wm-top')!);
        setTimeout(() => { fx.remove(); this.busy = false; done(); }, 350);
      }
    };
    nextFrame(step);
  }
}

/* ================================ THE SKILL TREE ================================ */

export type TreeState = 'own' | 'avail' | 'locked';
interface TreeNode { id: string; x: number; y: number; r: number; art: PegArt; hex: string; icon: string; label: string; root?: boolean }
const LY = [758, 660, 562, 462, 360, 255], TRUNK = 600;
// four limbs fan out from one short trunk like a crown: close together low, evenly spread at the top
const FAN = [[400, 168], [530, 452], [670, 748], [800, 1032]];
const XS = FAN.map(([lo, hi]) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => Math.round(lo + (hi - lo) * (1 - (1 - t) ** 2))));
export const TREE: Record<string, TreeNode> = { heart: { id: 'heart', x: TRUNK, y: 880, r: 42, art: 'orange', hex: '#ff9a2a', icon: 'seed', label: 'Heartwood', root: true } };
for (const s of SKILLS) {
  const b = BRANCHES[s.branch], xs = XS[s.branch];
  const [x, y, r] = ([[xs[0], LY[0]], [xs[1], LY[1]], [xs[2] - 56, LY[2] + 10], [xs[2] + 56, LY[2] - 12], [xs[3], LY[3]], [xs[4] - 56, LY[4] + 10], [xs[4] + 56, LY[4] - 12], [xs[5], LY[5], 34]] as number[][])[s.slot];
  TREE[s.id] = { id: s.id, x, y, r: r ?? 27, art: b.peg, hex: b.hex, icon: b.icon, label: s.name };
}

interface TreeOpts { state(id: string): TreeState; sel: string; onSelect(id: string): void }

export function drawTree(svg: SVGSVGElement, o: TreeOpts, lit: string | null) {
  svg.innerHTML = '';
  svg.setAttribute('viewBox', '0 180 1200 810');
  const defs = el('defs', {}, svg);
  defs.innerHTML = SYMBOLS + `<radialGradient id="wt-heart"><stop offset="0" stop-color="#ffc85a" stop-opacity=".85"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient>
    <linearGradient id="wt-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c3a1a"/><stop offset="1" stop-color="#0c1a0c"/></linearGradient>
    ${BRANCHES.map((b, i) => `<radialGradient id="wt-aura${i}"><stop offset="0" stop-color="${b.hex}" stop-opacity=".32"/><stop offset="1" stop-color="${b.hex}" stop-opacity="0"/></radialGradient>`).join('')}`;
  // the game's glowing fairy forest, dimmed to night
  el('image', { href: `${BASE}bg/fairy.webp`, x: 0, y: 180, width: 1200, height: 810, preserveAspectRatio: 'xMidYMid slice' }, svg);
  el('rect', { x: 0, y: 180, width: 1200, height: 810, fill: '#160a34', opacity: 0.72 }, svg);
  BRANCHES.forEach((_, i) => el('ellipse', { cx: (XS[i][2] + XS[i][4]) / 2, cy: 450, rx: 190, ry: 300, fill: `url(#wt-aura${i})` }, svg));
  el('ellipse', { cx: 600, cy: 890, rx: 190, ry: 120, fill: 'url(#wt-heart)', opacity: 0.6 }, svg);
  const F = rng(9);
  for (let i = 0; i < 40; i++) el('circle', { class: 'wv-fly', cx: 30 + F() * 1140, cy: 200 + F() * 640, r: 1.5 + F() * 1.8, fill: '#fff59a', filter: 'url(#wv-glow)', style: `animation-delay:${(F() * 2.4).toFixed(2)}s` }, svg);
  el('path', { d: 'M0 990V950Q300 905 600 915T1200 945V990Z', fill: 'url(#wt-ground)', stroke: '#0a1408', 'stroke-width': 4 }, svg);
  el('path', { d: 'M0 952Q300 907 600 917T1200 947', fill: 'none', stroke: '#5fbf3a', 'stroke-width': 3, opacity: 0.55 }, svg);
  const L: Record<string, Element> = {};
  for (const k of ['out', 'fill', 'hi', 'leaf', 'sap', 'nodes', 'fx']) L[k] = el('g', {}, svg);
  type P = { x: number; y: number };
  const own = (id: string) => o.state(id) === 'own';

  // a tapered limb along a quadratic curve: outline, bark and highlight in separate layers, so joints merge cleanly
  const limb = (a: P, c: P, b: P, w0: number, w1: number) => {
    const N = 18, Lf: number[][] = [], Rt: number[][] = [], Hi: number[][] = [], Sh: number[][] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x, y = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
      const dx = 2 * u * (c.x - a.x) + 2 * t * (b.x - c.x), dy = 2 * u * (c.y - a.y) + 2 * t * (b.y - c.y);
      const len = Math.hypot(dx, dy) || 1; let nx = -dy / len, ny = dx / len;
      if (nx > 0) { nx = -nx; ny = -ny; } // n points to the lit (left) side
      const w = (w0 + (w1 - w0) * t) / 2;
      Lf.push([x + nx * w, y + ny * w]); Rt.push([x - nx * w, y - ny * w]);
      Hi.push([x + nx * w * 0.55, y + ny * w * 0.55, w * 0.22]); Sh.push([x - nx * w * 0.5, y - ny * w * 0.5, w * 0.28]);
    }
    const pt = (p: number[]) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
    const poly = (A: number[][], B: number[][]) => 'M' + A.map(pt).join('L') + 'L' + B.slice().reverse().map(pt).join('L') + 'Z';
    const band = (A: number[][]) => poly(A.map((p) => [p[0], p[1] - p[2]]), A.map((p) => [p[0], p[1] + p[2]]));
    const d = poly(Lf, Rt);
    el('path', { d, fill: OUT, stroke: OUT, 'stroke-width': 7, 'stroke-linejoin': 'round' }, L.out);
    for (const [p, w] of [[a, w0], [b, w1]] as [P, number][]) { el('circle', { cx: p.x, cy: p.y, r: w / 2 + 3.5, fill: OUT }, L.out); el('circle', { cx: p.x, cy: p.y, r: w / 2, fill: '#6a3616' }, L.fill); }
    el('path', { d, fill: '#6a3616' }, L.fill);
    el('path', { d: band(Sh), fill: '#3a1806', opacity: 0.55 }, L.hi);
    el('path', { d: band(Hi), fill: '#b8743a', opacity: 0.75 }, L.hi);
  };
  const sap = (a: P, c: P, b: P, on: boolean) => {
    const d = `M${a.x} ${a.y}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x} ${b.y}`;
    if (on) {
      el('path', { d, fill: 'none', stroke: '#ffd23a', 'stroke-width': 7, 'stroke-linecap': 'round', opacity: 0.5, filter: 'url(#wv-soft)' }, L.sap);
      el('path', { d, fill: 'none', class: 'wv-flow', stroke: '#fff6c0', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-dasharray': '10 12' }, L.sap);
    } else el('path', { d, fill: 'none', stroke: '#2a1204', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-dasharray': '2 9', opacity: 0.6 }, L.sap);
  };
  // the second way into a joint is a thin vine, not a second limb
  const vine = (a: P, b: P, on: boolean) => {
    const c = { x: (a.x + b.x) / 2 + (b.y - a.y) * 0.18, y: (a.y + b.y) / 2 }, d = `M${a.x} ${a.y}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x} ${b.y}`;
    el('path', { d, fill: 'none', stroke: '#0a2008', 'stroke-width': 7, 'stroke-linecap': 'round' }, L.sap);
    el('path', { d, fill: 'none', stroke: on ? '#7ae04a' : '#3f7a2a', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, L.sap);
    for (const t of [0.3, 0.6]) {
      const x = a.x + (b.x - a.x) * t + (b.y - a.y) * 0.09 + 5, y = a.y + (b.y - a.y) * t;
      el('ellipse', { cx: x, cy: y, rx: 7, ry: 3.5, transform: `rotate(-30 ${x} ${y})`, fill: on ? '#7ae04a' : '#3f7a2a', stroke: '#0a2008', 'stroke-width': 2 }, L.sap);
    }
  };
  const ctl = (a: P, b: P) => ({ x: a.x + (b.x - a.x) * 0.12, y: a.y + (b.y - a.y) * 0.62 });

  // trunk and roots
  // a sprig of two leaves on a limb, brighter once sap flows through it
  const G = rng(31);
  const sprig = (a: P, c: P, b: P, on: boolean) => {
    const t = 0.35 + G() * 0.3, u = 1 - t;
    const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x, y = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
    const dir = (Math.atan2(2 * u * (c.y - a.y) + 2 * t * (b.y - c.y), 2 * u * (c.x - a.x) + 2 * t * (b.x - c.x)) * 180) / Math.PI;
    for (const side of [-1, 1]) {
      const g = el('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(dir + side * (55 + G() * 25)).toFixed(0)})` }, L.leaf);
      el('path', { d: 'M4 0Q14 -9 27 0Q14 9 4 0Z', fill: on ? '#8ae85a' : '#3f8a2e', stroke: '#0a2008', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, g);
      el('path', { d: 'M6 0H22', stroke: on ? '#d8ffb0' : '#2a5a1e', 'stroke-width': 1.4, 'stroke-linecap': 'round' }, g);
    }
  };

  // one short, broad trunk carries the Heartwood; roots spread into the ground
  limb({ x: 600, y: 985 }, { x: 600, y: 900 }, { x: 600, y: 815 }, 118, 74);
  for (const [x, y, cx, cy] of [[430, 985, 520, 950], [770, 985, 680, 950], [505, 1000, 560, 965], [695, 1000, 640, 965]]) limb({ x: 600 + (x < 600 ? -24 : 24), y: 930 }, { x: cx, y: cy }, { x, y }, 38, 6);
  // it parts into four limbs, the outer ones sweeping wide, the inner ones rising steeply
  BRANCHES.forEach((_, bi) => {
    const first = TREE[SKILLS.find((s) => s.branch === bi && s.slot === 0)!.id], outer = bi === 0 || bi === 3;
    const fork = { x: TRUNK + [-26, -9, 9, 26][bi], y: 828 }, c = { x: fork.x + (first.x - fork.x) * (outer ? 0.55 : 0.4), y: outer ? 822 : 800 };
    limb(fork, c, first, outer ? 40 : 36, 21);
    sap(fork, c, first, own(first.id));
    sprig(fork, c, first, own(first.id));
  });
  for (const s of SKILLS) {
    const n = TREE[s.id];
    s.needs.forEach((p) => {
      const a = TREE[p], on = own(s.id) && own(p);
      if (s.any && s.needs.length > 1) {
        const main = s.needs.reduce((m, q) => (Math.abs(TREE[q].x - n.x) < Math.abs(TREE[m].x - n.x) ? q : m));
        if (p !== main) { vine(a, n, on); return; }
      }
      const k = SKILLS.find((x) => x.id === p)!.slot, depth = [0, 1, 2, 2, 3, 4, 4, 5][k];
      const w0 = [18, 13, 10, 8, 6.5][depth] ?? 6, w1 = [14, 11, 9, 7, 6][depth] ?? 5;
      const c = ctl(a, n);
      limb(a, c, n, w0, w1); sap(a, c, n, on);
      if (G() < 0.75) sprig(a, c, n, on);
    });
  }

  for (const id in TREE) {
    const n = TREE[id], st = o.state(id), owned = st === 'own';
    const g = el('g', { class: `wt-node ${st}` + (o.sel === id ? ' sel' : ''), transform: `translate(${n.x} ${n.y})`, tabindex: 0, role: 'button', 'aria-label': n.label }, L.nodes);
    if (owned) el('circle', { r: n.r + 13, fill: '#fff2a0', opacity: 0.8, filter: 'url(#wv-blur)' }, g);
    if (st === 'avail') el('circle', { class: 'wv-halo', r: n.r + 7, fill: 'none', stroke: '#ffd23a', 'stroke-width': 4 }, g);
    el('circle', { class: 'wv-ringsel', r: n.r + 12, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '6 5' }, g);
    if (st === 'locked') { // an empty peg socket in the bark, waiting to be lit
      el('circle', { r: n.r + 2, fill: OUT }, g);
      el('circle', { r: n.r - 1, fill: '#1a0e2e', stroke: n.hex, 'stroke-width': 2.5, 'stroke-opacity': 0.55 }, g);
      el('circle', { r: n.r - 6, cy: -3, fill: n.hex, opacity: 0.1 }, g);
      icon(g, n.icon, n.r * 0.95, { fill: n.hex, 'fill-opacity': 0.55, stroke: 'none' });
      el('image', { href: ART.lock, x: n.r * 0.35, y: n.r * 0.2, width: 15, height: 19 }, g);
    } else {
      el('circle', { r: n.r + 1, cy: 4, fill: '#000', opacity: 0.35 }, g);
      peg(g, n.art, n.r);
      if (n.root) icon(g, 'seed', 40);
      else if (n.art !== 'coin') icon(g, n.icon, n.r * 1.05);
    }
    if (owned && !n.root) icon(g, 'seed', 14, { x: -n.r * 0.7 - 7, y: -n.r * 0.7 - 7, class: 'wv-spark', stroke: 'none', style: `animation-delay:${((n.x % 7) / 4).toFixed(2)}s` });
    const dim = st === 'locked';
    txt(g, n.label, { y: n.r + 18, 'font-size': n.root ? 21 : 15.5, 'stroke-width': 4.5, fill: dim ? '#c4b8e4' : '#fff' });
    keyable(g, () => o.onSelect(id));
  }
  if (lit && TREE[lit]) {
    const n = TREE[lit];
    const c = el('circle', { class: 'wv-burst', cx: n.x, cy: n.y, r: n.r, fill: 'none', stroke: '#fff', 'stroke-width': 6 }, L.fx);
    const t = txt(L.fx, 'Lit!', { class: 'wv-rise', x: n.x, y: n.y - n.r - 10, 'font-size': 22, fill: '#ffd23a', 'stroke-width': 5 });
    setTimeout(() => { c.remove(); t.remove(); }, 1200);
  }
}
