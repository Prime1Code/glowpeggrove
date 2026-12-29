import { STRENGTHS } from './rivals';
import { levelCard } from './levelcard';
import { STATIONS, TRAIL_LEVELS, trailBalls, trailShots, WHEEL_RULES, type HouseRule } from './rivaltrail';
import { createRivalScreens, type RivalScreens } from './rivalscreens';
import './style.css';
import { Renderer } from './render/Renderer';
import { GameView, type GameResult, type EndlessRun, type DuelSetup, type LevelExtras } from './GameView';
import { DUEL_BALLS, esc } from './viewshared';
import { confetti, heroMedal, tile, type Ctx, type LevelMode } from './screenctx';
import { createReplayScreens } from './replayscreens';
import { createDailyScreen } from './dailyscreen';
import { createDuelScreens } from './duelscreens';
import { createCoopScreens } from './coopscreens';
import { createMenuScreens } from './menuscreens';
import { createEndlessScreens } from './endlessscreens';
import { createOnlineScreens } from './onlinescreens';
import type { DuelScreens } from './duelscreens';
import type { CoopScreens, CoopRec } from './coopscreens';
import type { MenuScreens } from './menuscreens';
import type { EndlessScreens } from './endlessscreens';
import type { OnlineScreens } from './onlinescreens';
import { createWildwoodScreens } from './wildscreens';
import { coopLevel, levelById } from './bosses';
import { takeReplayHash, setReplayOwner, initReplays, type ReplayRecorder, type ReplayHash } from './replay';
import type { LevelDef } from './levels';
import { Room, validRoomKey, ROOM_CODE } from './net/room';
import { OnlineDuel } from './net/online';
import type { DuelSide } from './game/rules';
import { playablePegs } from './game/field';
import { LEVELS } from './levels';
import { PEG_ART } from './wildview';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import { ICONS } from './icons';
import { BUILD, VERSION } from './version';
import { desktop } from './desktop';
import { initPWA, onInstallChange, reloadIfUpdated, installMode } from './pwa';
import { newTrailsHTML, withTrailHint, noteTrails, trailsOf, wornTrail, STANDARD_TRAIL } from './balltrails';
import { keepScreenOn } from './wakelock';
import { mayGoOn, nextFrame } from './background';
import {
  starsFor, challengeLevel, recordRun, syncAchievements, addStats, countGame, type PlayMode, type RunStats, type Challenge, type Achievement,
} from './progress';
import {
  loadSettings, saveSettings, loadSaves, writeSaves, defaultSettings, setSaver, backupSaves, type SaveSlot, type Settings, type LevelSnapshot,
} from './storage';

const ui = document.getElementById('ui')!;
const canvas = document.getElementById('gl') as HTMLCanvasElement;

let settings: Settings = loadSettings();
const saves = loadSaves();
let slots = saves.slots;
let active = saves.active;
if (active >= 0 && !slots[active]) active = -1;
// saves found under the old keys or in an older structure were migrated while loading: keep them under the new key
// (a copy of the saves as they were is kept first, see Restore)
backupSaves(BUILD);
/** Shown while the saves cannot be stored (storage full or blocked); it stays over every screen until saving works
 *  again or the player taps it away, and comes back at the next failed write after a write that worked. */
let saveFail: HTMLElement | null = null, saveFailed = false;
function savedOrTell(ok: boolean) {
  if (ok) { saveFailed = false; saveFail?.remove(); saveFail = null; return; }
  if (saveFailed) return;
  saveFailed = true;
  saveFail = document.createElement('div');
  saveFail.className = 'toast save-fail';
  saveFail.setAttribute('role', 'alert');
  saveFail.textContent = 'Your progress could not be saved: the browser storage is full or blocked. Tap to close.';
  saveFail.onclick = () => { saveFail?.remove(); saveFail = null; };
  document.body.appendChild(saveFail);
}
// what each profile has unlocked by this build's rewards goes into its save (it stays its own if a later build deals the
// trails out differently)
for (const s of slots) if (s) noteTrails(s);
savedOrTell(writeSaves({ active, slots }));
saveSettings(settings);
void initReplays();

const renderer = new Renderer(canvas, settings);
renderer.showMenu();
audio.setVolumes(settings.musicVolume, settings.sfxVolume);

let view: GameView | null = null;
let currentLevel = 0;
let currentHero = 'thistle';
type Mode = 'herotrail' | 'quick' | 'challenge' | 'endless' | 'duel' | 'online' | LevelMode;
let mode: Mode = 'herotrail';
/** the Endless run in progress: wave about to be played, score and balls carried in, levels seen */
let run: (EndlessRun & { last: number; heroId: string }) | null = null;
const ENDLESS_BALLS = 10, ENDLESS_REFILL = 3;
/** the Duel being played: level, heroes, round (1 or 2) and the finished rounds */
/** `picks` keeps what the players chose ('random' included), `heroes` who actually plays (a random pick is drawn
 *  when the duel starts, and drawn again for a rematch). */
let duelRun: { level: number; levelPick: number; picks: [string, string]; heroes: [string, string]; names: [string, string]; round: number; rounds: DuelSide[][]; coop?: boolean; masteryTier?: number; /** Player 2 is the computer: its strength (index of STRENGTHS) */ cpu?: number; /** a match on the Rival Trail: its level of difficulty (index of TRAIL_LEVELS), its station and the house rule of this round */ trailLevel?: number; station?: number; rule?: HouseRule } | null = null;
let currentChallenge: Challenge | null = null;
/** the level started through startLevel (daily, Wildwood, replays): what its end and pause menu do */
let levelHooks: { end: (r: GameResult) => void; exit?: () => void; restart?: () => void } | null = null;
/** the recording of the game being played, and the replay of the one that ended last (for its results screen) */
let recording: ReplayRecorder | null = null;
let lastReplay: Promise<string | null> = Promise.resolve(null);
/** The game ended: keep its replay. `names`: the players as the game showed them (solo: this profile's player). */
function endRecording(r: GameResult, names?: readonly string[]) {
  lastReplay = replays.finishRecording(recording, r, names);
  recording = null;
  return lastReplay;
}
/** a replay link the page was opened with */
let pendingReplay: ReplayHash | null = takeReplayHash();

const profile = (): SaveSlot | null => (active >= 0 ? slots[active] : null);
setSaver(() => persist());
/** the profile replays are recorded in ("name|created") */
const ownerKey = (p: SaveSlot | null) => (p ? `${p.name}|${p.created}` : undefined);
setReplayOwner(ownerKey(profile()));
function persist() {
  const p = profile();
  if (p) { p.updated = Date.now(); noteTrails(p); }
  setReplayOwner(ownerKey(p));
  savedOrTell(writeSaves({ active, slots }));
}

// ---------------- helpers ----------------
// A screen that draws itself again (a click in a shop, a skill picked in the tree) keeps its place:
// no fade or pop replays and every scrolled box stays where it was. Only a new screen animates in.
const screenKey = (el: Element | null) => el ? `${el.className.replace(/\bstill\b/, '').trim()}|${el.querySelector('h2')?.textContent ?? ''}` : '';
function scrolled(root: Element) {
  const out: [number[], number, number][] = [];
  const walk = (el: Element, path: number[]) => {
    if (el.scrollTop || el.scrollLeft) out.push([path, el.scrollTop, el.scrollLeft]);
    Array.from(el.children).forEach((ch, i) => walk(ch, [...path, i]));
  };
  walk(root, []);
  return out;
}
/** A board that reaches the screen's edge would push the back arrow off it: it then moves in just enough to stay
 *  6px clear (offsetLeft ignores the board's pop-in scale). */
