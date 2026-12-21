// Small things the GameView and its method files (gamehud.ts, gamefx.ts) share.

export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Emoji that not every system can draw are shown as a picture of our own, the same in every browser (Chrome, Firefox)
// and on every system. 🪶 (Feather, Featherfall I–III) is Unicode 13: Windows 10 and older Android or Linux fonts show
// an empty box for it. The data keep the emoji (relics.json, the relic editor); only the display swaps it.
const svgUri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const GLYPH_ART: Record<string, string> = {
  '🪶': svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="v" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8fc4ff"/><stop offset=".55" stop-color="#d6ebff"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>'
    + '<path d="M16 50C13 36 22 18 38 10c6-3 13-4 18-4-1 6-3 12-6 17l-6 1 4 2c-3 5-7 10-12 14h-6l3 3c-5 4-11 6-19 7z" fill="url(#v)" stroke="#2f5d99" stroke-width="2.4" stroke-linejoin="round"/>'
    + '<path d="M22 42l-5-9M30 34l-4-12M38 26l-1-11M46 18l1-8M26 38l7 4M34 30l8 2M42 22l8 0" fill="none" stroke="#5f8fcc" stroke-width="1.5" stroke-linecap="round" opacity=".75"/>'
    + '<path d="M7 58C20 44 36 26 54 9" fill="none" stroke="#2f5d99" stroke-width="3" stroke-linecap="round"/></svg>'),
};
/** the picture that stands in for an emoji (a data: URL), or undefined where the emoji is shown as it is */
export const glyphArt = (glyph: string): string | undefined => GLYPH_ART[glyph];
/** an emoji as markup: its picture where it has one, else the emoji itself (as the callers showed it before) */
export const glyphHtml = (glyph: string) => {
  const art = glyphArt(glyph);
  return art ? `<img class="glyph-img" src="${esc(art)}" alt="${esc(glyph)}" draggable="false"/>` : glyph;
};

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
