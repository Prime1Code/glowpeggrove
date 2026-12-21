// A relic as a card (`.ware`): the same in the shop, among the relics to choose from, and on the relic reveal test page
// (debug/relicreveal.html).

import { relicById } from './wildwood';
import { esc, glyphHtml } from './viewshared';

export const RARITY = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];

/** the inside of a relic's card: medal, rarity, name and text */
export const wareInner = (id: string) => {
  const r = relicById(id);
  if (!r) return '';
  return `<span class="ware-medal"><i>${glyphHtml(r.glyph)}</i></span><span class="ware-rar">${RARITY[r.rarity]}</span><b>${esc(r.name)}</b><span class="ware-desc">${esc(r.desc)}</span>`;
};
