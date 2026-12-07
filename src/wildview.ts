// Wildwood Run's two big pictures, drawn as SVG: the painted trek map (the game's own backgrounds stacked
// chapter on chapter, sandy trails, mist over what lies ahead, the hero travelling along) and the skill tree
// (a glowing tree in the night grove whose pegs you light with Seeds of Light). Only static art: no tinting.

import { FLOORS, BRANCHES, SKILLS, THORNS, type RunState, type MapNode, type NodeKind } from './wildwood';

const BASE = import.meta.env.BASE_URL;
const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number | null | undefined>;
const el = (tag: string, a: Attrs = {}, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const k in a) if (a[k] !== null && a[k] !== undefined) e.setAttribute(k, String(a[k]));
  parent?.appendChild(e);
  return e;
};
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const OUT = '#2a1204';

/** the game's pegs and coin, as images */
export const PEG_ART = {
  blue: `${BASE}ui/peg_blue.webp`, orange: `${BASE}ui/peg_orange.webp`, green: `${BASE}ui/peg_green.webp`, purple: `${BASE}ui/peg_purple.webp`,
  red: `${BASE}hud/peg_red.webp`, coin: `${BASE}hud/coin_win.webp`,
};
export type PegArt = keyof typeof PEG_ART;
const ART = {
  ribbon: `${BASE}hud/level_ribbon.webp`, ring: `${BASE}hud/hero_ring.webp`, plank: `${BASE}ui/plank.webp`,
  lock: `${BASE}ui/lock.webp`, star: `${BASE}ui/star.webp`,
};

const SYMBOLS = `
  <symbol id="wv-flag" viewBox="-12 -12 24 24" overflow="visible"><path d="M-6 10V-10M-5.5-10 9-5.5-5.5-1Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-skull" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-10C-6.5-10-9-5.5-9-1.5c0 3 1.5 4.8 3.5 5.8V8h11V4.3C7.5 3.3 9 1.5 9-1.5 9-5.5 6.5-10 0-10ZM-3.6-4a2.4 2.4 0 1 0 .01 0ZM3.6-4a2.4 2.4 0 1 0 .01 0Z" fill-rule="evenodd"/></symbol>
  <symbol id="wv-drop" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-11C-3-5-8-1.5-8 3.5a8 8 0 0 0 16 0C8-1.5 3-5 0-11Z"/></symbol>
  <symbol id="wv-gate" viewBox="-12 -12 24 24" overflow="visible"><path d="M-11-10Q0-13 11-10V-6.5Q0-9-11-6.5ZM-8-4h16v2.6H-8ZM-7-7h3v18h-3ZM4-7h3v18H4Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-crown" viewBox="-12 -12 24 24" overflow="visible"><path d="M-10 6-11.5-7-5-1 0-10 5-1 11.5-7 10 6ZM-10 7.5h20v3.2h-20Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-ball" viewBox="-12 -12 24 24" overflow="visible"><circle r="9"/></symbol>
  <symbol id="wv-gem" viewBox="-12 -12 24 24" overflow="visible"><path d="M-6-8H6L10-3 0 10-10-3Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-mote" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-11 2.2-4 8-7.8 4.2-2 11 0 4.2 2 8 7.8 2.2 4 0 11-2.2 4-8 7.8-4.2 2-11 0-4.2-2-8-7.8-2.2-4Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-flame" viewBox="-12 -12 24 24" overflow="visible"><path d="M1-11C3-6 9-3.5 9 3a9 8 0 0 1-18 0c0-4 2.5-6.5 4-8 0 3 1.5 4.5 3 5C-1-4-1-8 1-11Z" stroke-linejoin="round"/></symbol>
  <symbol id="wv-seed" viewBox="-12 -12 24 24" overflow="visible"><path d="M0-11C1.2-3 3-1.2 11 0 3 1.2 1.2 3 0 11-1.2 3-3 1.2-11 0-3-1.2-1.2-3 0-11Z" stroke-linejoin="round"/></symbol>
  <filter id="wv-blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="wv-soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3"/></filter>
  <filter id="wv-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="wv-cloud" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="14"/></filter>`;