function placeBack() {
  const back = ui.querySelector<HTMLElement>('.panel > .back.on-panel');
  if (!back) return;
  back.style.removeProperty('margin-left');
  const board = back.parentElement as HTMLElement, left = board.offsetLeft + board.clientLeft + back.offsetLeft; // (offsetLeft starts inside the board's frame)
  if (left < 6) back.style.marginLeft = `${6 - left}px`;
  fitTitle(back);
}
/** Narrow screens: a title that would run under the back arrow starts beside it, and gets smaller if that is still too
 *  long; its ribbon stays on the screen. */
function fitTitle(back: HTMLElement) {
  const board = back.parentElement as HTMLElement, h2 = board.querySelector<HTMLElement>(':scope > h2');
  if (!h2) return;
  h2.removeAttribute('style');
  const range = document.createRange(), cs = getComputedStyle(h2), cap = 24;
  range.selectNodeContents(h2);
  // (measured without the board's pop-in scale)
  const text = range.getBoundingClientRect().width / (h2.getBoundingClientRect().width / h2.offsetWidth || 1);
  const mid = board.offsetLeft + board.offsetWidth / 2, from = board.offsetLeft + board.clientLeft + back.offsetLeft + back.offsetWidth + 4, vw = ui.clientWidth;
  if (!text || (mid - text / 2 >= from && h2.offsetWidth <= vw - 8)) return;
  const half = Math.min(h2.offsetWidth / 2, vw / 2 - 4), room = mid + half - cap - from, size = parseFloat(cs.fontSize), fit = Math.min(1, room / text);
  // where the text starts: centred if the arrow leaves it room there, else as near to it as it gets
  const at = Math.max(from, Math.min(mid - (text * fit) / 2, mid + half - cap - text * fit));
  h2.style.setProperty('--cap', `${cap}px`);
  Object.assign(h2.style, {
    boxSizing: 'border-box', minWidth: '0', width: `${2 * half}px`, textAlign: 'left', paddingRight: '0',
    paddingLeft: `${Math.max(0, at - (mid - half) - cap)}px`, fontSize: `${size * fit}px`, lineHeight: `${size}px`,
  });
}
addEventListener('resize', placeBack);
function h(html: string) {
  const old = ui.firstElementChild, key = screenKey(old);
  const keep = key ? scrolled(old!) : [];
  ui.innerHTML = html;
  const nu = ui.firstElementChild;
  // the back arrow sits on the board's top-left corner, not far off in the screen's corner
  const back = nu?.querySelector(':scope > .back'), board = back?.nextElementSibling;
  if (back && board?.classList.contains('panel')) { board.prepend(back); back.classList.add('on-panel'); placeBack(); }
  if (nu?.classList.contains('screen') && !(key && screenKey(nu) === key)) {
    // no scrollbar while the board and logo pop in; back to normal once their pop is over (or after 1 s at the latest)
    const screen = nu as HTMLElement, done = () => screen.classList.remove('popping');
    const popping = () => screen.getAnimations({ subtree: true }).some((a) => (a as CSSAnimation).animationName === 'pop' && a.playState === 'running');
    if (popping()) {
      screen.classList.add('popping');
      screen.addEventListener('animationend', () => { if (!popping()) done(); });
      setTimeout(done, 1000);
    }
  }
  if (nu && key && screenKey(nu) === key) {
    nu.classList.add('still');
    const set: [Element, number, number, number, number][] = [];
    for (const [path, top, left] of keep) {
      let el: Element | undefined = nu;
      for (const i of path) el = el?.children[i];
      if (el) { el.scrollTop = top; el.scrollLeft = left; set.push([el, top, left, el.scrollTop, el.scrollLeft]); }
    }
    // images may not have their height yet: try once more a frame later, unless the screen scrolled itself meanwhile
    if (set.length) requestAnimationFrame(() => set.forEach(([el, top, left, t0, l0]) => {
      if (el.scrollTop === t0 && el.scrollLeft === l0) { el.scrollTop = top; el.scrollLeft = left; }
    }));
  }
  ui.querySelectorAll<HTMLButtonElement>('button, .level-card, .hero-card').forEach((b) => {
    b.addEventListener('pointerenter', () => audio.play('hover', { volume: 0.25 }));
    b.addEventListener('click', () => audio.play('click', { volume: 0.5 }));
  });
}
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => ui.querySelector(sel) as T;
function on(sel: string, fn: () => void) {
  const el = $(sel);
  if (el) el.addEventListener('click', fn);
}
function toast(msg: string) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  ui.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
// Als volle Adresse: url() in einer CSS-Variable (--bgimg) lösen ältere Chromium-Versionen (z. B. Electron 45,
// Chromium 156) relativ zur CSS-Datei in assets/ auf statt zur Seite, und die Vorschaubilder fehlten dann.
const BG = new URL(`${import.meta.env.BASE_URL}bg/`, document.baseURI).href;
const logo = () => `<div class="logo-wrap"><div class="logo-kicker">A Tale of Light &amp; Pegs</div><h1 class="logo">Glowpeg Grove</h1><div class="divider-lg"></div></div>`;
const backBtn = () => `<button class="ibtn back" id="b-back" title="Back" aria-label="Back">${ICONS.back}</button>`;

// ---------------- screens ----------------
/** The start screen invites players to install the game, unless they closed the hint in the last 7 days. */
function installHintWanted() {
  if (!installMode()) return false;
  return Date.now() - (settings.installHint ?? 0) > 7 * 864e5;
}
function installHintHTML() {
  const btn = installMode() === 'inapp' ? 'How?' : 'Show me';
  return `<div class="install-hint" id="install-hint">
      <img src="${import.meta.env.BASE_URL}icons/icon-192.png" alt="" />
      <div class="txt"><b>Get the app</b><span>Full screen, on your home screen, offline too.</span></div>
      <button class="btn small" id="b-hint-install">${btn}</button>
      <button class="hint-x" id="b-hint-close" aria-label="Close">×</button>
    </div>`;
}

function splash() {
  h(`<div class="screen splash" id="splash">
      ${logo()}
      <p class="tagline">An enchanted peg-bouncing game</p>
      <div class="press">${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} to ${pendingJoin() ? "join your friend's room" : 'begin'}</div>
      <div id="install-slot">${installHintWanted() ? installHintHTML() : ''}</div>
    </div>`);
  wireInstallHint();
  // 'click', not 'pointerdown': a press that already swapped the screen would let its click fall through to
  // whatever button of the next screen sits under the finger (e.g. Heroes in the middle of the title menu)
  $('#splash').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#install-hint')) return; // the hint has its own buttons
    audio.unlock();
    audio.playMenu();
    if (!profile()) profilesScreen(true);
    else title();
  });
}
function wireInstallHint() {
  on('#b-hint-install', () => installHelp(splash));
  on('#b-hint-close', () => {
    settings.installHint = Date.now();
    saveSettings(settings);
    $('#install-hint')?.remove();
  });
}

/** Fallback: a main menu never shows a level still running behind it. The way here should have closed the level;
 *  if one is still open, it is closed now (backdrop back to the menu painting) and the console says from where. */
function noLevelBehind(menu: string) {
  if (!view) return;
  console.warn(`${menu}: a level was still open behind the menu (ended: ${view.ended}, paused: ${view.paused}); closed now`);
  levelHooks = null;
  closeView(true);
}

