// Small things the GameView and its method files (gamehud.ts, gamefx.ts) share.

export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const DUEL_BALLS = 5;
export const DUEL_COLORS = ['#5fd0ff', '#ff8a5a'];

export const isTouch = () => matchMedia('(pointer: coarse)').matches;

/** the score tube: least cells in landscape, and cells in portrait */
export const TUBE_LAND_MIN = 8;
export const TUBE_PORT = 6;
/** how long a boss's hit-point tag stays after a hit (ms) */
export const HP_TAG_MS = 3000;
/** how long a boss news plate stays (ms) */
export const PLATE_MS = 3000;

/** the tooltip of a relic or curse chip (its data-tip/-name/-label/-desc), added to `parent` over the chip, or under it
 *  where there is no room above; never off the screen's sides */
export function chipTip(el: HTMLElement, parent: HTMLElement): HTMLElement {
  const t = document.createElement('div');
  t.className = `chip-tip ${el.dataset.tip ?? ''}`;
  t.setAttribute('role', 'tooltip');
  // the glyph: a picture (data-img), a text of its own (data-glyph) or the chip's text; the text: one paragraph per line,
  // a line `Title|text` with its title in bold (the mastery tiers in the run bar)
  const d = el.dataset, glyph = d.img ? `<img src="${esc(d.img)}" alt=""/>` : esc(d.glyph ?? el.textContent ?? '');
  const para = (l: string) => { const k = l.indexOf('|'); return `<p>${k < 0 ? esc(l) : `<b>${esc(l.slice(0, k))}</b> ${esc(l.slice(k + 1))}`}</p>`; };
  t.classList.toggle('wide', d.wide !== undefined);
  t.innerHTML = `<div class="ct-head"><span class="ct-glyph">${glyph}</span><b>${esc(d.name ?? '')}</b><span class="ware-rar">${esc(d.label ?? '')}</span></div>${(d.desc ?? '').split('\n').map(para).join('')}`;
  parent.appendChild(t);
  const r = el.getBoundingClientRect(), tw = t.offsetWidth, th = t.offsetHeight;
  const left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
  const below = r.top - th - 12 < 8;
  t.classList.toggle('below', below);
  Object.assign(t.style, { left: `${Math.round(left)}px`, top: `${Math.round(below ? r.bottom + 12 : r.top - th - 12)}px` });
  t.style.setProperty('--ax', `${Math.round(r.left + r.width / 2 - left)}px`);
  return t;
}