const peg = (p: Element, art: PegArt, r: number) => el('image', { href: PEG_ART[art], x: -r, y: -r, width: 2 * r, height: 2 * r }, p);
const icon = (p: Element, id: string, size: number, a: Attrs = {}) => el('use', { href: '#wv-' + id, x: -size / 2, y: -size / 2, width: size, height: size, fill: '#fff', stroke: '#1e1250', 'stroke-width': 2.6, 'paint-order': 'stroke', 'stroke-linecap': 'round', ...a }, p);
const txt = (p: Element, s: string, a: Attrs) => { const t = el('text', { 'text-anchor': 'middle', 'font-family': 'Lilita One, sans-serif', fill: '#fff', stroke: '#1e1250', 'paint-order': 'stroke', ...a }, p); t.textContent = s; return t; };
const keyable = (g: Element, fn: () => void) => {
  g.addEventListener('click', fn);
  g.addEventListener('keydown', (e) => { const k = (e as KeyboardEvent).key; if (k === 'Enter' || k === ' ') { e.preventDefault(); fn(); } });
};

/* ================================ THE MAP ================================ */

export const NODE_ART: Record<NodeKind, { peg: PegArt; icon: string | null }> = {
  stage: { peg: 'blue', icon: 'flag' }, elite: { peg: 'red', icon: 'skull' }, shop: { peg: 'coin', icon: null },
  spring: { peg: 'green', icon: 'drop' }, shrine: { peg: 'purple', icon: 'gate' }, boss: { peg: 'orange', icon: 'crown' },
};
export const CHAPTERS = [
  { name: 'Mossy Glade', floors: [0, 2], bg: 'meadow' },
  { name: 'Glimmer Fen', floors: [3, 5], bg: 'cavern' },
  { name: 'Thornwood', floors: [6, 7], bg: 'ember' },
  { name: 'The Hollow Grove', floors: [8, 8], bg: 'fairy' },
];
export const chapterOf = (floor: number) => CHAPTERS.findIndex((c) => Math.max(0, floor) <= c.floors[1]);
/** the chapter borders (top of chapter 1, 2 and the boss grove) */
const BORDER = [948, 560, 300];
const W = 640, H = 1480;
const START = { x: 330, y: 1432 };
const floorY = (f: number) => (f === FLOORS - 1 ? 200 : 1290 - f * 128);

export interface MapPick { f: number; i: number }
export interface MapOpts {
  /** the node the player looks at (null: the one they stand on) */
  sel: MapPick | null;
  bossName: string;
  target(n: MapNode): number;
  onSelect(p: MapPick | null): void;
}

export class WildMap {
  readonly svg: SVGSVGElement;
  private pos: { x: number; y: number }[][];
  private busy = false;
  private hero: SVGGElement | null = null;
  private lastZ = 0;
  private onResize = () => { if (this.z() !== this.lastZ && !this.busy) this.render(); };

  constructor(private R: RunState, private o: MapOpts, heroSrc: string) {
    this.svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wm-svg', role: 'img', 'aria-label': 'Wildwood map' }) as SVGSVGElement;
    // node positions: spread across the row with a seeded wobble, so every run's map looks its own
    const J = rng(R.seed % 100000 + 7);
    this.pos = R.map.map((row, f) => row.map((_, i) => {
      const n = row.length, m = n === 1 ? 0 : n === 2 ? 170 : n === 3 ? 120 : 92;
      const x = n === 1 ? 320 : m + ((W - 2 * m) * i) / (n - 1);
      return f === FLOORS - 1 ? { x: 325, y: floorY(f) } : { x: x + (J() - 0.5) * 36, y: floorY(f) + (J() - 0.5) * 26 };
    }));
    this.build(heroSrc);
    window.addEventListener('resize', this.onResize);
  }
  dispose() { window.removeEventListener('resize', this.onResize); }

