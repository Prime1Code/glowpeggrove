// The share picture of a finished Wildwood Run: the results card drawn as a picture of its own (portrait 4:5), made for
// people who do not know the game: big heroes and score, the run's relics, and where to play. What only matters to the
// player (Seeds of Light, unlocked ball trails) is left out. Drawn on a canvas from a RunCard; nothing is stored or sent:
// the picture leaves the device only when the player shares, copies or saves it.

import { heroImg, type Hero } from './heroes';
import { pageUrl } from './desktop';
import { fmt } from './screenctx';
import { glyphArt } from './viewshared';

export interface RunCard {
  won: boolean;
  /** the line under the ribbon, e.g. "Wildwood Run · Victory · Mastery V" */
  line: string;
  score: number;
  heroes: Hero[];
  /** the numbers under the score */
  stats: { value: string; label: string }[];
  /** relics by rarity (1 to 5), curses with rarity 0 */
  chips: { glyph: string; rarity: number }[];
}

export const CARD_W = 1080, CARD_H = 1350;
const BASE = import.meta.env.BASE_URL;
const DISPLAY = '"Lilita One", "Trebuchet MS", sans-serif', BODY = 'Nunito, "Trebuchet MS", sans-serif';
/** a chip's border by rarity, as in the game (.relic.r1 to .r5; 0: a curse) */
const RIM = ['#c050a0', '#b4b4be', '#6fdc5a', '#5aa8ff', '#b98cff', '#ffc94a'];
const CONF = ['#ffd45a', '#ff7ab8', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a'];

/** a picture, or null if it cannot be loaded (the card is then drawn without it) */
const load = (src: string) => new Promise<HTMLImageElement | null>((ok) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => { console.warn('share picture: not loaded', src); ok(null); };
  i.src = src;
});