function title() {
  noLevelBehind('title');
  reloadIfUpdated(); // a new version arrived during the last level: switch to it now
  audio.playMenu();
  const p = profile();
  // opened from an invite link: straight into the friend's room
  const join = takePendingJoin();
  if (p && join) { onlineMenu(); void openRoom(join, false); return; }
  if (p && pendingReplay) { const d = pendingReplay; pendingReplay = null; void replays.openReplayLink(d); return; }
  // drop a mid-level save made with an older version of the level layout
  if (p?.herotrail.inProgress && p.herotrail.inProgress.pegCount !== playablePegs(LEVELS[p.herotrail.inProgress.stageId]).length) { p.herotrail.inProgress = null; persist(); }
  if (p && syncAchievements(p).length) persist();
  const resume = p?.herotrail.inProgress;
  h(`<div class="screen">
      ${logo()}
      <p class="tagline">Welcome back, <b>${esc(p?.name ?? 'Traveller')}</b></p>
      <div class="menu">
        ${resume ? `<button class="btn primary" id="b-resume">Continue: ${esc(LEVELS[resume.stageId].name)}</button>` : ''}
        <button class="btn ${resume ? '' : 'primary'}" id="b-play">Play</button>
        <button class="btn secondary" id="b-replays">Replays</button>
        <button class="btn secondary" id="b-ach">Achievements</button>
        <button class="btn secondary" id="b-stats">Statistics</button>
        <button class="btn secondary" id="b-heroes">Heroes</button>
        <button class="btn secondary" id="b-profiles">Save / Load</button>
      </div>
      <div class="menu-icons">
        <button class="ibtn" id="b-settings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
        <button class="ibtn" id="b-howto" title="How to play" aria-label="How to play">${ICONS.book}</button>
        <button class="ibtn" id="b-credits" title="Credits" aria-label="Credits">${ICONS.scroll}</button>
        <button class="ibtn" id="b-mute" title="Music on/off" aria-label="Music on/off">${settings.musicVolume > 0 ? ICONS.music : ICONS.musicOff}</button>
        ${desktop() ? `<button class="ibtn" id="b-quit-app" title="Quit" aria-label="Quit">${ICONS.quit}</button>` : ''}
      </div>
      <div class="version" title="Build ${VERSION}">${VERSION}</div>
    </div>`);
  on('#b-resume', () => resume && startLevel(resume.stageId, resume.heroId, resume.mode ?? 'herotrail', resume));
  on('#b-play', () => modesScreen());
  on('#b-heroes', () => heroesScreen());
  on('#b-replays', () => replays.replaysScreen());
  on('#b-ach', () => achievementsScreen());
  on('#b-stats', () => statsScreen());
  on('#b-howto', () => howTo());
  on('#b-profiles', () => profilesScreen(false));
  on('#b-quit-app', () => desktop()?.quit());
  on('#b-settings', () => settingsScreen(title));
  on('#b-credits', () => credits());
  on('#b-mute', () => {
    // muting remembers the chosen volume; turning the music back on restores it
    if (settings.musicVolume > 0) { settings.musicLast = settings.musicVolume; settings.musicVolume = 0; }
    else settings.musicVolume = settings.musicLast && settings.musicLast > 0 ? settings.musicLast : defaultSettings.musicVolume;
    saveSettings(settings);
    audio.setVolumes(settings.musicVolume, settings.sfxVolume);
    $('#b-mute').innerHTML = settings.musicVolume > 0 ? ICONS.music : ICONS.musicOff;
    toast(settings.musicVolume > 0 ? 'Music on' : 'Music off');
  });
}

/** Modes hidden from the Play menu for now (their code and saved records stay). */
const HIDDEN_MODES = { endless: true, daily: true };