  /** bigger pegs when the map is phone-narrow */
  private z() { const w = this.svg.clientWidth || W; return w < 460 ? 1.4 : 1; }
  private at(f: number, i: number) { return f < 0 ? START : this.pos[f][i]; }
  private walked(): { f: number; i: number }[] {
    const p = this.R.path ?? [];
    const out = p.map((i, f) => ({ f, i }));
    if (this.R.floor >= 0 && (out.length !== this.R.floor + 1 || out[this.R.floor].i !== this.R.node)) return [{ f: this.R.floor, i: this.R.node }];
    return out;
  }
  private reach() { const R = this.R; return new Set((R.floor < 0 ? R.map[0].map((_, i) => i) : R.map[R.floor][R.node].next).map((i) => `${R.floor + 1}:${i}`)); }
  private known(f: number, i: number) {
    const R = this.R;
    return f === FLOORS - 1 || chapterOf(f) <= chapterOf(R.floor) || this.reach().has(`${f}:${i}`) || this.walked().some((w) => w.f === f && w.i === i);
  }
  private curve(a: { x: number; y: number }, b: { x: number; y: number }) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const bend = ((((a.x * 13 + b.x * 7) | 0) % 19) - 9) * 2.4;
    return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${(mx - (dy / len) * bend).toFixed(1)} ${(my + (dx / len) * bend).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }

  private build(heroSrc: string) {
    const svg = this.svg;
    const defs = el('defs', {}, svg);
    defs.innerHTML = SYMBOLS + `
      <radialGradient id="wm-vign" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#0a0418" stop-opacity="0"/><stop offset="1" stop-color="#0a0418" stop-opacity=".7"/></radialGradient>
      <radialGradient id="wm-boss"><stop offset="0" stop-color="#ffb03a" stop-opacity=".75"/><stop offset=".45" stop-color="#ff5a8a" stop-opacity=".3"/><stop offset="1" stop-color="#ff5a8a" stop-opacity="0"/></radialGradient>
      <radialGradient id="wm-fire"><stop offset="0" stop-color="#ffc85a" stop-opacity=".8"/><stop offset="1" stop-color="#ffc85a" stop-opacity="0"/></radialGradient>
      <linearGradient id="wm-mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ddd2fa" stop-opacity=".66"/><stop offset=".8" stop-color="#ddd2fa" stop-opacity=".56"/><stop offset="1" stop-color="#ddd2fa" stop-opacity="0"/></linearGradient>
      <clipPath id="wm-face"><circle r="23"/></clipPath>`;
    // the chapters' painted scenes, stacked bottom → top, each fading into the next
    const bands = [{ bg: 'fairy', y: 0, h: 380, fade: 0 }, { bg: 'ember', y: 240, h: 380, fade: 120 }, { bg: 'cavern', y: 490, h: 520, fade: 130 }, { bg: 'meadow', y: 880, h: 600, fade: 130 }];
    bands.forEach((b, i) => {
      let mask: string | null = null;
      if (b.fade) {
        defs.insertAdjacentHTML('beforeend', `<linearGradient id="wm-bf${i}" x1="0" y1="${b.y}" x2="0" y2="${b.y + b.fade}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="wm-bm${i}" maskUnits="userSpaceOnUse" x="0" y="${b.y}" width="${W}" height="${b.h}"><rect x="0" y="${b.y}" width="${W}" height="${b.h}" fill="url(#wm-bf${i})"/></mask>`);
        mask = `url(#wm-bm${i})`;
      }
      el('image', { href: `${BASE}bg/${b.bg}.webp`, x: 0, y: b.y, width: W, height: b.h, preserveAspectRatio: 'xMidYMid slice', mask }, svg);
    });
    el('rect', { width: W, height: H, fill: '#140830', opacity: 0.18 }, svg);
    el('rect', { width: W, height: H, fill: 'url(#wm-vign)' }, svg);
    const F = rng(5);
    for (let i = 0; i < 30; i++) el('circle', { class: 'wv-fly', cx: F() * W, cy: 260 + F() * 700, r: 1.8 + F() * 1.6, fill: '#fff59a', filter: 'url(#wv-glow)', style: `animation-delay:${(F() * 2.4).toFixed(2)}s` }, svg);
    el('circle', { cx: 325, cy: 200, r: 170, fill: 'url(#wm-boss)' }, svg);
    // the camp you set out from
    const camp = el('g', { transform: `translate(${START.x} ${START.y + 6})` }, svg);
    el('circle', { cx: 0, cy: -12, r: 70, fill: 'url(#wm-fire)' }, camp);
    el('ellipse', { cx: 0, cy: 10, rx: 30, ry: 9, fill: '#000', opacity: 0.35 }, camp);
    for (let a = 0; a < 8; a++) el('circle', { cx: Math.cos((a / 8) * 6.283) * 22, cy: 6 + Math.sin((a / 8) * 6.283) * 7, r: 5.5, fill: '#8a8494', stroke: OUT, 'stroke-width': 2 }, camp);
    el('path', { d: 'M-15 6l30-10M-15-4l30 10', stroke: '#6a3a14', 'stroke-width': 7, 'stroke-linecap': 'round' }, camp);
    const fl = el('g', { class: 'wv-flame', transform: 'translate(0 -2) scale(1.3)' }, camp);
    el('path', { d: 'M0 0C-12 0-12-14-4-22-4-14 2-14 0-26 10-16 12-4 0 0Z', fill: '#ff8a1a', stroke: '#8a2a00', 'stroke-width': 2 }, fl);
    el('path', { d: 'M0 0C-5 0-5-7-1-11 0-7 3-7 3-12 7-6 6-1 0 0Z', fill: '#ffe27a' }, fl);
    const sign = el('g', { transform: 'translate(-150 -6) rotate(-4)' }, camp);
    el('path', { d: 'M40 -6v40', stroke: '#4a2208', 'stroke-width': 7, 'stroke-linecap': 'round' }, sign);
    el('image', { href: ART.plank, x: -40, y: -26, width: 160, height: 36 }, sign);
    txt(sign, CHAPTERS[0].name, { x: 40, y: -2, 'font-size': 16, 'stroke-width': 3.5 });
    for (const L of ['trails', 'mist', 'nodes', 'banners', 'top']) el('g', { class: 'wm-' + L }, svg);
    // chapter banners on the borders
    const bn = svg.querySelector('.wm-banners')!;
    [1, 2].forEach((ci) => {
      const g = el('g', { class: 'wm-bnr', 'data-y': BORDER[ci - 1] }, bn);
      el('image', { href: ART.ribbon, x: -150, y: -24, width: 300, height: 48 }, g);
      txt(g, `Chapter ${['II', 'III'][ci - 1]} · ${CHAPTERS[ci].name}`, { y: 4, 'font-size': 16, 'stroke-width': 3.5 });
    });
    // soft mist over the chapters not reached yet
    const mg = svg.querySelector('.wm-mist')!;
    [1, 2, 3].forEach((ci) => {
      const bottom = BORDER[ci - 1], top = ci === 3 ? 0 : BORDER[ci];
      const g = el('g', { class: 'wm-fog', 'data-ch': ci }, mg);
      el('rect', { x: 0, y: top, width: W, height: bottom - top + 50, fill: 'url(#wm-mist)', opacity: ci === 3 ? 0.5 : 1 }, g);
      const M = rng(ci * 31), drift = el('g', { class: 'wv-drift', style: `animation-delay:-${ci * 3}s` }, g);
      for (let x = -60; x < W + 80; x += 70 + M() * 40) el('ellipse', { cx: x, cy: bottom + 10 + M() * 20, rx: 70 + M() * 40, ry: 26 + M() * 12, fill: '#fbf8ff', opacity: 0.9, filter: 'url(#wv-cloud)' }, drift);
    });
    // the hero token
    const h = el('g', { class: 'wm-hero' }, svg.querySelector('.wm-top')!) as SVGGElement, b = el('g', { class: 'wv-bob' }, h);
    el('path', { d: 'M-8-24 0-12 8-24Z', fill: '#e8b64a', stroke: OUT, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, b);
    const face = el('g', { transform: 'translate(0 -50)' }, b);
    el('circle', { r: 24, fill: '#2a1550' }, face);
    el('image', { class: 'wm-face', href: heroSrc, x: -24, y: -24, width: 48, height: 48, 'clip-path': 'url(#wm-face)', preserveAspectRatio: 'xMidYMid slice' }, face);
    el('image', { href: ART.ring, x: -31, y: -31, width: 62, height: 62 }, face);
    this.hero = h;
  }

  select(p: MapPick | null) { this.o.sel = p; this.render(); }

  setHero(src: string) { this.svg.querySelector('.wm-face')?.setAttribute('href', src); }

  render() {
    const R = this.R, svg = this.svg, z = this.z(), next = this.reach(), walked = this.walked(), curCh = chapterOf(R.floor);
    this.lastZ = z;
    svg.querySelectorAll<SVGGElement>('.wm-bnr').forEach((b) => b.setAttribute('transform', `translate(320 ${b.dataset.y}) scale(${Math.min(1.25, z)})`));
    const isWalked = (f: number, i: number) => walked.some((w) => w.f === f && w.i === i);
    const tg = svg.querySelector('.wm-trails')!; tg.innerHTML = '';
    const edges: [number, number, number, number][] = R.map[0].map((_, i) => [-1, 0, 0, i]);
    R.map.forEach((row, f) => row.forEach((n, i) => n.next.forEach((j) => edges.push([f, i, f + 1, j]))));
    for (const [f, i, g, j] of edges) {
      const d = this.curve(this.at(f, i), this.at(g, j));
      const w = isWalked(g, j) && (f < 0 || isWalked(f, i));
      const nx = f === R.floor && (f < 0 || i === R.node);
      el('path', { d, fill: 'none', stroke: '#000', 'stroke-width': 18, 'stroke-linecap': 'round', opacity: 0.35, filter: 'url(#wv-soft)' }, tg);
      el('path', { d, fill: 'none', stroke: '#3a2208', 'stroke-width': 13, 'stroke-linecap': 'round', opacity: 0.75 }, tg);
      el('path', { d, fill: 'none', stroke: w ? '#ffe7a0' : '#e8d3a0', 'stroke-width': 8, 'stroke-linecap': 'round', opacity: w ? 1 : 0.8 }, tg);
      if (w) el('path', { d, fill: 'none', stroke: '#ffd23a', 'stroke-width': 12, 'stroke-linecap': 'round', opacity: 0.55, filter: 'url(#wv-soft)' }, tg);
      el('path', {
        d, 'data-e': `${f}:${i}>${g}:${j}`, fill: 'none', class: nx ? 'wv-march' : null, 'stroke-linecap': 'round',
        stroke: w ? '#fff8d0' : nx ? '#ffd23a' : '#7a5228', 'stroke-width': w ? 4 : nx ? 6 : 3.5, 'stroke-dasharray': w ? '0.1 10' : nx ? '0.1 14' : '0.1 12', opacity: w || nx ? 1 : 0.8, filter: nx ? 'url(#wv-glow)' : null,
      }, tg);
    }
    const ng = svg.querySelector('.wm-nodes')!; ng.innerHTML = '';
    R.map.forEach((row, f) => row.forEach((n, i) => {
      const p = this.pos[f][i], art = NODE_ART[n.kind], boss = n.kind === 'boss', show = this.known(f, i);
      const can = next.has(`${f}:${i}`), here = f === R.floor && i === R.node, done = isWalked(f, i) && !here;
      const sel = this.o.sel?.f === f && this.o.sel?.i === i;
      const r = boss ? 52 : 30;
      const g = el('g', { class: 'wm-node' + (can ? ' reach' : '') + (sel ? ' sel' : ''), transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${z})`, tabindex: 0, role: 'button', 'aria-label': show ? n.kind : 'unknown' }, ng);
      if (done || here) el('circle', { r: r + 12, fill: '#fff2a0', opacity: 0.7, filter: 'url(#wv-blur)' }, g);
      if (can) el('circle', { class: 'wv-halo', r: r + 7, fill: 'none', stroke: '#ffd23a', 'stroke-width': 4 }, g);
      el('circle', { class: 'wv-ringsel', r: r + 11, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '6 5' }, g);
      el('ellipse', { rx: r * 0.95, ry: r * 0.45, cy: r * 0.85, fill: '#000', opacity: 0.45, filter: 'url(#wv-soft)' }, g);
      if (show) {
        peg(g, art.peg, r);
        if (art.icon) icon(g, art.icon, boss ? 48 : 28);
        if (n.target && !done && !here) {
          el('rect', { x: -26, y: r + 3, width: 52, height: 21, rx: 10.5, fill: '#1e1250', stroke: '#e8b64a', 'stroke-width': 2, opacity: 0.92 }, g);
          txt(g, `${Math.round(this.o.target(n) / 1000)}k`, { y: r + 19, 'font-size': 15, fill: '#ffd23a', 'stroke-width': 0 });
        }
        if (done) {
          el('circle', { cx: r * 0.7, cy: r * 0.7, r: 10, fill: '#4fe04a', stroke: '#0a3a08', 'stroke-width': 2.5 }, g);
          el('path', { d: `M${r * 0.7 - 5} ${r * 0.7}l3.5 3.5 6-7`, stroke: '#fff', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        }
      } else {
        el('circle', { r: r - 3, fill: '#efe8ff', 'fill-opacity': 0.4, stroke: '#fff', 'stroke-width': 3, 'stroke-opacity': 0.85 }, g);
        txt(g, '?', { y: 10, 'font-size': 28, 'stroke-width': 4 });
      }
      if (boss) {
        el('image', { href: ART.ribbon, x: -130, y: -125, width: 260, height: 44 }, g);
        txt(g, this.o.bossName, { y: -98, 'font-size': 18, 'stroke-width': 3.5 });
      }
      keyable(g, () => { if (!this.busy) this.o.onSelect(here ? null : { f, i }); });
    }));
    svg.querySelectorAll<SVGGElement>('.wm-fog').forEach((m) => { m.style.opacity = Number(m.dataset.ch) > curCh ? '1' : '0'; });
    if (!this.busy) this.placeHero(this.at(R.floor, R.node), z);
  }
  private placeHero(p: { x: number; y: number }, z = this.z()) { this.hero?.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${z})`); }

  /** scroll the map so this point (map units) sits a little below the middle */
  scrollTo(box: HTMLElement, f = this.R.floor, i = this.R.node, smooth = false) {
    const k = (this.svg.clientWidth || W) / W, p = this.at(f, i);
    box.scrollTo({ top: Math.max(0, p.y * k - box.clientHeight * 0.6), behavior: smooth ? 'smooth' : 'auto' });
  }

  /** The hero walks the trail to the node; `done` runs once they are there. */
  travel(f: number, i: number, box: HTMLElement, done: () => void) {
    const R = this.R, path = this.svg.querySelector<SVGPathElement>(`[data-e="${R.floor}:${R.floor < 0 ? 0 : R.node}>${f}:${i}"]`);
    if (!path || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    this.busy = true;
    const L = path.getTotalLength(), t0 = performance.now(), dur = 1100, z = this.z();
    this.scrollTo(box, f, i, true);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const p = path.getPointAtLength(L * e);
      this.placeHero({ x: p.x, y: p.y - Math.sin(Math.PI * e * 3) ** 2 * 10 }, z);
      if (t < 1) requestAnimationFrame(step);
      else {
        const to = this.at(f, i), fx = el('circle', { class: 'wv-burst', cx: to.x, cy: to.y, r: 30, fill: 'none', stroke: '#ffd23a', 'stroke-width': 6 }, this.svg.querySelector('.wm-top')!);
        setTimeout(() => { fx.remove(); this.busy = false; done(); }, 450);
      }
    };
    requestAnimationFrame(step);
  }
}

/* ================================ THE SKILL TREE ================================ */

export type TreeState = 'own' | 'avail' | 'locked';
export interface TreeNode { id: string; x: number; y: number; r: number; art: PegArt; hex: string; icon: string; label: string; existing?: boolean; thorn?: number; root?: boolean }
const LY = [770, 668, 566, 464, 362, 255], TRUNK = 600;
const XS = [[350, 262, 205, 170, 152, 152], [472, 442, 420, 404, 394, 394], [728, 758, 780, 796, 806, 806], [850, 938, 995, 1030, 1048, 1048]];
/** skills that were in the game before the tree grew (marked with a star) */
const OLD = ['pockets1', 'pockets2', 'pockets3', 'reroll1', 'reroll2', 'keepsake', 'satchel', 'haggler', 'secondwind'];
export const TREE: Record<string, TreeNode> = { heart: { id: 'heart', x: TRUNK, y: 880, r: 42, art: 'orange', hex: '#ff9a2a', icon: 'seed', label: 'Heartwood', root: true } };
for (const s of SKILLS) {
  const b = BRANCHES[s.branch], xs = XS[s.branch];
  const [x, y, r] = ([[xs[0], LY[0]], [xs[1], LY[1]], [xs[2] - 56, LY[2] + 10], [xs[2] + 56, LY[2] - 12], [xs[3], LY[3]], [xs[4] - 56, LY[4] + 10], [xs[4] + 56, LY[4] - 12], [xs[5], LY[5], 34]] as number[][])[s.slot];
  TREE[s.id] = { id: s.id, x, y, r: r ?? 27, art: b.peg, hex: b.hex, icon: b.icon, label: s.name, existing: OLD.includes(s.id) };
}
[760, 650, 540, 430, 320].forEach((y, i) => { TREE['thorn' + i] = { id: 'thorn' + i, x: TRUNK, y, r: 24, art: 'red', hex: '#ff4a3a', icon: '', label: THORNS[i].title, thorn: i }; });

export interface TreeOpts { state(id: string): TreeState; sel: string; heat: number; onSelect(id: string): void }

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
  BRANCHES.forEach((_, i) => el('ellipse', { cx: (XS[i][2] + XS[i][4]) / 2, cy: 430, rx: 210, ry: 300, fill: `url(#wt-aura${i})` }, svg));
  el('ellipse', { cx: 600, cy: 890, rx: 190, ry: 120, fill: 'url(#wt-heart)', opacity: 0.6 }, svg);
  const F = rng(9);
  for (let i = 0; i < 40; i++) el('circle', { class: 'wv-fly', cx: 30 + F() * 1140, cy: 200 + F() * 640, r: 1.5 + F() * 1.8, fill: '#fff59a', filter: 'url(#wv-glow)', style: `animation-delay:${(F() * 2.4).toFixed(2)}s` }, svg);
  el('path', { d: 'M0 990V950Q300 905 600 915T1200 945V990Z', fill: 'url(#wt-ground)', stroke: '#0a1408', 'stroke-width': 4 }, svg);
  el('path', { d: 'M0 952Q300 907 600 917T1200 947', fill: 'none', stroke: '#5fbf3a', 'stroke-width': 3, opacity: 0.55 }, svg);
  const L: Record<string, Element> = {};
  for (const k of ['out', 'fill', 'hi', 'sap', 'nodes', 'fx']) L[k] = el('g', {}, svg);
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

  // trunk, roots, thorn spikes
  limb({ x: 600, y: 975 }, { x: 590, y: 640 }, { x: 600, y: 292 }, 92, 18);
  for (const [x, y, cx, cy] of [[455, 985, 540, 945], [745, 985, 660, 945], [520, 1000, 575, 960], [690, 1000, 630, 962]]) limb({ x: 600 + (x < 600 ? -12 : 12), y: 925 }, { x: cx, y: cy }, { x, y }, 34, 6);
  const hw = (y: number) => (92 + ((18 - 92) * (975 - y)) / (975 - 292)) / 2;
  for (const [y, s] of [[805, -1], [700, 1], [600, -1], [490, 1], [380, -1], [705, -1], [550, 1]]) {
    const x = 600 + s * (hw(y) + 1);
    el('path', { d: `M${x} ${y - 7}L${x + s * 14} ${y - 14}L${x} ${y + 5}Z`, fill: '#4a1a10', stroke: OUT, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, L.hi);
  }
  // branches leave the trunk low and grow upward
  BRANCHES.forEach((_, bi) => {
    const first = TREE[SKILLS.find((s) => s.branch === bi && s.slot === 0)!.id], side = first.x < TRUNK ? -1 : 1, outer = bi === 0 || bi === 3;
    const fork = { x: TRUNK + side * 10, y: outer ? 880 : 850 }, c = { x: TRUNK + side * (outer ? 120 : 50), y: outer ? 880 : 830 };
    limb(fork, c, first, outer ? 34 : 28, 20);
    sap(fork, c, first, own(first.id));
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
    });
  }

  for (const id in TREE) {
    const n = TREE[id], st = o.state(id), owned = st === 'own', thorn = n.thorn !== undefined;
    const g = el('g', { class: `wt-node ${st}` + (o.sel === id ? ' sel' : ''), transform: `translate(${n.x} ${n.y})`, tabindex: 0, role: 'button', 'aria-label': n.label }, L.nodes);
    if (owned) el('circle', { r: n.r + 13, fill: thorn ? '#ff8a6a' : '#fff2a0', opacity: 0.8, filter: 'url(#wv-blur)' }, g);
    if (st === 'avail') el('circle', { class: 'wv-halo', r: n.r + 7, fill: 'none', stroke: '#ffd23a', 'stroke-width': 4 }, g);
    el('circle', { class: 'wv-ringsel', r: n.r + 12, fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '6 5' }, g);
    const numeral = thorn ? ['I', 'II', 'III', 'IV', 'V'][n.thorn!] : '';
    if (st === 'locked') { // an empty peg socket in the bark, waiting to be lit
      el('circle', { r: n.r + 2, fill: OUT }, g);
      el('circle', { r: n.r - 1, fill: '#1a0e2e', stroke: n.hex, 'stroke-width': 2.5, 'stroke-opacity': 0.55 }, g);
      el('circle', { r: n.r - 6, cy: -3, fill: n.hex, opacity: 0.1 }, g);
      if (thorn) txt(g, numeral, { y: 7, 'font-size': 19, fill: n.hex, 'fill-opacity': 0.7, 'stroke-width': 0 });
      else icon(g, n.icon, n.r * 0.95, { fill: n.hex, 'fill-opacity': 0.55, stroke: 'none' });
      el('image', { href: ART.lock, x: n.r * 0.35, y: n.r * 0.2, width: 15, height: 19 }, g);
    } else {
      el('circle', { r: n.r + 1, cy: 4, fill: '#000', opacity: 0.35 }, g);
      peg(g, n.art, n.r);
      if (thorn) txt(g, numeral, { y: 7, 'font-size': 20, 'stroke-width': 4 });
      else if (n.root) icon(g, 'seed', 40);
      else if (n.art !== 'coin') icon(g, n.icon, n.r * 1.05);
    }
    if (owned && !n.root && !thorn) icon(g, 'seed', 14, { x: -n.r * 0.7 - 7, y: -n.r * 0.7 - 7, class: 'wv-spark', stroke: 'none', style: `animation-delay:${((n.x % 7) / 4).toFixed(2)}s` });
    if (n.existing) el('image', { href: ART.star, x: n.r * 0.4, y: -n.r * 1.1, width: 20, height: 20 }, g);
    if (thorn && o.heat >= n.thorn!) el('circle', { r: n.r + 6, fill: 'none', stroke: '#ff4a3a', 'stroke-width': 4 }, g);
    const dim = st === 'locked';
    if (thorn) txt(g, n.label, { y: n.r + 16, 'font-size': 14, 'stroke-width': 4, fill: dim ? '#e0a8a0' : '#fff' });
    else txt(g, n.label, { y: n.r + 18, 'font-size': n.root ? 21 : 15.5, 'stroke-width': 4.5, fill: dim ? '#c4b8e4' : '#fff' });
    keyable(g, () => o.onSelect(id));
  }
  if (lit && TREE[lit]) {
    const n = TREE[lit];
    const c = el('circle', { class: 'wv-burst', cx: n.x, cy: n.y, r: n.r, fill: 'none', stroke: '#fff', 'stroke-width': 6 }, L.fx);
    const t = txt(L.fx, 'Lit!', { class: 'wv-rise', x: n.x, y: n.y - n.r - 10, 'font-size': 22, fill: '#ffd23a', 'stroke-width': 5 });
    setTimeout(() => { c.remove(); t.remove(); }, 1200);
  }
}