/** The address on the picture, as one would type it. */
export const cardAddress = () => pageUrl().replace(/^https?:\/\//, '').replace(/(index\.html)?$/, '').replace(/\/$/, '');

export async function drawRunCard(d: RunCard): Promise<Blob | null> {
  const [bg, panel, ...rest] = await Promise.all([
    load(`${BASE}bg/menu.webp`), load(`${BASE}ui/panel.webp`),
    ...d.heroes.map((h) => load(heroImg(h))),
    ...d.chips.map((c) => { const art = glyphArt(c.glyph); return art ? load(art) : null; }),
    // without its fonts the picture would fall back to the system's
    ...[`400 40px "Lilita One"`, `700 40px Nunito`, `800 40px Nunito`].map((f) => document.fonts.load(f).then(() => null, () => null)),
  ]);
  const faces = rest.slice(0, d.heroes.length), arts = rest.slice(d.heroes.length, d.heroes.length + d.chips.length);
  const cv = document.createElement('canvas');
  cv.width = CARD_W; cv.height = CARD_H;
  const g = cv.getContext('2d');
  if (!g) return null;
  const mid = CARD_W / 2;
  g.textAlign = 'center';
  g.lineJoin = 'round';

  const vert = (y0: number, y1: number, ...cols: string[]) => {
    const lg = g.createLinearGradient(0, y0, 0, y1);
    cols.forEach((c, i) => lg.addColorStop(i / (cols.length - 1), c));
    return lg;
  };
  const shadow = (color = 'transparent', blur = 0, dy = 0) => { g.shadowColor = color; g.shadowBlur = blur; g.shadowOffsetY = dy; };
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  /** one line of text on baseline `y`, made smaller where it would be wider than `max`; `rim`: its outline */
  const text = (t: string, x: number, y: number, size: number, fill: string | CanvasGradient, o: { font?: string; weight?: number; max?: number; rim?: string; rimW?: number; space?: number } = {}) => {
    const set = (s: number) => { g.font = `${o.weight ?? 400} ${s}px ${o.font ?? DISPLAY}`; g.letterSpacing = `${(o.space ?? 0) * s}px`; };
    set(size);
    const w = g.measureText(t).width;
    if (o.max && w > o.max) set(size * o.max / w);
    if (o.rim) {
      g.strokeStyle = g.fillStyle = o.rim;
      g.lineWidth = o.rimW ?? size * 0.14;
      g.strokeText(t, x, y + size * 0.05);
      g.strokeText(t, x, y);
      shadow();
    }
    g.fillStyle = fill;
    g.fillText(t, x, y);
    g.letterSpacing = '0px';
  };

  // ---- backdrop ----
  g.fillStyle = '#1a1038';
  g.fillRect(0, 0, CARD_W, CARD_H);
  if (bg) {
    const k = Math.max(CARD_W / bg.width, CARD_H / bg.height), w = bg.width * k, h = bg.height * k;
    g.drawImage(bg, (CARD_W - w) / 2, (CARD_H - h) / 2, w, h);
  }
  g.fillStyle = vert(0, CARD_H, 'rgba(18, 8, 46, 0.62)', 'rgba(40, 16, 84, 0.3)', 'rgba(12, 5, 32, 0.86)');
  g.fillRect(0, 0, CARD_W, CARD_H);
  if (d.won) {
    const cy = 360, rg = g.createRadialGradient(mid, cy, 0, mid, cy, 900);
    rg.addColorStop(0, 'rgba(255, 220, 110, 0.5)');
    rg.addColorStop(1, 'rgba(255, 214, 90, 0)');
    g.fillStyle = rg;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.05;
      g.beginPath(); g.moveTo(mid, cy);
      g.lineTo(mid + Math.cos(a) * 1500, cy + Math.sin(a) * 1500);
      g.lineTo(mid + Math.cos(a + 0.11) * 1500, cy + Math.sin(a + 0.11) * 1500);
      g.fill();
    }
    for (let i = 0; i < 70; i++) {
      // scattered by fixed steps (the golden ratio), so the same run always gives the same picture
      g.save();
      g.translate(((i * 0.618034) % 1) * CARD_W, ((i * 0.754878) % 1) * 1180); // none behind the lines at the bottom
      g.rotate(i * 1.7);
      g.globalAlpha = 0.85;
      g.fillStyle = CONF[i % CONF.length];
      if (i % 3) g.fillRect(-5, -11, i % 3 === 1 ? 8 : 13, 21);
      else { g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); }
      g.restore();
    }
  }

  // ---- the game's name ----
  shadow('rgba(0, 0, 0, 0.55)', 24, 8);
  text('Glowpeg Grove', mid, 118, 92, vert(45, 125, '#fffbe0', '#ffd45a', '#f79a2a'), { rim: '#4a1e08', rimW: 18 });

  // ---- the board: the game's panel, its frame (40 of the picture's pixels) drawn 64 wide ----
  const bx = 50, by = 318, bw = CARD_W - 100, bh = 882;
  shadow('rgba(0, 0, 0, 0.6)', 46, 20);
  if (panel) {
    const s = 40, f = 64, W = panel.width, H = panel.height;
    // whole once for the shadow, then its nine pieces
    box(bx + 24, by + 24, bw - 48, bh - 48, 30, '#3a2688');
    shadow();
    const X = [[0, s, bx, f], [s, W - 2 * s, bx + f, bw - 2 * f], [W - s, s, bx + bw - f, f]], Y = [[0, s, by, f], [s, H - 2 * s, by + f, bh - 2 * f], [H - s, s, by + bh - f, f]];
    for (const [sx, sw, dx, dw] of X) for (const [sy, sh, dy, dh] of Y) g.drawImage(panel, sx, sy, sw, sh, dx, dy, dw, dh);
  } else box(bx, by, bw, bh, 40, '#3f2a94');
  shadow();

  // ---- heroes: the one in play in front ----
  const r = 124, hy = 294, off = d.heroes.length > 1 ? 112 : 0;
  for (let i = d.heroes.length - 1; i >= 0; i--) {
    const x = mid + (i ? off : -off), face = faces[i];
    shadow('rgba(0, 0, 0, 0.55)', 30, 12);
    g.beginPath(); g.arc(x, hy, r + 6, 0, 7); g.fillStyle = '#4a2a10'; g.fill();
    shadow();
    g.beginPath(); g.arc(x, hy, r, 0, 7); g.fillStyle = vert(hy - r, hy + r, '#fff2b0', '#f0a830', '#ffe08a', '#b8741a'); g.fill();
    g.save();
    g.beginPath(); g.arc(x, hy, r - 11, 0, 7); g.clip();
    g.fillStyle = vert(hy - r, hy + r, '#6a3fb8', '#241045'); g.fill();
    if (face) g.drawImage(face, x - r + 11, hy - r + 11, 2 * r - 22, 2 * r - 22);
    g.restore();
  }

  // ---- ribbon ----
  const title = d.won ? 'The Grove Is Safe!' : 'The Run Ends', rh = 104, ry = 386;
  g.font = `400 68px ${DISPLAY}`;
  const rw = g.measureText(title).width + 110, rx = mid - rw / 2;
  const [tail, face, edge, rim] = d.won
    ? [['#e09a2a', '#a86414'], ['#ffe48e', '#f5b23a', '#d8891c'], '#8a4a0a', '#6a2a00']
    : [['#6a54d0', '#4a36a0'], ['#b8a8ff', '#7a62e0', '#5a44c0'], '#3a2a80', '#2a1460'];
  for (const k of [-1, 1]) {
    const e = mid + k * rw / 2; // the ribbon's end, its tail beyond it
    g.beginPath();
    g.moveTo(e - k * 24, ry + 24); g.lineTo(e + k * 54, ry + 24); g.lineTo(e + k * 34, ry + 24 + rh / 2); g.lineTo(e + k * 54, ry + 24 + rh); g.lineTo(e - k * 24, ry + 24 + rh);
    g.closePath(); g.fillStyle = vert(ry + 24, ry + 24 + rh, ...tail); g.fill();
  }
  shadow('rgba(0, 0, 0, 0.45)', 22, 10);
  box(rx, ry + 8, rw, rh, 16, edge);
  shadow();
  box(rx, ry, rw, rh, 16, vert(ry, ry + rh, ...face));
  box(rx + 10, ry + 5, rw - 20, 5, 3, 'rgba(255, 255, 255, 0.55)');
  text(title, mid, ry + 75, 68, '#fff', { rim, rimW: 11 });

  // ---- names, line, score ----
  const inner = bw - 130;
  text(d.heroes.map((h) => h.name).join(' & '), mid, 582, 46, '#ffe9a8', { max: inner, rim: 'rgba(30, 12, 70, 0.85)', rimW: 8 });
  text(d.line.toUpperCase(), mid, 632, 33, '#c9b8ff', { max: inner, space: 0.07 });
  shadow('rgba(255, 190, 60, 0.5)', 40);
  text(fmt(d.score), mid, 782, 158, vert(665, 785, '#fffbe0', '#ffd45a', '#f0951f'), { max: inner, rim: '#5a2a08', rimW: 14 });
  text('RUN SCORE', mid, 826, 27, '#b7a5ee', { space: 0.25 });

  // ---- numbers ----
  const tw = 262, gap = 22, tx = mid - (d.stats.length * tw + (d.stats.length - 1) * gap) / 2;
  d.stats.forEach((s, i) => {
    const x = tx + i * (tw + gap);
    box(x, 852, tw, 108, 22, 'rgba(40, 14, 50, 0.5)');
    text(s.value, x + tw / 2, 907, 52, '#ffd23a', { max: tw - 24, rim: '#5a2a0a', rimW: 8 });
    text(s.label, x + tw / 2, 944, 25, '#f3d9b0', { font: BODY, weight: 800, max: tw - 24 });
  });

  // ---- relics and curses: as big as all of them fit into the room left on the board ----
  const top = 978, room = by + bh - 58 - top, n = d.chips.length;
  if (n) {
    let size = 84, per = 1, rows = 1;
    for (; size > 14; size--) {
      per = Math.floor((inner + size * 0.18) / (size * 1.18));
      rows = Math.ceil(n / per);
      if (rows * size * 1.18 - size * 0.18 <= room) break;
    }
    const step = size * 1.18;
    // even rows instead of a full one and a rest
    const even = Math.ceil(n / rows);
    const y0 = top + (room - (rows * step - size * 0.18)) / 2;
    d.chips.forEach((c, i) => {
      const row = Math.floor(i / even), inRow = Math.min(even, n - row * even);
      const x = mid - (inRow * step - size * 0.18) / 2 + (i - row * even) * step, y = y0 + row * step;
      const col = RIM[c.rarity] ?? RIM[1];
      if (c.rarity >= 3) shadow(col, size * 0.2);
      box(x, y, size, size, size * 0.28, col);
      shadow();
      const b = size * 0.06;
      box(x + b, y + b, size - 2 * b, size - 2 * b, size * 0.23, c.rarity ? '#3a2a14' : '#3a1430');
      const art = arts[i], z = size * 0.58;
      if (art) { g.drawImage(art, x + (size - z) / 2, y + (size - z) / 2, z, z); return; }
      // an emoji, centred by what it really covers: each system's font sits differently on the line
      g.font = `${z}px ${BODY}`;
      g.fillStyle = '#fff';
      const m = g.measureText(c.glyph);
      g.fillText(c.glyph, x + size / 2, y + size / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    });
  }

  // ---- where to play ----
  shadow('rgba(0, 0, 0, 0.6)', 16, 4);
  text('Can you beat that?', mid, 1252, 52, '#fff', { rim: '#3a1668', rimW: 11 });
  shadow('rgba(0, 0, 0, 0.8)', 12, 3);
  text(`Play in your browser: ${cardAddress()}`, mid, 1304, 33, '#ffe08a', { font: BODY, weight: 800, max: CARD_W - 100 });
  shadow();

  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}