/** Play: every game mode on one screen. */
function modesScreen() {
  noLevelBehind('Play');
  const item = (id: string, name: string, desc: string, primary = false) =>
    `<button class="btn ${primary ? 'primary' : ''}" id="${id}">${name}</button><small class="mode-desc">${desc}</small>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel modes-panel">
        <h2>Play</h2>
        <div class="menu modes">
          ${item('b-trail', 'Hero Trail', 'The levels in order: every one brings a new hero to unlock.', true)}
          ${item('b-rivals', 'Rival Trail', `Beat all ${STATIONS.length} heroes, one after the other.`)}
          ${item('b-quick', 'Quick Play', 'Any unlocked level with any unlocked hero.')}
          ${item('b-chal', 'Challenges', 'Special tasks with fixed heroes.')}
          ${HIDDEN_MODES.endless ? '' : item('b-endless', 'Endless', 'Random levels, wave after wave.')}
          ${item('b-wild', 'Wildwood Run', 'A roguelike trek: relics, curses, a shop and a boss at the end.')}
          ${HIDDEN_MODES.daily ? '' : item('b-daily', 'Daily Challenge', `Today's level, hero and rule, the same for everyone.`)}
          ${item('b-multi', 'Multiplayer', 'A friend or the computer, here or online.')}
        </div>
      </div></div>`);
  on('#b-back', title);
  on('#b-trail', () => levelSelect('herotrail'));
  on('#b-rivals', () => rivalTrail());
  on('#b-quick', () => levelSelect('quick'));
  on('#b-chal', () => challengesScreen());
  on('#b-endless', () => endlessScreen());
  on('#b-multi', () => multiplayerScreen());
  on('#b-wild', () => wildwood.wildMenu());
  on('#b-daily', () => daily.dailyScreen());
}

/** Multiplayer: the two-player modes, on one device or online. */
function multiplayerScreen() {
  noLevelBehind('Multiplayer');
  const item = (id: string, name: string, desc: string, primary = false) =>
    `<button class="btn ${primary ? 'primary' : ''}" id="${id}">${name}</button><small class="mode-desc">${desc}</small>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel modes-panel">
        <h2>Multiplayer</h2>
        <div class="menu modes">
          ${item('b-lduel', 'Local Duel', 'Two players, or you against the computer.', true)}
          ${item('b-lcoop', 'Local Co-op', 'Two players, or you and the computer.')}
          ${item('b-oduel', 'Online Duel', 'Duel a friend on their own phone or computer.')}
          ${item('b-ocoop', 'Online Co-op', 'Fight a boss together, each on your own device.')}
          ${item('b-owild', 'Wildwood Co-op', 'A Wildwood Run with a friend, each on your own device.')}
        </div>
      </div></div>`);
  on('#b-back', modesScreen);
  on('#b-lduel', () => levelSelect('duel'));
  on('#b-lcoop', () => coopSelect());
  on('#b-oduel', () => onlineMenu('duel'));
  on('#b-ocoop', () => onlineMenu('coop'));
  on('#b-owild', () => onlineMenu('wild'));
}

function levelSelect(m: 'herotrail' | 'quick' | 'duel') {
  noLevelBehind('level select');
  mode = m;
  const p = profile()!;
  const cards = LEVELS.map((L, i) => {
    const locked = i > p.herotrail.unlocked;
    // every mode shows its own records
    const rec = m === 'herotrail' ? p.herotrail : m === 'quick' ? p.quick : null;
    const card = levelCard({
      i, num: i + 1, hero: L.heroId, bg: `${BG}${L.theme.bg}_thumb.webp`, name: L.name, sub: L.subtitle, locked,
      best: rec ? rec.best[i] : p.duel.best[i], stars: rec ? rec.stars[i] ?? 0 : undefined, starsTitle: `Stars at ${L.stars.map((t) => t.toLocaleString()).join(' / ')} points`,
    });
    return m === 'herotrail' && i === LEVELS.length - 1 ? withTrailHint(card, p, 'herotrail') : card;
  }).join('');
  const rnd = m === 'herotrail' ? '' : `<div class="level-card random" data-i="${RANDOM_LEVEL}">
      <div class="rnd-face">?</div>
      <div class="name">Random Level</div>
      <div class="sub">Any unlocked level, revealed when you start</div>
    </div>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel levels">
        <h2>${m === 'herotrail' ? 'Hero Trail' : m === 'duel' ? 'Local Duel · Choose a Level' : 'Quick Play'}</h2>
        <div class="level-grid">${rnd}${cards}</div>
        <div class="foot">${m === 'duel' ? `Both rounds are played on this level. Each player has ${5} balls per round plus the free balls they earn.` : `${m === 'herotrail' ? 'New heroes join along the way. Clear a level to unlock the next.' : 'Play any unlocked level with any unlocked hero.'} Clear a level with a high score to earn up to 3 stars.`}</div>
      </div>
    </div>`);
  on('#b-back', () => (m === 'duel' ? multiplayerScreen() : modesScreen()));
  ui.querySelectorAll<HTMLElement>('.level-card').forEach((el) =>
    el.addEventListener('click', () => {
      const i = Number(el.dataset.i);
      if (i > p.herotrail.unlocked) { toast('Clear the previous level first!'); return; }
      // (RANDOM_LEVEL is negative, so it is never locked)
      if (m === 'herotrail') levelIntro(i, LEVELS[i].heroId);
      else if (m === 'duel') duelHeroes(i);
      else heroPick(i);
    }),
  );
}

/** "Random Level" in Quick Play and Duel: the level is drawn (from the unlocked ones) when the game starts. */
const RANDOM_LEVEL = -1;
// (a save can hold unlocked = LEVELS.length after the last level was cleared: the draw stays within the levels)
const resolveLevel = (i: number) => (i !== RANDOM_LEVEL ? i : Math.floor(Math.random() * (Math.min(profile()?.herotrail.unlocked ?? 0, LEVELS.length - 1) + 1)));
const levelLabel = (i: number) => (i === RANDOM_LEVEL ? 'a Random Level' : LEVELS[i].name);

/** The level that introduces a hero (its first level). */
const heroLevel = (id: string) => LEVELS.findIndex((L) => L.heroId === id);
/** A hero joins once the level that introduces them is unlocked. */
const heroUnlocked = (p: SaveSlot | null, id: string) => heroLevel(id) <= (p ? p.herotrail.unlocked : 0);
const joinsText = (id: string) => `Joins in level ${heroLevel(id) + 1}`;
/** "Random" in a hero pick: the hero is drawn (from the unlocked ones) only when the game starts. */
const RANDOM = 'random';
const randomCard = (sel: boolean) => `<div class="hero-card random ${sel ? 'sel' : ''}" data-id="${RANDOM}" data-locked="false">
  <div class="rnd-face">?</div><div><b>Random</b><small>A surprise from your heroes</small><span class="pw">Revealed when you start</span></div></div>`;
/** Leaves the level's view: back to the menu music, and with `menu` to the menu's scene too. */
const closeView = (menu = false) => { view?.destroy(); view = null; if (menu) renderer.showMenu(); audio.playMenu(); };
/** A won results screen: fireworks behind it, until the screen (found by `sel`) is left. */
const fireworks = (sel: string) => {
  const fw = setInterval(() => {
    if (!document.querySelector(sel)) { clearInterval(fw); return; }
    renderer.firework(2 + Math.random() * 16, 7 + Math.random() * 6);
  }, 650);
};
/** The cards of a hero pick (Quick Play, Endless, local duel and co-op): Random, then every hero, `sel` highlighted. */
const heroCards = (p: SaveSlot | null, sel: string) => `${randomCard(sel === RANDOM)}${HEROES.map((hr) => {
  const locked = !heroUnlocked(p, hr.id);
  return `<div class="hero-card ${hr.id === sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}">
            <img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : hr.name}</b><small>${locked ? joinsText(hr.id) : hr.title}</small><span class="pw">${locked ? '???' : hr.powerName}</span></div></div>`;
}).join('')}`;
const resolveHero = (id: string) => {
  if (id !== RANDOM) return id;
  const p = profile(), pool = HEROES.filter((hr) => heroUnlocked(p, hr.id));
  return pool[Math.floor(Math.random() * pool.length)].id;
};
/** Shows who a random pick turned out to be, once the level is up. */
const revealHero = (heroId: string, delay: number, who = '') => {
  const hr = heroById(heroId), v = view;
  setTimeout(() => { if (view === v && v) v.banner(esc(hr.name), `${who ? `${esc(who)} · ` : ''}Random hero · ${esc(hr.powerName)}`); }, delay);
};
/** Duel / co-op: reveals each random pick in turn, as the first round starts. */
const revealPicks = (picks: readonly (string | null)[], heroes: readonly string[], names: readonly string[], wait = 0) => {
  let t = 2700 + wait; // after the "Round 1" banner
  picks.forEach((pk, k) => { if (pk === RANDOM) { revealHero(heroes[k], t, names[k]); t += 2500; } });
};

let lastEndlessPick: string | null = null;
function heroPick(levelIdx: number, endless = false) {
  const p = profile();
  let sel = endless ? (lastEndlessPick ?? run?.heroId ?? 'thistle') : levelIdx === RANDOM_LEVEL ? RANDOM : LEVELS[levelIdx].heroId;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Choose your Hero</h2>
        ${endless ? `<p class="foot" style="margin:-8px 0 14px">Endless: random levels, wave after wave. Start with ${ENDLESS_BALLS} balls, +${ENDLESS_REFILL} for every cleared wave. Your score and spare balls carry over.${p?.endless.best ? `<br/>Best run: <b>${p.endless.best.toLocaleString()}</b> · ${p.endless.waves} waves` : ''}</p>` : ''}
        <div class="heroes">${heroCards(p, sel)}</div>
        <div class="row" style="margin-top:18px"><button class="btn primary" id="b-go">${endless ? 'Start Endless Run' : `Play ${levelLabel(levelIdx)}`}</button></div>
      </div></div>`);
  on('#b-back', () => (endless ? modesScreen() : levelSelect('quick')));
  on('#b-go', () => {
    const hero = resolveHero(sel);
    if (!endless) startLevel(resolveLevel(levelIdx), hero, 'quick');
    else {
      run = { wave: 1, score: 0, balls: ENDLESS_BALLS, heroId: hero, last: -1 };
      lastEndlessPick = sel;
      nextWave();
    }
    if (sel === RANDOM) revealHero(hero, endless ? 2700 : 400);
  });
  // picking a hero only moves the highlight; the screen is not rebuilt
  const cards = ui.querySelectorAll<HTMLElement>('.hero-card');
  cards.forEach((el) =>
    el.addEventListener('click', () => {
      if (el.dataset.locked === 'true') { toast(`${joinsText(el.dataset.id!)} of the Hero Trail.`); return; }
      sel = el.dataset.id!;
      cards.forEach((c) => c.classList.toggle('sel', c === el));
    }),
  );
}

function levelIntro(i: number, heroId: string) {
  const L = LEVELS[i];
  const hero = heroById(heroId);
  renderer.setTheme(L);
  h(`<div class="screen">
      <div class="panel">
        <h2>${L.name}</h2>
        <p class="foot" style="margin:-8px 0 16px">Level ${i + 1} · ${L.subtitle}</p>
        <div class="intro-hero">
          <img src="${heroImg(hero)}" alt=""/>
          <div>
            <h3>${hero.name}, ${hero.title}</h3>
            <p>Hit a <img class="peg-dot" src="${PEG_ART.green}" alt=""/><b>green peg</b> to unleash <b style="color:var(--green)">${hero.powerName}</b>:<br/>${hero.description}</p>
            <p>Clear all <b style="color:var(--orange)">${L.orangeCount} orange pegs</b> with ${L.balls} balls.</p>
            <p class="star-goals">${L.stars.map((t, k) => `<span>${'<i class="star on"></i>'.repeat(k + 1)} ${t.toLocaleString()}</span>`).join('')}</p>
          </div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn secondary" id="b-back">Back</button>
          <button class="btn primary" id="b-go">Begin</button>
        </div>
      </div></div>`);
  on('#b-back', () => levelSelect(mode === 'quick' ? 'quick' : 'herotrail'));
  on('#b-go', () => startLevel(i, heroId, 'herotrail'));
}

