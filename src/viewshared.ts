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