/** The dialog that shows the share picture and hands it on: to the device's share menu, the clipboard or a file. */
export async function shareRunCard(ui: HTMLElement, d: RunCard, toast: (msg: string) => void) {
  const el = document.createElement('div');
  el.className = 'share-box share-pic';
  el.innerHTML = `<div class="panel"><h3>Share Picture</h3><div class="sp-view"><p class="share-wait">Painting the picture…</p></div><div class="row"><button class="btn small secondary" id="b-spclose">Close</button></div></div>`;
  ui.appendChild(el);
  let url = '';
  const close = () => { el.remove(); if (url) URL.revokeObjectURL(url); url = ''; };
  el.querySelector<HTMLElement>('#b-spclose')!.onclick = close;
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  const blob = await drawRunCard(d).catch((e) => { console.error('share picture', e); return null; });
  if (!el.isConnected) return; // closed meanwhile
  if (!blob) { el.querySelector('.share-wait')!.textContent = 'The picture could not be made on this device.'; return; }
  url = URL.createObjectURL(blob);
  const name = `glowpeg-grove-${Math.round(d.score)}.png`, file = new File([blob], name, { type: 'image/png' });
  el.querySelector('.sp-view')!.innerHTML = `<img src="${url}" width="${CARD_W}" height="${CARD_H}" alt="Your run as a picture: ${fmt(d.score)} points"/>`;
  const row = el.querySelector('.row')!;
  const add = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.className = 'btn small';
    b.textContent = label;
    b.onclick = fn;
    row.insertBefore(b, row.lastElementChild);
  };
  // the picture is ready before these are tapped: browsers share and copy only right after a tap
  const data: ShareData = { files: [file], text: `${fmt(d.score)} points in Glowpeg Grove. Can you beat that? ${pageUrl()}` };
  if (typeof navigator.share === 'function' && navigator.canShare?.(data)) {
    add('Share', () => { navigator.share(data).catch((e) => { if ((e as Error)?.name !== 'AbortError') toast('Sharing did not work: save the picture instead'); }); });
  }
  if (typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function') {
    add('Copy', () => { navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => toast('Picture copied'), () => toast('Copying did not work: save the picture instead')); });
  }
  add('Save', () => {
    const a = document.createElement('a');
    a.href = url; a.download = name;
    a.click();
  });
}