/** The ball trail of the other side: online the other player's own, the computer's balls always the Standard one. */
const otherTrail = (d?: DuelSetup): typeof renderer.peerTrail =>
  d?.online?.trail ? { side: 1 - d.online.me, trail: d.online.trail } : d?.rival ? { side: d.rival.side, trail: () => STANDARD_TRAIL.id } : null;

function startLevel(i: number, heroId: string, m: Mode, snap?: LevelSnapshot, chal?: Challenge, online?: DuelSetup) {
  mode = m;
  currentLevel = i;
  currentHero = heroId;
  currentChallenge = m === 'challenge' ? chal ?? currentChallenge : null;
  levelHooks = null;
  view?.destroy();
  ui.innerHTML = '';
  // co-op: the map at the mastery tier chosen for this fight
  const L0 = m === 'online' && net?.L.kind === 'coop' ? coopLevel(i, net.L.mastery ?? 0) : m === 'duel' && duelRun?.coop ? coopLevel(i, duelRun.masteryTier ?? 0) : levelById(i);
  renderer.setTheme(L0);
  const L = challengeLevel(L0, currentChallenge, BUILD);
  const rivalShots = m !== 'duel' || !duelRun ? 0 : duelRun.station !== undefined ? trailShots(STATIONS[duelRun.station], duelRun.trailLevel ?? 0) : duelRun.cpu !== undefined ? STRENGTHS[duelRun.cpu].shots : 0;
  const duel: DuelSetup | undefined = online ?? (m === 'duel' && duelRun ? { heroes: duelRun.heroes, names: duelRun.names, first: duelRun.round === 1 ? 0 : 1, round: duelRun.round, ...(rivalShots ? { rival: { side: 1, shots: rivalShots } } : {}), ...(duelRun.coop ? { coop: { balls: coopBalls(duelRun.level) } } : {}) } : undefined);
  // every game started fresh is recorded (a resumed save is not: its start is gone)
  const extra: LevelExtras = {};
  const match = m === 'duel' && duel && duelRun?.station !== undefined && duelRun.rule ? { ...duelRun, station: duelRun.station, rule: duelRun.rule } : null;
  if (match) {
    // the Rival Trail: the house rule holds for both players
    const spun = !!STATIONS[match.station].rule.wheel, at = WHEEL_RULES.indexOf(match.rule);
    extra.mods = match.rule.mods;
    extra.label = `${match.names[1]} · Round ${match.round}`;
    duel!.note = match.rule.short;
    duel!.timer = match.rule.timer;
    duel!.own = { balls: trailBalls(match.masteryTier ?? 0) };
    if (spun) duel!.wheel = { names: WHEEL_RULES.map((r) => r.slice), index: at, result: match.rule.short, title: 'House Rule' };
  }
  recording = null;
  if (!snap) {
    const masteryTier = L.masteryTier ?? 0, M = masteryTier ? ` · Mastery ${'I'.repeat(masteryTier)}` : '';
    if (duel) {
      const coop = !!duel.coop;
      recording = replays.recorder(coop ? 'coop' : 'duel', L, extra, L.name, {
        sub: match ? `Rival Trail · ${TRAIL_LEVELS[match.trailLevel ?? 0].name} · Round ${duel.round}` : coop ? `Co-op${M}` : `Duel · Round ${duel.round}`, round: duel.round, first: duel.first,
        ...(coop ? { balls: typeof duel.coop!.balls === 'number' ? duel.coop!.balls : duel.coop!.balls[0], ...(masteryTier ? { mastery: masteryTier } : {}) } : { balls: DUEL_BALLS, ...(match?.masteryTier ? { mastery: match.masteryTier } : {}) }),
      });
    } else if (m === 'endless' && run) {
      recording = replays.recorder('endless', L, extra, L.name, { sub: `Endless · Wave ${run.wave}`, balls: run.balls, score: run.score, carry: true });
    } else if (m === 'herotrail' || m === 'quick' || m === 'challenge') {
      recording = replays.recorder(m, L, extra, L.name, { ...(m === 'challenge' ? { sub: currentChallenge?.name, chal: currentChallenge?.id } : m === 'quick' ? { sub: 'Quick Play' } : {}) });
    }
    extra.record = recording ?? undefined;
  }
  renderer.ballTrail = wornTrail(profile(), settings.ballTrail);
  renderer.peerTrail = otherTrail(duel);
  audio.levelOf(duel?.coop ? `${m}:coop` : m);
  view = new GameView(renderer, L, heroId, settings, {
    onEnd: (r) => results(r),
    onPause: () => pause(),
    onHeroInfo: () => heroInfo(),
    onCheckpoint: () => {},
    bossDown: () => coopBossDown(L.id),
    powerIntro: (heroId) => {
      // the one-time power card is part of the Hero Trail; the other modes only show the spark
      const p = profile();
      if (!p || mode !== 'herotrail') return false;
      const seen = p.seen.powers;
      if (seen[heroId]) return false;
      seen[heroId] = Date.now();
      persist();
      return true;
    },
  }, snap, currentChallenge ?? undefined, m === 'endless' && run ? { wave: run.wave, score: run.score, balls: run.balls } : undefined,
  duel, extra);
  if (import.meta.env.DEV) (window as any).__view = view;
  if (snap) {
    const p = profile();
    if (p) { p.herotrail.inProgress = null; persist(); }
  }
}

/** A level of the new modes (daily, Wildwood, replays): its end and pause menu go to the hooks. */
function startExtraLevel(L: LevelDef, heroId: string, m: LevelMode, extra: LevelExtras, end: (r: GameResult) => void, opts: { exit?: () => void; restart?: () => void; challenge?: Challenge; duel?: DuelSetup; run?: number } = {}) {
  mode = m;
  currentLevel = L.id;
  currentHero = heroId;
  currentChallenge = opts.challenge ?? null;
  recording = null;
  levelHooks = { end, exit: opts.exit, restart: opts.restart };
  view?.destroy();
  ui.innerHTML = '';
  renderer.setTheme(L);
  renderer.ballTrail = wornTrail(profile(), settings.ballTrail);
  renderer.peerTrail = otherTrail(opts.duel);
  audio.levelOf(opts.run === undefined ? m : `${m}:${opts.run}`);
  view = new GameView(renderer, L, heroId, settings, {
    onEnd: (r) => results(r),
    onPause: () => pause(),
    onHeroInfo: () => heroInfo(),
    onCheckpoint: () => {},
    powerIntro: () => false,
    onReplayExit: () => (opts.exit ?? quitToMenu)(),
  }, undefined, opts.challenge, undefined, opts.duel, extra);
  if (import.meta.env.DEV) (window as any).__view = view;
}
function leaveLevel() {
  view?.destroy();
  view = null;
  levelHooks = null;
  renderer.showMenu();
  audio.playMenu();
}

