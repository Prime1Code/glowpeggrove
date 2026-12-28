// What main.ts hands to the screens of the other modes (Replays, the Daily Challenge, the Wildwood Run), and the
// small helpers those screens share.

import type { Renderer } from './render/Renderer';
import type { DuelSetup, GameResult, LevelExtras } from './GameView';
import type { LevelDef } from './levels';
import type { SaveSlot } from './storage';
import type { Challenge } from './progress';
import { heroImg, type Hero } from './heroes';

/** The modes whose levels are started through `Ctx.startExtraLevel`. */
export type LevelMode = 'daily' | 'wild' | 'replay';
export interface Ctx {
  ui: HTMLElement;
  /** the first element of the screen that matches `sel` */
  $: <T extends HTMLElement = HTMLElement>(sel: string) => T;
  h(html: string): void;
  on(sel: string, fn: () => void): void;
  toast(msg: string): void;
  esc(s: string): string;
  backBtn(): string;
  profile(): SaveSlot | null;
  renderer: Renderer;
  /** play a level; `end` gets its result, `exit`/`restart` serve the pause menu and the replay bar,
   *  `run` (its seed) names the run the level belongs to: a new run begins with the hero's theme */
  startExtraLevel(L: LevelDef, hero: string, mode: LevelMode, extra: LevelExtras, end: (r: GameResult) => void, opts?: { exit?: () => void; restart?: () => void; challenge?: Challenge; duel?: DuelSetup; run?: number }): void;
  /** a level is being played right now (its view is open and it has not ended) */
  levelOn(): boolean;
  /** leave the level view for the menus */
  leaveLevel(): void;
  modes(): void;
  /** the main menu */
  home(): void;
  heroUnlocked(id: string): boolean;
  /** the Random card of a hero pick (its data-id is 'random'), highlighted with `sel` */
  randomCard(sel: boolean): string;
  /** where a locked hero joins ("Joins in level N") */
  joinsText(id: string): string;
  /** count a finished Daily or Wildwood level in the statistics */
  record(mode: 'daily' | 'wild' | 'rivals', hero: string, r: GameResult): void;
  bg: string;
}

export const fmt = (n: number) => Math.round(n).toLocaleString();
const CONF = ['#ffd45a', '#ff7ab8', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a'];
/** the confetti of a won results screen: `n` pieces */
export const confetti = (n = 40) => Array.from({ length: n }, (_, k) => `<i class="cf ${['round', 'strip', 'star'][k % 3]}" style="left:${(Math.random() * 100).toFixed(1)}%;background:${CONF[k % CONF.length]};animation-duration:${(3.2 + Math.random() * 2.8).toFixed(2)}s,${(0.9 + Math.random()).toFixed(2)}s;animation-delay:${(-Math.random() * 6).toFixed(2)}s,0s"></i>`).join('');
/** one number of a results screen, with its label */
export const tile = (label: string, value: string) => `<div class="tile"><b>${value}</b><span>${label}</span></div>`;
/** the hero's portrait at the top of a results card */
export const heroMedal = (hero: Hero) => `<div class="medal"><img src="${heroImg(hero)}" alt=""/></div>`;
/** both heroes of a run with Twin Souls (`second`), the one in play in front; one hero: the single portrait */
export const heroMedals = (hero: Hero, second?: Hero) => (second ? heroMedal(second).replace('"medal"', '"medal second"') + heroMedal(hero).replace('"medal"', '"medal first"') : heroMedal(hero));
/** a dialog `box` closes with its Close (.wc-no) button and with a tap beside it */
export const closeOn = (box: HTMLElement, close: () => void) => {
  box.querySelector<HTMLElement>('.wc-no')!.addEventListener('click', close);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
};
