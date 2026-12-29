// The cards of every level list (Hero Trail, Rival Trail, Quick Play, Duel, Co-op) and the sheet that picks a mastery tier
// (Co-op, Rival Trail).

import { MASTERY_NAMES } from './bosses';
import { heroById, heroImg } from './heroes';
import { ICONS } from './icons';
import { esc } from './viewshared';

export const roman = (m: number) => ['', 'I', 'II', 'III'][m] ?? '';
/** Short score for small cards: 174,530 → 175K, 1,234,567 → 1.23M. */
const compact = (n: number) => n < 10000 ? n.toLocaleString('en') : n < 1e6 ? `${Math.round(n / 1000)}K` : `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;

export interface LevelCard {
  /** what a tap finds in `data-i` */
  i: number;
  num: number;
  hero: string;
  /** the backdrop's picture (url) */
  bg: string;
  name: string;
  /** a second line, where there is room for it (HTML) */
  sub: string;
  locked: boolean;
  best?: number;
  /** open, but without a best score */
  note?: string;
  /** none: no stars in this mode */
  stars?: number;
  starsTitle?: string;
  sel?: boolean;
  /** the highest mastery tier open and won with three stars (shown once one is open) */
  mastery?: { open: number; done: number };
}
/** Number, mastery pegs and portrait share the top row; the name below; best score and stars share the foot row. */
export function levelCard(c: LevelCard): string {
  const m = c.mastery;
  return `<div class="level-card ${c.sel ? 'sel' : ''} ${c.locked ? 'locked' : ''}" data-i="${c.i}" ${c.locked ? 'data-locked="1"' : ''} style="--bgimg:url(${c.bg})">
      <div class="num">${c.num}</div><img class="hero" src="${heroImg(heroById(c.hero))}" alt=""/>
      <div class="name">${esc(c.name)}</div><div class="sub">${c.sub}</div>
      <div class="cfoot"><div class="best"${c.best ? ` title="Best: ${c.best.toLocaleString()}"` : ''}>${c.locked ? 'Locked' : c.best ? `Best <b>${compact(c.best)}</b>` : c.note ?? 'New!'}</div>
      ${c.locked || c.stars === undefined ? '' : `<div class="stars" title="${esc(c.starsTitle ?? '')}">${[0, 1, 2].map((k) => `<i class="star ${k < c.stars! ? 'on' : ''}"></i>`).join('')}</div>`}</div>
      ${!c.locked && m && m.open > 0 ? `<div class="mast" title="Mastery: ${m.done > 0 ? `${MASTERY_NAMES[m.done]} won with three stars` : 'Mastery I is open'}">${[1, 2, 3].map((k) => `<i class="mchip mini ${k <= m.done ? 'done' : k <= m.open ? 'open' : ''}">${roman(k)}</i>`).join('')}</div>` : ''}
      ${c.locked ? `<div class="lock">${ICONS.lock}</div>` : ''}</div>`;
}

/** A level with mastery open: choose the mastery tier first (a small sheet over the list); without: straight on.
 *  `line`: what a tier (0: Normal) is like. */
export function masterySheet(o: { ui: HTMLElement; toast: (t: string) => void; name: string; open: number; done: number; line: (m: number) => string; go: (m: number) => void }) {
  const { open, done } = o;
  if (open <= 0) { o.go(0); return; }
  choiceSheet({ ...o, rows: [0, 1, 2, 3].map((m) => ({ chip: roman(m) || '✦', name: MASTERY_NAMES[m], line: o.line(m), mastery: m > 0, done: m > 0 && m <= done, needs: m > open ? MASTERY_NAMES[m - 1] : '' })) });
}
export interface Choice { chip: string; name: string; line: string; mastery: boolean; done: boolean; /** locked: the row to win with three stars first */ needs: string }
/** The sheet itself: one row for each level of difficulty; `go` gets the row's index. */
export function choiceSheet(o: { ui: HTMLElement; toast: (t: string) => void; name: string; rows: Choice[]; go: (i: number) => void }) {
  const sheet = document.createElement('div');
  sheet.className = 'mpick';
  sheet.innerHTML = `<div class="panel ${o.rows.length > 4 ? 'many' : ''}" role="dialog" aria-label="Choose the difficulty">
      <h3>${esc(o.name)}</h3>
      ${o.rows.map((r, i) => `<button class="mopt ${r.needs ? 'locked' : ''}" data-m="${i}" ${r.needs ? 'aria-disabled="true"' : ''}>
          <span class="mchip ${r.mastery ? '' : 'normal'} ${r.done ? 'done' : r.mastery ? 'open' : ''}">${r.chip}</span>
          <span><b>${r.name}${r.done ? ' ★★★' : ''}</b><small>${r.needs ? `Win ${r.needs} with three stars to open it` : r.line}</small></span></button>`).join('')}
      <button class="btn secondary small" data-close>Cancel</button></div>`;
  o.ui.appendChild(sheet);
  const close = () => sheet.remove();
  sheet.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === sheet || t.closest('[data-close]')) { close(); return; }
    const b = t.closest<HTMLElement>('.mopt');
    if (!b) return;
    const { needs } = o.rows[Number(b.dataset.m)];
    if (needs) { o.toast(`Win ${needs} with three stars first`); return; }
    close();
    o.go(Number(b.dataset.m));
  });
}