/** Show the pause menu; `again` re-opens it from a sub-screen (settings) while still paused. */
function pause(again = false) {
  if (!view || (view.paused && !again)) return;
  // the level is over: its results screen stays (leaving the app must not swap it for the pause menu)
  if (view.ended) return;
  view.paused = true;
  if (mode === 'online' || view.online) { onlinePause(); return; }
  if (levelHooks) { levelPause(); return; }
  const canSave = !!profile() && mode !== 'challenge' && mode !== 'endless' && mode !== 'duel';
  h(`<div class="screen">
      <div class="panel" style="max-width:380px">
        <h2>Paused</h2>
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-cont">Resume</button>
          <button class="btn secondary" id="b-restart">${mode === 'endless' ? 'Restart Run' : mode === 'duel' ? (duelRun?.coop ? 'Restart Fight' : 'Restart Duel') : 'Restart Level'}</button>
          <button class="btn secondary" id="b-settings">Settings</button>
          ${canSave ? '<button class="btn secondary" id="b-save">Save &amp; Quit</button>' : ''}
          <button class="btn danger" id="b-quit">Quit to Menu</button>
        </div>
        <div class="foot">Save &amp; Quit stores your progress from the start of the current turn.</div>
      </div></div>`);
  on('#b-cont', resume);
  on('#b-restart', () => {
    if (mode === 'endless' && run) { run = { wave: 1, score: 0, balls: ENDLESS_BALLS, heroId: run.heroId, last: -1 }; nextWave(); }
    else if (mode === 'duel' && duelRun) { duelRun.round = 1; duelRun.rounds = []; startDuelRound(); }
    else startLevel(currentLevel, currentHero, mode);
  });
  on('#b-settings', () => settingsScreen(() => pause(true), true));
  on('#b-save', () => {
    const p = profile();
    if (p && view?.checkpoint) {
      p.herotrail.inProgress = { ...view.checkpoint, mode: mode === 'quick' ? 'quick' : 'herotrail' };
      persist();
      toast('Game saved!');
    }
    quitToMenu();
  });
  on('#b-quit', quitToMenu);
}
function levelPause() {
  const H = levelHooks!;
  const what = mode === 'replay' ? 'Replay' : mode === 'wild' ? 'Wildwood Run' : 'Daily Challenge';
  h(`<div class="screen">
      <div class="panel" style="max-width:380px">
        <h2>Paused</h2>
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-cont">Resume</button>
          ${H.restart ? `<button class="btn secondary" id="b-restart">${mode === 'replay' ? 'Watch from the Start' : 'Restart Level'}</button>` : ''}
          <button class="btn secondary" id="b-settings">Settings</button>
          <button class="btn danger" id="b-quit">${mode === 'replay' ? 'Leave Replay' : mode === 'wild' ? 'Back to the Run Menu' : 'Quit'}</button>
        </div>
        <div class="foot">${mode === 'wild' ? 'Leaving keeps the run: the level starts over when you continue (with the balls you had).' : mode === 'daily' ? 'A try only counts when the level ends.' : esc(what)}</div>
      </div></div>`);
  on('#b-cont', resume);
  on('#b-restart', () => H.restart?.());
  on('#b-settings', () => settingsScreen(() => pause(true), true));
  on('#b-quit', () => (H.exit ?? quitToMenu)());
}

/** Tapping the hero badge in a game: pause and explain the active hero's power. */
function heroInfo() {
  if (!view || view.paused) return;
  view.paused = true;
  const g = view.game, hr = g.hero;
  const spun = g.spunPower && g.spunPower !== hr.power ? HEROES.find((x) => x.power === g.spunPower) : undefined;
  const charges = g.powerCharges;
  const status = charges > 0 ? `<p class="hi-status">${esc(spun ? spun.powerName : hr.powerName)} is charged${charges > 1 ? ` ×${charges}` : ''}: it works on your next shot.</p>`
    : '<p class="hi-status off">Hit a <b class="gr">green peg</b> to use this power.</p>';
  h(`<div class="screen hero-info">
      <div class="panel" style="max-width:440px">
        <div class="hi-head"><img src="${heroImg(hr)}" alt=""/><div><h2>${esc(hr.name)}</h2><small>${esc(hr.title)}</small></div></div>
        <h3 class="hi-power">${esc(hr.powerName)}</h3>
        <p>${esc(hr.description)}</p>
        ${spun ? `<h3 class="hi-power">Spun: ${esc(spun.powerName)}</h3><p>${esc(spun.description)}</p>` : ''}
        ${status}
        <div class="row" style="margin-top:14px"><button class="btn primary" id="b-cont">Got it</button></div>
      </div></div>`);
  on('#b-cont', resume);
  ui.querySelector('.hero-info')?.addEventListener('pointerdown', (e) => { if (e.target === e.currentTarget) resume(); });
}
function resume() {
  ui.innerHTML = '';
  if (view) view.paused = false;
}
/** Statistics for the modes outside the solo levels; `key` keeps an online result from counting twice. */
const tracked = new Set<string>();
function track(mode: PlayMode, hero: string, won: boolean, s: RunStats | undefined, game: boolean, key?: string) {
  const p = profile();
  if (!p) return;
  if (key) { if (tracked.has(key)) return; tracked.add(key); }
  if (s) addStats(p, s, hero, false);
  if (game) {
    countGame(p, mode, won);
    if (won && !p.stats.heroWins.includes(hero)) p.stats.heroWins.push(hero);
  }
  const fresh = syncAchievements(p);
  persist();
  for (const a of fresh) toast(`Achievement unlocked: ${a.name}`);
}

function quitToMenu() {
  view?.destroy();
  view = null;
  levelHooks = null;
  renderer.showMenu();
  title();
}

// ---------------- online duel ----------------
// Two devices, one room. The host (who opened the room) decides: it picks the level, starts the rounds and keeps
// the results; the guest follows the host's lobby state. Each player picks their own hero. The room stays open
// after a match, so the host can pick the next level without a new invite.

type OnlinePhase = 'wait' | 'stage' | 'heroes' | 'play' | 'between' | 'final';
export interface LobbyState {
  phase: OnlinePhase;
  /** a duel (two rounds, against each other) or co-op (one game, together against a boss) */
  kind: 'duel' | 'coop' | 'wild';
  /** co-op: how the fight ended */
  coop?: { won: boolean; hp: number; max: number; name: string };
  stage: number;
  /** co-op: the mastery tier of the fight (0 = the map as it is) */
  mastery?: number;
  /** the heroes each player is ready with (null = still choosing); host first */
  picks: [string | null, string | null];
  heroes: [string, string];
  names: [string, string];
  round: number;
  seed: number;
  /** id of the round being played (game messages carry it) */
  rid: string;
  rounds: DuelSide[][];
  /** the heroes both players choose from: every hero the host has unlocked */
  pool: string[];
}
let net: {
  room: Room;
  host: boolean;
  /** the other player's id in the room */
  peer: string | null;
  L: LobbyState;
  link: OnlineDuel | null;
  /** this player's hero choice in the pick screen ('random' allowed until Ready) */
  choice: string;
  /** the round whose game has ended on this device */
  ended: string;
  timer: ReturnType<typeof setInterval>;
  since: number;
  /** a peer runs another version of the game */
  verClash: string;
  /** co-op: the map a won fight opened (shown on that fight's results, also when they are drawn again) */
  opened?: { rid: string; def: LevelDef };
  /** co-op: this fight's team record (written once per fight, shown on every redraw of the results) */
  rec?: { rid: string; r: CoopRec };
  /** the guest's own result of the round, kept while it waits for the host's */
  result?: { rid: string; r: GameResult };
  /** co-op: the other player's connection dropped after the boss fell, so this device finished the fight alone */
  alone?: string;
  /** Wildwood co-op: the run has been handed to the Wildwood screens / the friend has left (the room takes no one new) */
  wild?: boolean;
  wildGone?: boolean;
  /** Wildwood co-op, host: the friend may pick the heroes this player has unlocked (ticked before the invite) */
  share?: boolean;
} | null = null;

const JOIN_KEY = 'gg-join';
// the invite key travels after '#': take it out of the address bar at once (it stays in this tab until used)
(() => {
  const m = new RegExp(`[#&]join=(${ROOM_CODE.source})`).exec(location.hash);
  if (!m) return;
  try { sessionStorage.setItem(JOIN_KEY, m[1]); } catch { /* private mode: the link is used right away below */ }
  (window as any).__joinKey = m[1];
  history.replaceState(null, '', location.pathname + location.search);
})();
function pendingJoin(): string | null {
  try { return sessionStorage.getItem(JOIN_KEY) ?? (window as any).__joinKey ?? null; } catch { return (window as any).__joinKey ?? null; }
}
function takePendingJoin() {
  const k = pendingJoin();
  try { sessionStorage.removeItem(JOIN_KEY); } catch { /* ignore */ }
  (window as any).__joinKey = null;
  return k && validRoomKey(k) ? k : null;
}

