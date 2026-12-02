// Icon buttons use the round green sprites from the CraftPix Jungle GUI pack (public/ui).
const BASE = import.meta.env.BASE_URL;
const img = (name: string) => `<img src="${BASE}ui/i_${name}.webp" alt="" draggable="false"/>`;

export const ICONS = {
  gear: img('settings'),
  book: img('faq'),
  scroll: img('about'),
  music: img('misic'),
  musicOff: img('music_off'),
  back: img('prew'),
  pause: img('pause'),
  lock: '',
};

export const toRoman = (n: number) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] ?? String(n);