function results(r: GameResult) {
  if (mode === 'endless') { endlessWave(r); return; }
  if (mode === 'duel') { duelRoundEnd(r); return; }
  if (mode === 'online') { onlineRoundEnd(r); return; }
  if (levelHooks) { levelHooks.end(r); return; }
  const replayId = endRecording(r);
  const p = profile();
  const i = currentLevel;
  const L = LEVELS[i];
  const chal = mode === 'challenge' ? currentChallenge : null;
  const chalDone = !!r.challenge?.done;
  // stars and highscores only count for the level as designed, not for challenge variants;
  // Hero Trail and Quick Play each keep their own (a Quick Play score never shows up in the Hero Trail)
  const starCount = chal ? 0 : starsFor(L, r.score, r.won, r.stats.shots);
  let newBest = false, newStars = false;
  let fresh: Achievement[] = [];
  const trailsBefore = trailsOf(p);
  if (p) {
    // clearing levels (and unlocking the next one) is Hero Trail progress
    if (r.won && mode === 'herotrail') {
      p.herotrail.cleared[i] = true;
      if (i + 1 < LEVELS.length) p.herotrail.unlocked = Math.max(p.herotrail.unlocked, i + 1);
    }
    const rec = mode === 'herotrail' ? p.herotrail : mode === 'quick' ? p.quick : null;
    if (rec) {
      if ((rec.best[i] ?? 0) < r.score) { rec.best[i] = r.score; newBest = true; }
      if ((rec.stars[i] ?? 0) < starCount) { rec.stars[i] = starCount; newStars = true; }
    }
    p.herotrail.inProgress = null;
    fresh = recordRun(p, { level: i, hero: currentHero, won: r.won, score: r.score, aced: r.aced, stats: r.stats, challenge: r.challenge,
      mode: mode === 'quick' ? 'quick' : mode === 'challenge' ? 'challenge' : 'herotrail' });
    persist();
  }
  const happy = chal ? chalDone : r.won;
  // only announce a hero the first time a level introduces them
  const nextHero = !chal && r.won && i + 1 < LEVELS.length && !LEVELS.slice(0, i + 1).some((l) => l.heroId === LEVELS[i + 1].heroId) ? heroById(LEVELS[i + 1].heroId) : null;
  const allDone = !chal && r.won && i === LEVELS.length - 1;
  const hero = heroById(currentHero);
  const ribbon = chal ? (chalDone ? 'Challenge Complete!' : 'Challenge Failed') : r.won ? (allDone ? 'Grove Saved!' : 'Level Cleared!') : 'So Close!';
  const starsRow = chal ? `<div class="chal-goal ${chalDone ? 'ok' : ''}"><b>${esc(chal.name)}</b><span>${esc(chal.desc)}</span></div>`
    : `<div class="stars-row">${[0, 1, 2].map((k) => `<div class="star-slot"><i class="star ${k < starCount ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${(L.stars[k] / 1000).toLocaleString()}K</small></div>`).join('')}</div>`;
  const achHtml = achUnlocked(fresh);
  h(`<div class="screen results ${happy ? 'win' : 'lose'}">
      ${happy ? `<div class="rays"></div><div class="confetti">${confetti(46)}</div>` : ''}
      <div class="res-card">
        ${heroMedal(hero)}
        <div class="ribbon"><span>${ribbon}</span></div>
        <div class="level-name">${esc(L.name)}</div>
        ${starsRow}
        <div class="score-label">Score</div>
        <div class="big-score" id="r-score">0</div>
        ${newBest ? '<div class="newbest">New Best!</div>' : newStars ? '<div class="newbest">New Stars!</div>' : ''}
        ${r.stats.perfect ? '<div class="result-line">✦ Aced · +50,000 ✦</div>' : ''}
        ${r.stats.sharpshooter ? `<div class="result-line">✦ ${r.stats.shots === 1 ? 'One-Ball Wonder' : `Sharpshooter · ${r.stats.shots} balls`} · +${r.stats.sharpshooter.toLocaleString()} ✦</div>` : ''}
        <div class="tiles">
          ${tile('Pegs hit', String(r.stats.pegsHit))}
          ${tile('Biggest shot', r.stats.biggestShot.toLocaleString())}
          ${tile('Best combo', String(r.stats.maxCombo))}
          ${tile('Free balls', String(r.stats.freeBalls))}
          ${tile('Trick shots', String(r.stats.longShots + r.stats.bankShots + (r.stats.rushes ?? 0) + (r.stats.whirls ?? 0)))}
          ${r.stats.ballBonus ? tile('Ball bonus', r.stats.ballBonus.toLocaleString()) : tile('Powers used', String(r.stats.powers))}
        </div>
        ${achHtml}
        ${nextHero && mode === 'herotrail' ? `<div class="unlock"><img src="${heroImg(nextHero)}" alt=""/><span>New hero unlocked: <b>${esc(nextHero.name)}</b>!</span></div>` : ''}
        ${allDone ? `<p class="all-done">You've conquered all ${LEVELS.length} levels. Try for higher scores in Quick Play!</p>` : ''}
        ${newTrailsHTML(trailsBefore, p)}
        ${replays.replayRowHTML()}
        <div class="row">
          ${!chal && r.won && i + 1 < LEVELS.length && (!p || i + 1 <= p.herotrail.unlocked) ? '<button class="btn primary" id="b-next">Next Level</button>' : ''}
          <button class="btn ${happy && !chal ? 'secondary' : 'primary'}" id="b-retry">${happy ? 'Play Again' : 'Try Again'}</button>
          <button class="btn secondary" id="b-menu">${chal ? 'Challenges' : 'Levels'}</button>
        </div>
      </div></div>`);
  if (fresh.length) setTimeout(() => audio.play('gem', { volume: 0.6, rate: 1.2 }), 1400);
  // count the score up
  const el = $('#r-score'), t0 = performance.now(), dur = 1600;
  const tick = () => {
    if (!el.isConnected) return;
    const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(r.score * e).toLocaleString();
    if (k < 1) nextFrame(tick); else el.classList.add('done');
  };
  setTimeout(tick, 350);
  // keep fireworks going behind a win
  if (happy) {
    fireworks('.results.win');
  }
  const backToResults = () => { closeView(true); if (chal) challengesScreen(); else levelSelect(mode === 'quick' ? 'quick' : 'herotrail'); };
  const resMode = mode;
  replays.wireReplayRow(replayId, () => { mode = resMode; backToResults(); });
  // the Grand Finale ode belongs to the level just played: leaving the results returns to the menu music
  on('#b-next', () => { closeView(); mode === 'herotrail' ? levelIntro(i + 1, LEVELS[i + 1].heroId) : heroPick(i + 1); });
  on('#b-retry', () => startLevel(i, currentHero, mode, undefined, chal ?? undefined));
  on('#b-menu', () => {
    closeView(true);
    if (chal) challengesScreen(); else levelSelect(mode === 'quick' ? 'quick' : 'herotrail');
  });
}

// ---------------- Replays, Daily Challenge, Wildwood Run (their screens live in files of their own) ----------------
const levelOn = () => !!view && !view.ended;
/** Fallback: a screen of these modes never covers a level being played (it would come from something that was still
 *  waiting when the level began). The way there should have been stopped earlier; the console says which screen it was. */
const screenH = (html: string) => {
  if (levelOn()) { console.warn('a screen was about to cover the running level, not shown:', /<h2>(.*?)<\/h2>/.exec(html)?.[1] ?? html.slice(0, 80)); return; }
  h(html);
};
const screenCtx: Ctx = {
  ui, $, h: screenH, levelOn, on, toast, esc, backBtn, profile, renderer, startExtraLevel, leaveLevel,
  modes: () => modesScreen(), home: () => title(),
  heroUnlocked: (id) => heroUnlocked(profile(), id),
  randomCard,
  joinsText,
  record: (m, hero, r) => track(m, hero, r.won, r.stats, true),
  bg: BG,
};
const replays = createReplayScreens(screenCtx);
const daily = createDailyScreen(screenCtx, replays);
const wildwood = createWildwoodScreens(screenCtx, replays);

// ---------------- main loop ----------------
// FPS meter (Settings: "Show frame rate"), updated twice a second
const fpsMeter = document.createElement('div');
fpsMeter.className = 'fps-meter';
fpsMeter.hidden = !settings.showFps;
document.body.appendChild(fpsMeter);
let fpsFrames = 0, fpsSince = performance.now();

// ---------------- the screens in files of their own ----------------
// Duel, Co-op, the menus' own screens and Online get what they share with main.ts as `app`: its state through getters
// and setters, the rest as it is. Made last, once all of that exists (nothing here is shown before).
const app = {
  $, BG, ENDLESS_BALLS, ENDLESS_REFILL, RANDOM, RANDOM_LEVEL, backBtn, closeView, endRecording, esc, fireworks, fpsMeter, h, heroLevel, heroPick, heroCards, heroUnlocked, joinsText, levelSelect, modesScreen, multiplayerScreen, on, pause, persist, profile, randomCard, renderer, replays, resolveHero, resolveLevel, resume, revealPicks, startLevel, title, toast, track, ui, wildwood,
  get active() { return active; }, set active(v: typeof active) { active = v; },
  get currentHero() { return currentHero; }, set currentHero(v: typeof currentHero) { currentHero = v; },
  get currentLevel() { return currentLevel; }, set currentLevel(v: typeof currentLevel) { currentLevel = v; },
  get duelRun() { return duelRun; }, set duelRun(v: typeof duelRun) { duelRun = v; },
  get lastReplay() { return lastReplay; }, set lastReplay(v: typeof lastReplay) { lastReplay = v; },
  get mode() { return mode; }, set mode(v: typeof mode) { mode = v; },
  get net() { return net; }, set net(v: typeof net) { net = v; },
  get run() { return run; }, set run(v: typeof run) { run = v; },
  get settings() { return settings; }, set settings(v: typeof settings) { settings = v; },
  get slots() { return slots; }, set slots(v: typeof slots) { slots = v; },
  get view() { return view; }, set view(v: typeof view) { view = v; },
};
export type App = typeof app;
const shared = app as App & DuelScreens & CoopScreens & MenuScreens & RivalScreens & EndlessScreens & OnlineScreens;
const { duelHeroes, startDuelRound, duelRoundEnd } = Object.assign(shared, createDuelScreens(shared));
const { coopSelect, coopBalls, coopBossDown } = Object.assign(shared, createCoopScreens(shared));
const { rivalTrail } = Object.assign(shared, createRivalScreens(shared));
const { achUnlocked, achievementsScreen, challengesScreen, profilesScreen, settingsScreen, statsScreen, heroesScreen, howTo, credits, installHelp } = Object.assign(shared, createMenuScreens(shared));
const { endlessScreen, nextWave, endlessWave } = Object.assign(shared, createEndlessScreens(shared));
const { onlineMenu, openRoom, onlineRoundEnd, onlinePause } = Object.assign(shared, createOnlineScreens(shared));

let last = performance.now();
/** when the frame rate limit lets the next frame through */
let due = 0;
/** the page was hidden since the last visible frame */
let wasHidden = document.hidden;
/** hidden page: a longer gap than this means that the system put the page to sleep */
const ASLEEP_MS = 3000;
/** The pause menu, except in an online game (it goes on without this device, there is nothing to pause). */
function pauseLocal() {
  if (view && !view.paused && !view.online && mode !== 'online') pause();
}
/** Hidden page: the game goes on in real time, in steps no longer than a visible frame may be. */
function hiddenFrame(ms: number) {
  for (let left = ms / 1000; left > 0; left -= 0.05) {
    const dt = Math.min(0.05, left);
    if (view) view.update(dt);
    else renderer.render(dt, { aiming: false, guide: [], guideExtended: false });
  }
}
function frame(now: number) {
  // the system had put the page to sleep (a phone does): nothing went on, so the player gets the pause menu, not a ball
  // that flies on the moment the game is back
  if (wasHidden && now - last > ASLEEP_MS) {
    last = now;
    pauseLocal();
  }
  // frame rate limit: skip display refreshes until the next frame is due (a little slack keeps
  // a 60 FPS limit on a 120 Hz screen at every second refresh instead of drifting). A late frame does not push the
  // next ones back: on a screen whose rate is no multiple of the limit (75, 144, 165 Hz) the average stays at the
  // limit, where counting from the last frame would give only 48 FPS at 144 Hz.
  const minMs = 1000 / settings.fpsLimit;
  if (now < due - 2) { nextFrame(frame); return; }
  due = now < due ? now + minMs : Math.max(now, due + minMs);
  if (document.hidden) {
    const ms = now - last;
    last = now;
    nextFrame(frame); // first, so that an error in one step does not end the loop unseen
    // another page of the game is in front: this one stands still, or both would write their saves over each other
    if (mayGoOn()) hiddenFrame(ms); else pauseLocal();
    return;
  }
  if (wasHidden) { wasHidden = false; fpsFrames = 0; fpsSince = now; }
  renderer.adapt(now - last, minMs);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsFrames++;
  if (now - fpsSince >= 500) {
    if (settings.showFps) fpsMeter.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsSince))} FPS`;
    fpsFrames = 0; fpsSince = now;
  }
  if (view) view.update(dt);
  else renderer.render(dt, { aiming: false, guide: [], guideExtended: false });
  nextFrame(frame);
}
nextFrame(frame);
window.addEventListener('resize', () => { if (!view) renderer.resize(); });
// the window moved to a screen with another pixel density: its size may stay the same, so no resize comes by itself
(function watchDensity() {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
    watchDensity();
    window.dispatchEvent(new Event('resize'));
  }, { once: true });
})();
// the tap zoom on touch screens: a button grows while the finger is on it, at least briefly for a quick tap,
// and shrinks back once it lifts (CSS :hover would keep the last tapped button enlarged)
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  const b = (e.target as Element | null)?.closest<HTMLButtonElement>('.btn');
  if (!b || b.disabled) return;
  b.classList.add('tap');
  const t0 = performance.now();
  const off = () => {
    window.removeEventListener('pointerup', off); window.removeEventListener('pointercancel', off);
    setTimeout(() => b.classList.remove('tap'), Math.max(0, 160 - (performance.now() - t0)));
  };
  window.addEventListener('pointerup', off); window.addEventListener('pointercancel', off);
}, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  wasHidden = true;
  if (!view) return;
  view.letGo();
  // the game goes on in the background (src/background.ts); only a shot with flippers needs the player's hand, so it
  // waits in the pause menu (an online game goes on in any case, and a replay swings them itself)
  if (view.flipping() && !view.watching) pauseLocal();
});

// an update never reloads the page in the middle of a level or while in an online room
initPWA(() => !view && !net);
// the screen stays on while the game is open (a phone would otherwise dim and darken it after its idle time)
keepScreenOn();
onInstallChange(() => {
  // the browser may announce its own install bar a moment after the start screen appears (then ours goes)
  const slot = ui.querySelector<HTMLElement>('#install-slot');
  if (slot) { slot.innerHTML = installHintWanted() ? installHintHTML() : ''; wireInstallHint(); }
});

if (import.meta.env.DEV) { (window as any).__menus = { title, modesScreen, multiplayerScreen, levelSelect }; (window as any).__start = startLevel; (window as any).__audio = audio; (window as any).__results = results; }
splash();
