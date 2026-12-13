import './style.css';
import { Renderer } from './render/Renderer';
import { GameView, type GameResult, type EndlessRun, type DuelSetup, type LevelExtras } from './GameView';
import { DUEL_COLORS, DUEL_BALLS } from './viewshared';
import type { Ctx, LevelMode } from './screenctx';
import { createReplayScreens } from './replayscreens';
import { createDailyScreen } from './dailyscreen';
import { createWildwoodScreens, type CoopLink } from './wildscreens';
import { coopLevel, levelById, masteryEvery, COOP_LEVELS, MASTERY_MAX, MASTERY_NAMES } from './bosses';
import { takeReplayHash, setReplayOwner, initReplays, type ReplayRecorder } from './replay';
import type { LevelDef } from './levels';
import { Room, newRoomKey, validRoomKey, ROOM_CODE, type NetMsg } from './net/room';
import { OnlineDuel } from './net/online';
import qrcode from 'qrcode-generator';
import type { DuelSide } from './game/rules';
import { playablePegs } from './game/field';
import { ACED_BONUS } from './game/rules';
import { LEVELS } from './levels';
import { PEG_ART } from './wildview';
import { loadWild, PROGRESS_STEPS } from './wildwood';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import { ICONS } from './icons';
import { BUILD, VERSION } from './version';
import { initPWA, onInstallChange, reloadIfUpdated, installMode } from './pwa';
import {
  starsFor, totalStars, recordRun, syncAchievements, addStats, countGame, MODE_NAMES, type PlayMode, type RunStats, ACHIEVEMENTS, CHALLENGES,
  challengeById, type Challenge, type Achievement,
} from './progress';
import {
  loadSettings, saveSettings, loadSaves, writeSaves, newSlot, exportSlot, importSlotFile, SLOT_COUNT, defaultSettings, totalScore, setSaver,
  backupSaves, unreadSlot, releaseSlot, type SaveSlot, type Settings, type LevelSnapshot,
} from './storage';
import { findRestorable, type Restorable } from './restore';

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
savedOrTell(writeSaves({ active, slots }));
saveSettings(settings);
initReplays();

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
let duelRun: { level: number; levelPick: number; picks: [string, string]; heroes: [string, string]; names: [string, string]; round: number; rounds: DuelSide[][]; coop?: boolean; masteryTier?: number } | null = null;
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
let pendingReplay: string | null = takeReplayHash();

const profile = (): SaveSlot | null => (active >= 0 ? slots[active] : null);
setSaver(() => persist());
/** the profile replays are recorded in ("name|created") */
const ownerKey = (p: SaveSlot | null) => (p ? `${p.name}|${p.created}` : undefined);
setReplayOwner(ownerKey(profile()));
function persist() {
  const p = profile();
  if (p) p.updated = Date.now();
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
  const left = (back.parentElement as HTMLElement).offsetLeft + back.offsetLeft;
  if (left < 6) back.style.marginLeft = `${6 - left}px`;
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
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const BG = `${import.meta.env.BASE_URL}bg/`;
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

function title() {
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
  const item = (id: string, name: string, desc: string, primary = false) =>
    `<button class="btn ${primary ? 'primary' : ''}" id="${id}">${name}</button><small class="mode-desc">${desc}</small>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel modes-panel">
        <h2>Play</h2>
        <div class="menu modes">
          ${item('b-trail', 'Hero Trail', 'The levels in order: every one brings a new hero to unlock.', true)}
          ${item('b-quick', 'Quick Play', 'Any unlocked level with any unlocked hero.')}
          ${item('b-chal', 'Challenges', 'Special tasks with fixed heroes.')}
          ${HIDDEN_MODES.endless ? '' : item('b-endless', 'Endless', 'Random levels, wave after wave.')}
          ${item('b-wild', 'Wildwood Run', 'A roguelike trek: relics, curses, a shop and a boss at the end.')}
          ${HIDDEN_MODES.daily ? '' : item('b-daily', 'Daily Challenge', `Today's level, hero and rule, the same for everyone.`)}
          ${item('b-multi', 'Multiplayer', 'Duel or co-op with a friend, on one device or online.')}
        </div>
      </div></div>`);
  on('#b-back', title);
  on('#b-trail', () => levelSelect('herotrail'));
  on('#b-quick', () => levelSelect('quick'));
  on('#b-chal', () => challengesScreen());
  on('#b-endless', () => endlessScreen());
  on('#b-multi', () => multiplayerScreen());
  on('#b-wild', () => wildwood.wildMenu());
  on('#b-daily', () => daily.dailyScreen());
}

/** Multiplayer: the two-player modes, on one device or online. */
function multiplayerScreen() {
  const item = (id: string, name: string, desc: string, primary = false) =>
    `<button class="btn ${primary ? 'primary' : ''}" id="${id}">${name}</button><small class="mode-desc">${desc}</small>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel modes-panel">
        <h2>Multiplayer</h2>
        <div class="menu modes">
          ${item('b-lduel', 'Local Duel', 'Two players, one device: one field, two rounds.', true)}
          ${item('b-lcoop', 'Local Co-op', 'Two players, one device: fight a boss together.')}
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
  mode = m;
  const p = profile()!;
  const cards = LEVELS.map((L, i) => {
    const locked = i > p.herotrail.unlocked;
    // every mode shows its own records
    const rec = m === 'herotrail' ? p.herotrail : m === 'quick' ? p.quick : null;
    const best = rec ? rec.best[i] : p.duel.best[i];
    const hero = heroById(L.heroId);
    const nStars = rec?.stars[i] ?? 0;
    const stars = [0, 1, 2].map((k) => `<i class="star ${k < nStars ? 'on' : ''}"></i>`).join('');
    return `<div class="level-card ${locked ? 'locked' : ''}" data-i="${i}" style="--bgimg:url(${BG}${L.theme.bg}_thumb.webp)">
      <div class="num">${i + 1}</div>
      <img class="hero" src="${heroImg(hero)}" alt=""/>
      <div class="name">${L.name}</div>
      <div class="sub">${L.subtitle}</div>
      <div class="best">${best ? `Best: ${best.toLocaleString()}` : locked ? 'Locked' : 'New!'}</div>
      ${rec ? `<div class="stars" title="Stars at ${L.stars.map((t) => t.toLocaleString()).join(' / ')} points">${stars}</div>` : ''}
      ${locked ? `<div class="lock">${ICONS.lock}</div>` : ''}
    </div>`;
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
const resolveLevel = (i: number) => (i !== RANDOM_LEVEL ? i : Math.floor(Math.random() * ((profile()?.herotrail.unlocked ?? 0) + 1)));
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
const revealPicks = (picks: readonly (string | null)[], heroes: readonly string[], names: readonly string[]) => {
  let t = 2700; // after the "Round 1" banner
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
        <div class="heroes">${randomCard(sel === RANDOM)}${HEROES.map((hr) => {
          const locked = !heroUnlocked(p, hr.id);
          return `<div class="hero-card ${hr.id === sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}">
            <img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : hr.name}</b><small>${locked ? joinsText(hr.id) : hr.title}</small><span class="pw">${locked ? '???' : hr.powerName}</span></div></div>`;
        }).join('')}</div>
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

function endlessScreen() {
  heroPick(0, true);
}

/** Levels an Endless run can draw from: everything this profile has unlocked. */
const endlessPool = () => {
  const n = Math.min(LEVELS.length, (profile()?.herotrail.unlocked ?? 0) + 1);
  return Array.from({ length: n }, (_, k) => k);
};

function nextWave() {
  if (!run) return;
  const pool = endlessPool();
  const pickFrom = pool.length > 1 ? pool.filter((k) => k !== run!.last) : pool;
  const i = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  run.last = i;
  startLevel(i, run.heroId, 'endless');
}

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
  const L = currentChallenge?.balls ? { ...L0, balls: currentChallenge.balls } : L0;
  const duel: DuelSetup | undefined = online ?? (m === 'duel' && duelRun ? { heroes: duelRun.heroes, names: duelRun.names, first: duelRun.round === 1 ? 0 : 1, round: duelRun.round, ...(duelRun.coop ? { coop: { balls: coopBalls(duelRun.level) } } : {}) } : undefined);
  // every game started fresh is recorded (a resumed save is not: its start is gone)
  const extra: LevelExtras = {};
  recording = null;
  if (!snap) {
    const masteryTier = L.masteryTier ?? 0, M = masteryTier ? ` · Mastery ${'I'.repeat(masteryTier)}` : '';
    if (duel) {
      const coop = !!duel.coop;
      recording = replays.recorder(coop ? 'coop' : 'duel', L, extra, L.name, {
        sub: coop ? `Co-op${M}` : `Duel · Round ${duel.round}`, round: duel.round, first: duel.first,
        ...(coop ? { balls: typeof duel.coop!.balls === 'number' ? duel.coop!.balls : duel.coop!.balls[0], ...(masteryTier ? { mastery: masteryTier } : {}) } : { balls: DUEL_BALLS }),
      });
    } else if (m === 'endless' && run) {
      recording = replays.recorder('endless', L, extra, L.name, { sub: `Endless · Wave ${run.wave}`, balls: run.balls, score: run.score, carry: true });
    } else if (m === 'herotrail' || m === 'quick' || m === 'challenge') {
      recording = replays.recorder(m, L, extra, L.name, { ...(m === 'challenge' ? { sub: currentChallenge?.name, chal: currentChallenge?.id } : m === 'quick' ? { sub: 'Quick Play' } : {}) });
    }
    extra.record = recording ?? undefined;
  }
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
function startExtraLevel(L: LevelDef, heroId: string, m: LevelMode, extra: LevelExtras, end: (r: GameResult) => void, opts: { exit?: () => void; restart?: () => void; challenge?: Challenge; duel?: DuelSetup } = {}) {
  mode = m;
  currentLevel = L.id;
  currentHero = heroId;
  currentChallenge = opts.challenge ?? null;
  recording = null;
  levelHooks = { end, exit: opts.exit, restart: opts.restart };
  view?.destroy();
  ui.innerHTML = '';
  renderer.setTheme(L);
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

/** One wave of an Endless run ended: carry on after a win, otherwise close the run. */
function endlessWave(r: GameResult) {
  if (!run) return;
  const idP = endRecording(r);
  const p = profile();
  const waveScore = r.score - run.score;
  const cleared = r.won ? run.wave : run.wave - 1;
  let fresh: Achievement[] = [];
  if (p) {
    fresh = recordRun(p, { level: currentLevel, hero: currentHero, won: r.won, score: waveScore, aced: r.aced, stats: r.stats,
      endless: { waves: cleared, score: r.score }, mode: 'endless' });
    persist();
  }
  const achHtml = fresh.length ? `<div class="ach-new"><div class="ach-new-title">Achievement${fresh.length > 1 ? 's' : ''} unlocked!</div>${fresh.map((a, k) => achBadge(a, true, undefined, k)).join('')}</div>` : '';
  const hero = heroById(currentHero);
  const tile = (cls: string, label: string, value: string) => `<div class="tile ${cls}"><b>${value}</b><span>${label}</span></div>`;
  if (r.won) {
    const balls = r.balls + ENDLESS_REFILL;
    h(`<div class="screen results win">
        <div class="rays"></div>
        <div class="res-card">
          <div class="medal"><img src="${heroImg(hero)}" alt=""/></div>
          <div class="ribbon"><span>Wave ${run.wave} Cleared!</span></div>
          <div class="level-name">${esc(LEVELS[currentLevel].name)}</div>
          <div class="score-label">Run score</div>
          <div class="big-score done">${r.score.toLocaleString()}</div>
          <div class="tiles">
            ${tile('t-gold', 'This wave', waveScore.toLocaleString())}
            ${tile('t-green', 'Balls left', String(r.balls))}
            ${tile('t-blue', 'Refill', `+${ENDLESS_REFILL}`)}
            ${r.stats.perfect ? tile('t-violet', 'Aced', '+50,000') : tile('t-violet', 'Best combo', String(r.stats.maxCombo))}
          </div>
          ${achHtml}
          ${replays.replayRowHTML(false)}
          <div class="row">
            <button class="btn primary" id="b-next">Wave ${run.wave + 1} · ${balls} balls</button>
            <button class="btn secondary" id="b-menu">End Run</button>
          </div>
        </div></div>`);
    if (fresh.length) setTimeout(() => audio.play('gem', { volume: 0.6, rate: 1.2 }), 900);
    const end = () => { view?.destroy(); view = null; audio.playMenu(); };
    replays.wireReplayRow(idP, () => {});
    on('#b-next', () => { end(); run = { ...run!, wave: run!.wave + 1, score: r.score, balls }; nextWave(); });
    on('#b-menu', () => { end(); endlessOver(r.score, run!.wave, []); });
    return;
  }
  endlessOver(r.score, cleared, fresh);
}

function endlessOver(score: number, waves: number, fresh: Achievement[]) {
  const p = profile();
  const best = p?.endless?.best ?? score;
  const hero = heroById(run?.heroId ?? currentHero);
  const achHtml = fresh.length ? `<div class="ach-new"><div class="ach-new-title">Achievement${fresh.length > 1 ? 's' : ''} unlocked!</div>${fresh.map((a, k) => achBadge(a, true, undefined, k)).join('')}</div>` : '';
  const tile = (cls: string, label: string, value: string) => `<div class="tile ${cls}"><b>${value}</b><span>${label}</span></div>`;
  h(`<div class="screen results ${waves ? 'win' : 'lose'}">
      <div class="res-card">
        <div class="medal"><img src="${heroImg(hero)}" alt=""/></div>
        <div class="ribbon"><span>Run Over</span></div>
        <div class="level-name">Endless</div>
        <div class="score-label">Final score</div>
        <div class="big-score done">${score.toLocaleString()}</div>
        ${p && score >= best && score > 0 ? '<div class="newbest">New Best!</div>' : ''}
        <div class="tiles">
          ${tile('t-orange', 'Waves cleared', String(waves))}
          ${tile('t-gold', 'Best run', best.toLocaleString())}
          ${tile('t-blue', 'Most waves', String(p?.endless?.waves ?? waves))}
        </div>
        ${achHtml}
        ${replays.replayRowHTML(false)}
        <div class="row">
          <button class="btn primary" id="b-retry">New Run</button>
          <button class="btn secondary" id="b-menu">Menu</button>
        </div>
      </div></div>`);
  const hid = run?.heroId ?? currentHero;
  run = null;
  const end = () => { view?.destroy(); view = null; audio.playMenu(); };
  replays.wireReplayRow(lastReplay, () => {});
  on('#b-retry', () => { end(); run = { wave: 1, score: 0, balls: ENDLESS_BALLS, heroId: hid, last: -1 }; nextWave(); });
  on('#b-menu', () => { end(); renderer.showMenu(); title(); });
}

// ---------------- duel ----------------
/** Both players pick a hero (the same one is allowed). */
function duelHeroes(levelIdx: number, coop = false, masteryTier = 0) {
  const p = profile();
  const prev = duelRun?.levelPick === levelIdx ? duelRun.picks : null;
  // (a co-op map's hero may still be locked: then the pick starts on Random)
  const def = levelIdx === RANDOM_LEVEL || !heroUnlocked(p, levelById(levelIdx).heroId) ? RANDOM : levelById(levelIdx).heroId;
  const pick: [string, string] = prev ? [...prev] : [def, def];
  const names: [string, string] = ['Player 1', 'Player 2'];
  let slot = 0;
  // Player 1 picks first; "Next: Player 2" hands over, after that the button starts the duel
  let p2Seen = !!prev;
  const goLabel = () => (slot === 0 && !p2Seen ? 'Next: Player 2' : coop ? 'Start the Fight' : 'Start Duel');
  const slotInner = (k: number) => {
    if (pick[k] === RANDOM) return `<div class="rnd-face">?</div><span><b>${names[k]}</b><small>Random hero</small></span>`;
    const hr = heroById(pick[k]);
    return `<img src="${heroImg(hr)}" alt=""/><span><b>${names[k]}</b><small>${esc(hr.name)} · ${esc(hr.powerName)}</small></span>`;
  };
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>${coop ? 'Local Co-op' : 'Local Duel'} · Choose Heroes</h2>
        <p class="foot" style="margin:-8px 0 12px">${levelIdx === RANDOM_LEVEL ? 'Random level' : esc(levelById(levelIdx).name)}${coop && masteryTier ? ` · <b>${MASTERY_NAMES[masteryTier]}</b>` : ''} · tap a player above to switch between them. Both may pick the same hero.</p>
        <div class="duel-slots">${[0, 1].map((k) => `<button class="duel-slot${k === slot ? ' sel' : ''}" data-k="${k}" style="--pc:${DUEL_COLORS[k]}">${slotInner(k)}</button>`).join(`<span class="vs">${coop ? '&amp;' : 'VS'}</span>`)}</div>
        <div class="heroes">${randomCard(pick[slot] === RANDOM)}${HEROES.map((hr) => {
          const locked = !heroUnlocked(p, hr.id);
          return `<div class="hero-card ${hr.id === pick[slot] ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}">
            <img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : hr.name}</b><small>${locked ? joinsText(hr.id) : hr.title}</small><span class="pw">${locked ? '???' : hr.powerName}</span></div></div>`;
        }).join('')}</div>
        <div class="row" style="margin-top:16px"><button class="btn primary" id="b-go">${goLabel()}</button></div>
      </div></div>`);
  on('#b-back', () => (coop ? coopSelect() : levelSelect('duel')));
  on('#b-go', () => {
    if (slot === 0 && !p2Seen) {
      slot = 1; p2Seen = true; refresh();
      // bring the player slots back into view so Player 2 sees it is their turn to choose
      ui.querySelector('.duel-slots')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      ui.querySelector('.screen')?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    duelRun = { level: coop ? levelIdx : resolveLevel(levelIdx), levelPick: levelIdx, picks: [...pick], heroes: [resolveHero(pick[0]), resolveHero(pick[1])], names, round: 1, rounds: [], coop, masteryTier: coop ? masteryTier : 0 };
    startDuelRound();
  });
  // choosing only moves highlights and updates the two player slots; the screen is not rebuilt
  const slots = ui.querySelectorAll<HTMLElement>('.duel-slot');
  const cards = ui.querySelectorAll<HTMLElement>('.hero-card');
  const go = $('#b-go');
  const refresh = () => {
    slots.forEach((el, k) => el.classList.toggle('sel', k === slot));
    cards.forEach((c) => c.classList.toggle('sel', c.dataset.id === pick[slot]));
    go.textContent = goLabel();
  };
  slots.forEach((el) => el.addEventListener('click', () => { slot = Number(el.dataset.k); if (slot === 1) p2Seen = true; refresh(); }));
  cards.forEach((el) =>
    el.addEventListener('click', () => {
      if (el.dataset.locked === 'true') { toast(`${joinsText(el.dataset.id!)} of the Hero Trail.`); return; }
      pick[slot] = el.dataset.id!;
      slots[slot].innerHTML = slotInner(slot);
      refresh();
    }),
  );
}

function startDuelRound() {
  if (!duelRun) return;
  const first = duelRun.round === 1 ? 0 : 1;
  startLevel(duelRun.level, duelRun.heroes[first], 'duel');
  if (duelRun.round === 1) revealPicks(duelRun.picks, duelRun.heroes, duelRun.names);
}

/** A duel round ended: show the score so far, then round 2 or the final result. */
function duelRoundEnd(r: GameResult) {
  const d = duelRun;
  if (!d || !r.duel) return;
  const idP = endRecording(r, d.names);
  if (d.coop) { localCoopEnd(r, idP); return; }
  d.rounds.push(r.duel);
  // Duel keeps its own best scores: the best single round on this level, by either player
  const p = profile();
  if (p) {
    const hs = p.duel.best;
    const top = Math.max(r.duel[0].score, r.duel[1].score);
    if ((hs[d.level] ?? 0) < top) { hs[d.level] = top; persist(); }
  }
  const total = (k: number) => d.rounds.reduce((a, rd) => a + rd[k].score, 0);
  const final = d.round >= 2;
  const t0 = total(0), t1 = total(1);
  const winner = !final ? -1 : t0 === t1 ? 2 : t0 > t1 ? 0 : 1;
  // this device's profile is player 1's: each round's shots count, the duel once it is decided
  track('duel', d.heroes[0], winner === 0, r.duel[0].stats, final);
  const heading = !final ? `Round ${d.round} Complete` : winner === 2 ? "It's a Draw!" : `${d.names[winner as 0 | 1]} Wins!`;
  const rows = [0, 1].map((k) => {
    const hr = heroById(d.heroes[k]);
    const cells = [0, 1].map((ri) => `<td>${d.rounds[ri] ? d.rounds[ri][k].score.toLocaleString() : '–'}</td>`).join('');
    const st = d.rounds.map((rd) => rd[k].stats);
    const sum = (f: (s: DuelSide['stats']) => number) => st.reduce((a, x) => a + f(x), 0);
    const best = (f: (s: DuelSide['stats']) => number) => st.reduce((a, x) => Math.max(a, f(x)), 0);
    return `<tr class="${winner === k ? 'win' : ''}" style="--pc:${DUEL_COLORS[k]}">
      <th><img src="${heroImg(hr)}" alt=""/><span><b>${d.names[k]}</b><small>${esc(hr.name)}</small></span></th>${cells}<td class="tot">${total(k).toLocaleString()}</td></tr>
      <tr class="sub"><td colspan="4"><b class="or">Orange ${sum((s) => s.orange ?? 0)}</b> · Pegs ${sum((s) => s.pegsHit)} · Best shot ${best((s) => s.biggestShot).toLocaleString()} · Best combo ${best((s) => s.maxCombo)} · Free balls ${sum((s) => s.freeBalls)}${sum((s) => s.longShots) + sum((s) => s.bankShots) ? ` · <b class="or">Long shots ${sum((s) => s.longShots)} · Bank shots ${sum((s) => s.bankShots)}</b>` : ''}</td></tr>`;
  }).join('');
  const happy = final && winner !== 2;
  h(`<div class="screen results ${final ? 'win' : 'lose'}">
      ${happy ? '<div class="rays"></div>' : ''}
      <div class="res-card duel-card">
        <div class="medal"><img src="${heroImg(heroById(d.heroes[winner === 1 ? 1 : 0]))}" alt=""/></div>
        <div class="ribbon"><span>${esc(heading)}</span></div>
        <div class="level-name">${esc(LEVELS[d.level].name)}${r.won ? ' · cleared' : ''}</div>
        <table class="duel-table">
          <thead><tr><th></th><th>Round 1</th><th>Round 2</th><th>Total</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${replays.replayRowHTML(final)}
        <div class="row">
          ${final ? '<button class="btn primary" id="b-again">Rematch</button><button class="btn secondary" id="b-setup">New Duel</button>'
            : `<button class="btn primary" id="b-next">Round 2 · ${esc(d.names[1])} starts</button>`}
          <button class="btn secondary" id="b-menu">Menu</button>
        </div>
      </div></div>`);
  if (happy) {
    audio.play('win', { volume: 0.4 });
    const fw = setInterval(() => {
      if (!document.querySelector('.results.win')) { clearInterval(fw); return; }
      renderer.firework(2 + Math.random() * 16, 7 + Math.random() * 6);
    }, 650);
  }
  const leave = () => { view?.destroy(); view = null; audio.playMenu(); };
  replays.wireReplayRow(idP, () => { duelRun = null; replays.replaysScreen('recent'); });
  on('#b-next', () => { leave(); d.round = 2; startDuelRound(); });
  on('#b-again', () => { leave(); d.round = 1; d.rounds = []; d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])]; d.level = resolveLevel(d.levelPick); startDuelRound(); });
  on('#b-setup', () => { leave(); renderer.showMenu(); duelHeroes(d.level); });
  on('#b-menu', () => { leave(); duelRun = null; renderer.showMenu(); title(); });
}

// ---------------- local co-op ----------------
/** Co-op on one device: choose one of the boss maps (the same as online). */
function coopSelect() {
  mode = 'duel';
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel levels">
        <h2>Local Co-op · Choose a Boss</h2>
        <div class="level-grid">${coopCards(duelRun?.coop ? duelRun.level : -1)}</div>
      </div></div>`);
  on('#b-back', multiplayerScreen);
  ui.querySelectorAll<HTMLElement>('.level-card').forEach((el) => el.addEventListener('click', () => {
    if (el.dataset.locked) { toast(lockedCoopText(Number(el.dataset.i))); return; }
    const id = Number(el.dataset.i);
    pickMastery(id, (m) => duelHeroes(id, true, m));
  }));
}
/** Index of the last co-op map this profile has open (they open one by one). */
const coopOpen = () => Math.min(COOP_LEVELS.length - 1, profile()?.coop.open ?? 0);
const coopBoss = (id: number) => levelById(id).pegs.find((pg) => pg.boss)!.boss!;
/** a co-op map's bosses: their names and hit points together ("2 bosses" on a twin map) */
const coopBossInfo = (id: number) => {
  const bs = levelById(id).pegs.filter((pg) => pg.boss).map((pg) => pg.boss!);
  return { name: bs.length > 1 ? `${bs.length} bosses` : bs[0].name, hp: bs.reduce((a, b) => a + b.hp, 0) };
};
/** balls per player on a co-op map */
const coopBalls = (id: number) => levelById(id).balls;
/** the co-op maps this profile has won (older profiles: every map before the open one) */
const coopWonSet = () => {
  const p = profile(), s = new Set(p?.coop.won ?? []);
  for (let i = 0; i < (p?.coop.open ?? 0); i++) s.add(i);
  return s;
};
/** A co-op map is open when it is next in this profile's own line, or once it was won (also with a friend further along). */
const coopIsOpen = (i: number) => i <= coopOpen() || coopWonSet().has(i);
/** the boss to beat for a locked map: the one before it, or (if that one was won with a friend) this profile's next map */
const lockedCoopText = (id: number) => {
  const prev = id - 200 - 1;
  return `Defeat ${coopBoss(200 + (coopWonSet().has(prev) ? coopOpen() : prev)).name} first`;
};
/** A co-op map was won (by every player in the game, each in their own profile): it counts as won, and this
 *  profile's own line moves on only past maps it has won, so winning a later map with a friend opens that map
 *  but skips nothing. Returns the newly opened next map, if any. */
function unlockCoop(level: number) {
  const p = profile();
  if (!p || level < 200) return null;
  const i = level - 200;
  const won = p.coop.won;
  if (!won.includes(i)) won.push(i);
  const all = coopWonSet(), before = p.coop.open;
  let u = before;
  while (u + 1 < COOP_LEVELS.length && all.has(u)) u++;
  p.coop.open = u;
  persist();
  return u > before ? COOP_LEVELS[u] : null;
}
/** Co-op: the team's score and stars for a map, kept in this player's profile (both players online, each in their own). */
function recordCoop(level: number, sides: DuelSide[] | undefined, won: boolean, masteryTier = 0) {
  const L = coopLevel(level, masteryTier), i = level - 200;
  const total = (sides ?? []).reduce((a, s) => a + s.score, 0);
  const stars = starsFor(L, total, won);
  let newBest = false, newStars = false, openedMasteryTier = 0;
  const p = profile();
  if (p) {
    const rec = p.coop;
    if (total > (rec.best[i] ?? 0)) { rec.best[i] = total; newBest = true; }
    if (stars > (rec.stars[i] ?? 0)) { rec.stars[i] = stars; newStars = true; }
    // three stars open the next mastery tier
    if (stars === 3) {
      const before = masteryOpen(i), ms = p.coop.mastery;
      ms[i] = Math.max(ms[i] ?? 0, masteryTier);
      if (masteryOpen(i) > before) openedMasteryTier = masteryOpen(i);
    }
    persist();
  }
  return { stars, newBest, newStars, openedMastery: openedMasteryTier };
}
/** the highest mastery tier open on a co-op map (index): three stars open the first, three stars on a tier the next */
const masteryOpen = (i: number) => {
  const p = profile(), won = p?.coop.mastery[i];
  return won !== undefined ? Math.min(MASTERY_MAX, won + 1) : (p?.coop.stars[i] ?? 0) >= 3 ? 1 : 0;
};
/** the highest mastery tier won with three stars on a map (-1: none) */
const masteryDone = (i: number) => profile()?.coop.mastery[i] ?? ((profile()?.coop.stars[i] ?? 0) >= 3 ? 0 : -1);
/** A co-op map with mastery open: choose the mastery tier first (a small sheet over the map list); without: straight on. */
function pickMastery(id: number, go: (m: number) => void) {
  const i = id - 200, open = masteryOpen(i), done = masteryDone(i);
  if (open <= 0) { go(0); return; }
  const L = levelById(id), hp = coopBossInfo(id).hp;
  const hpAt = (m: number) => coopLevel(id, m).pegs.reduce((s, p) => s + (p.boss?.hp ?? 0), 0);
  const line = (m: number) => m === 0 ? `The map as it is · ${hp} HP`
    : `${hpAt(m)} HP · uses a skill every ${masteryEvery(m) === 2 ? '2nd' : masteryEvery(m) === 3 ? '3rd' : '4th'} shot · +${m} red peg${m > 1 ? 's' : ''}${m >= 2 ? ' · +1 green peg' : ''}`;
  const sheet = document.createElement('div');
  sheet.className = 'mpick';
  sheet.innerHTML = `<div class="panel" role="dialog" aria-label="Choose the mastery tier">
      <h3>${esc(L.name)}</h3>
      ${[0, 1, 2, 3].map((m) => {
        const locked = m > open;
        return `<button class="mopt ${locked ? 'locked' : ''}" data-m="${m}" ${locked ? 'aria-disabled="true"' : ''}>
          <span class="mchip ${m && m <= done ? 'done' : m ? 'open' : 'normal'}">${m ? roman(m) : '✦'}</span>
          <span><b>${MASTERY_NAMES[m]}${m && m <= done ? ' ★★★' : ''}</b><small>${locked ? `Win ${MASTERY_NAMES[m - 1]} with three stars to open it` : line(m)}</small></span></button>`;
      }).join('')}
      <button class="btn secondary small" data-close>Cancel</button></div>`;
  ui.appendChild(sheet);
  const close = () => sheet.remove();
  sheet.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === sheet || t.closest('[data-close]')) { close(); return; }
    const b = t.closest<HTMLElement>('.mopt');
    if (!b) return;
    if (b.classList.contains('locked')) { toast(`Win ${MASTERY_NAMES[Number(b.dataset.m) - 1]} with three stars first`); return; }
    close();
    go(Number(b.dataset.m));
  });
}
/** Short score for small cards: 174,530 → 175K, 1,234,567 → 1.23M. */
const compact = (n: number) => n < 10000 ? n.toLocaleString('en') : n < 1e6 ? `${Math.round(n / 1000)}K` : `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;
const roman = (m: number) => ['', 'I', 'II', 'III'][m] ?? '';
type CoopRec = ReturnType<typeof recordCoop>;
function coopCards(sel: number) {
  const won = coopWonSet();
  return COOP_LEVELS.map((Lv, i) => {
    const b = coopBossInfo(Lv.id), locked = !coopIsOpen(i);
    const rec = profile()?.coop, best = rec?.best[i] ?? 0, nStars = rec?.stars[i] ?? 0;
    return `<div class="level-card coop ${Lv.id === sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-i="${Lv.id}" ${locked ? 'data-locked="1"' : ''} style="--bgimg:url(${BG}${Lv.theme.bg}_thumb.webp)">
      <div class="num">${i + 1}</div><img class="hero" src="${heroImg(heroById(Lv.heroId))}" alt=""/>
      <div class="name">${esc(Lv.name)}</div><div class="sub">${esc(b.name)} · ${b.hp} HP${Lv.red ? ` · <img class="red-dot" src="${PEG_ART.red}" alt="Red pegs" title="Red pegs"/>` : ''}</div>
      <div class="cfoot"><div class="best"${best ? ` title="Best: ${best.toLocaleString()}"` : ''}>${locked ? 'Locked' : best ? `Best <b>${compact(best)}</b>` : won.has(i) ? 'Defeated ✦' : 'New!'}</div>
      ${locked ? '' : `<div class="stars" title="Team stars at ${Lv.stars.map((t) => t.toLocaleString()).join(' / ')} points">${[0, 1, 2].map((k) => `<i class="star ${k < nStars ? 'on' : ''}"></i>`).join('')}</div>`}</div>
      ${!locked && masteryOpen(i) > 0 ? `<div class="mast" title="Mastery: ${masteryDone(i) > 0 ? `${MASTERY_NAMES[masteryDone(i)]} won with three stars` : 'Mastery I is open'}">${[1, 2, 3].map((m) => `<i class="mchip mini ${m <= masteryDone(i) ? 'done' : m <= masteryOpen(i) ? 'open' : ''}">${roman(m)}</i>`).join('')}</div>` : ''}
      ${locked ? `<div class="lock">${ICONS.lock}</div>` : ''}</div>`;
  }).join('');
}
/** The co-op results card (local and online). */
function coopCardHTML(o: { masteryTier?: number; level: number; names: [string, string]; heroes: [string, string]; sides?: DuelSide[]; won: boolean; hp?: number; max?: number; boss?: string; me?: number; foot?: string; buttons: string; opened?: LevelDef | null; rec?: CoopRec; replay?: string }) {
  const rows = [0, 1].map((k) => {
    const hr = heroById(o.heroes[k]), s = o.sides?.[k];
    return `<tr style="--pc:${DUEL_COLORS[k]}">
      <th><img src="${heroImg(hr)}" alt=""/><span><b>${esc(o.names[k])}${k === o.me ? ' (you)' : ''}</b><small>${esc(hr.name)}</small></span></th>
      <td>${(s?.stats.boss ?? 0).toLocaleString()}</td><td>${(s?.stats.orange ?? 0).toLocaleString()}</td><td class="tot">${(s?.score ?? 0).toLocaleString()}</td></tr>`;
  }).join('');
  const total = (o.sides ?? []).reduce((a, s) => a + s.score, 0);
  const boss = o.boss ?? 'The boss';
  const hpPct = o.hp !== undefined && o.max ? Math.round((o.hp / o.max) * 100) : 100;
  return `<div class="screen results online-res ${o.won ? 'win' : 'lose'}">
      ${o.won ? '<div class="rays"></div>' : ''}
      <div class="res-card duel-card">
        <div class="medal"><img src="${heroImg(heroById(o.heroes[o.me ?? 0]))}" alt=""/></div>
        <div class="ribbon"><span>${o.won ? 'Victory Together!' : 'The Boss Prevails'}</span></div>
        <div class="level-name">${esc(levelById(o.level).name)} · ${o.masteryTier ? MASTERY_NAMES[o.masteryTier] : 'Co-op'}</div>
        <div class="coop-hp"><div class="coop-hp-bar"><i style="width:${hpPct}%"></i></div><small>${o.won ? `${esc(boss)} ${boss.includes(' & ') ? 'are' : 'is'} defeated` : `${esc(boss)} ${boss.includes(' & ') ? 'have' : 'has'} ${o.hp ?? '?'} of ${o.max ?? '?'} health left`}</small></div>
        ${o.rec ? `<div class="stars-row">${[0, 1, 2].map((k) => `<div class="star-slot"><i class="star ${k < o.rec!.stars ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${(coopLevel(o.level, o.masteryTier ?? 0).stars[k] / 1000).toLocaleString()}K</small></div>`).join('')}</div>` : ''}
        <div class="score-label">Team score</div>
        <div class="big-score done">${total.toLocaleString()}</div>
        ${o.rec?.newBest ? '<div class="newbest">New Best!</div>' : o.rec?.newStars ? '<div class="newbest">New Stars!</div>' : ''}
        <table class="duel-table">
          <thead><tr><th></th><th>Boss damage</th><th>Orange</th><th>Score</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${o.rec?.openedMastery ? `<div class="unlock"><span class="mchip done big">${roman(o.rec.openedMastery)}</span><span><b>${MASTERY_NAMES[o.rec.openedMastery]}</b> is open on this map: a tougher boss, more red pegs!</span></div>` : ''}
        ${o.opened ? `<div class="unlock"><img src="${heroImg(heroById(o.opened.heroId))}" alt=""/><span>New boss map unlocked: <b>${esc(o.opened.name)}</b>!</span></div>` : ''}
        ${o.foot ?? ''}
        ${o.replay ?? ''}
        <div class="row">${o.buttons}</div>
      </div></div>`;
}
function coopFireworks(won: boolean) {
  if (!won) return;
  audio.play('win', { volume: 0.4 });
  const fw = setInterval(() => {
    if (!document.querySelector('.online-res.win')) { clearInterval(fw); return; }
    renderer.firework(2 + Math.random() * 16, 7 + Math.random() * 6);
  }, 650);
}
/** Local co-op: the map a defeated boss opened (unlocked the moment the boss fell, shown on the results). */
let localOpened: { level: number; def: LevelDef } | null = null;
/** A co-op boss fell (the fever starts): the next map opens right away, for both players online, so a
 *  connection lost during the celebration cannot cost it. */
function coopBossDown(level: number) {
  if (level < 200) return; // Wildwood bosses are no co-op maps
  const fresh = unlockCoop(level);
  if (!fresh) return;
  if (net && net.L.kind === 'coop') net.opened = { rid: net.L.rid, def: fresh };
  else localOpened = { level: level, def: fresh };
}
function localCoopEnd(r: GameResult, idP: Promise<string | null>) {
  const d = duelRun!;
  const won = r.won;
  const opened = won ? (unlockCoop(d.level) ?? (localOpened?.level === d.level ? localOpened.def : null)) : null;
  localOpened = null;
  const hasNext = won && d.level - 200 + 1 < COOP_LEVELS.length;
  const rec = recordCoop(d.level, r.duel, won, d.masteryTier ?? 0);
  track('coop', d.heroes[0], won, r.duel?.[0]?.stats, true);
  h(coopCardHTML({
    masteryTier: d.masteryTier, level: d.level, names: d.names, heroes: d.heroes, sides: r.duel, won, hp: r.boss?.hp, max: r.boss?.max, boss: r.boss?.name, opened, rec, replay: replays.replayRowHTML(),
    buttons: `${hasNext ? '<button class="btn primary" id="b-cnext">Next Boss</button>' : ''}${won ? `<button class="btn ${hasNext ? 'secondary' : 'primary'}" id="b-cagain">Fight Again</button>` : '<button class="btn primary" id="b-cagain">Try Again</button>'}
      <button class="btn secondary" id="b-csetup">Change Heroes</button><button class="btn secondary" id="b-menu">Menu</button>`,
  }));
  coopFireworks(won);
  const leave = () => { view?.destroy(); view = null; audio.playMenu(); };
  replays.wireReplayRow(idP, () => { duelRun = null; replays.replaysScreen('recent'); });
  on('#b-cagain', () => { leave(); d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])]; startDuelRound(); });
  on('#b-cnext', () => {
    leave();
    d.level += 1;
    d.masteryTier = 0;
    d.levelPick = d.level;
    d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])];
    startDuelRound();
  });
  on('#b-csetup', () => { leave(); renderer.showMenu(); duelHeroes(d.level, true, d.masteryTier ?? 0); });
  on('#b-menu', () => { leave(); duelRun = null; renderer.showMenu(); title(); });
}

// ---------------- online duel ----------------
// Two devices, one room. The host (who opened the room) decides: it picks the level, starts the rounds and keeps
// the results; the guest follows the host's lobby state. Each player picks their own hero. The room stays open
// after a match, so the host can pick the next level without a new invite.

type OnlinePhase = 'wait' | 'stage' | 'heroes' | 'play' | 'between' | 'final';
interface LobbyState {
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

const myName = () => profile()?.name ?? 'Player';
const inviteUrl = (key: string) => `${location.origin}${location.pathname}#join=${key}`;
const newLobby = (kind: 'duel' | 'coop' | 'wild' = 'duel'): LobbyState => ({
  phase: 'wait', kind, stage: kind === 'coop' ? 200 : 0, picks: [null, null], heroes: ['thistle', 'thistle'], names: [myName(), ''], round: 1, seed: 0, rid: '', rounds: [],
  pool: HEROES.filter((hr) => heroUnlocked(profile(), hr.id)).map((hr) => hr.id),
});
/** A hero from the room's pool ('random' draws one). */
const poolHero = (id: string, pool: string[]) => (id !== RANDOM && pool.includes(id) ? id : pool[Math.floor(Math.random() * pool.length)] ?? 'thistle');
const rid = () => Math.random().toString(36).slice(2, 10);
/** co-op: each player's balls against the boss */

/** Wildwood co-op: what the Wildwood screens get of the room. */
function coopLink(n: NonNullable<typeof net>): CoopLink {
  return {
    host: n.host,
    partner: n.host ? n.room.peerList.find(([id]) => id === n.peer)?.[1].name ?? n.L.names[1] : n.L.names[0],
    send: (m) => { if (net === n && n.peer && !n.wildGone) n.room.send(m, n.peer); },
    duel: (rid) => (n.link = new OnlineDuel(n.room, n.host ? 0 : 1, rid)),
    away: () => net !== n || peerGone(n),
    leave: (msg) => { if (net === n) exitOnline(msg); else { wildwood.coopEnd(); multiplayerScreen(); } },
    live: () => net === n,
  };
}

/** Online Duel / Online Co-op: open a room of that kind, or join a friend's (an invite link joins whatever the host opened). */
function onlineMenu(kind?: 'duel' | 'coop' | 'wild') {
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel online-panel" style="max-width:520px">
        <h2>${kind === 'coop' ? 'Online Co-op' : kind === 'wild' ? 'Wildwood Co-op' : kind === 'duel' ? 'Online Duel' : 'Play Online'}</h2>
        <p class="foot" style="margin:-6px 0 14px">${kind === 'coop' ? 'Team up against a boss, each on your own phone or computer' : kind === 'wild' ? 'Walk a Wildwood Run with a friend, each on your own phone or computer' : 'Duel a friend on their own phone or computer'}: open a room and send them the invite link.${kind === 'wild' ? ' To carry on a saved co-op run, open a room with the same friend again.' : ''}</p>
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-create">Open a Room</button>
        </div>
        <div class="or-sep"><span>or join a friend</span></div>
        <form class="join-row" id="f-join">
          <input id="i-join" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Paste the invite link" aria-label="Invite link" />
          <button class="btn small" type="submit">Join</button>
        </form>
      </div></div>`);
  on('#b-back', () => { leaveRoom(); multiplayerScreen(); });
  on('#b-create', () => void openRoom(newRoomKey(), true, kind ?? 'duel'));
  $('#f-join').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = ($('#i-join') as HTMLInputElement).value.trim();
    const k = ROOM_CODE.exec(v)?.[0] ?? '';
    if (!validRoomKey(k)) { toast('That is not an invite link'); return; }
    void openRoom(k, false);
  });
}

async function openRoom(key: string, host: boolean, kind: 'duel' | 'coop' | 'wild' = 'duel') {
  leaveRoom();
  const room = new Room(key, () => ({ name: myName(), host, ver: VERSION }));
  const n = (net = {
    room, host, peer: null, L: newLobby(kind), link: null, choice: RANDOM, ended: '', since: Date.now(), verClash: '',
    timer: setInterval(() => {
      if (net !== n) return;
      if (n.host && n.peer) sendLobby(); // the host repeats the lobby state now and then (cheap, and heals anything lost)
      if (!view && ui.querySelector('.lobby')) lobbyStatus();
    }, 2500),
  });
  if (import.meta.env.DEV) (window as any).__net = n;
  room.onMessage = (from, m) => net === n && onNetMsg(from, m);
  room.onPeers = () => net === n && onPeers();
  room.onStatus = () => net === n && !view && lobbyStatus();
  try {
    await room.open();
  } catch {
    toast('This browser cannot open an online room');
    leaveRoom();
    return;
  }
  if (net === n) lobby();
}

function leaveRoom() {
  if (!net) return;
  clearInterval(net.timer);
  net.room.close();
  net = null;
}

/** Leave the room and go back to the Multiplayer menu (with a word on why, if the other side ended it). */
function exitOnline(msg?: string) {
  wildwood.coopEnd();
  leaveRoom();
  view?.destroy();
  view = null;
  renderer.showMenu();
  audio.playMenu();
  multiplayerScreen();
  if (msg) toast(msg);
}

function sendLobby() {
  if (net?.host && net.peer) net.room.send({ t: 'lobby', L: net.L }, net.peer);
}

function onPeers() {
  const n = net!;
  const peers = n.room.peerList;
  if (n.host) {
    if (n.peer && !n.room.hasPeer(n.peer)) {
      // the guest left: back to waiting for a player (a co-op fight already won is finished first)
      const name = n.L.names[1];
      if (n.L.kind === 'wild') { n.peer = null; n.wildGone = true; wildwood.coopGone(); return; }
      if (coopWonAlone()) { n.peer = null; toast(`${name || 'Your friend'} left the room`); return; }
      n.peer = null;
      n.L = { ...newLobby(n.L.kind) };
      if (view) { view.destroy(); view = null; renderer.showMenu(); audio.playMenu(); }
      lobby();
      toast(`${name || 'Your friend'} left the room`);
      return;
    }
    for (const [id, info] of peers) {
      if (id === n.peer || info.host) continue;
      if (info.ver !== VERSION) { n.verClash = info.ver; n.room.send({ t: 'version', ver: VERSION }, id); n.room.ignore(id); continue; }
      if (n.peer || n.wildGone) { n.room.send({ t: 'full' }, id); n.room.ignore(id); continue; }
      n.peer = id;
      n.verClash = '';
      n.L.names = [myName(), info.name];
      n.L.phase = 'stage';
      sendLobby();
      audio.play('gem', { volume: 0.5 });
      if (n.L.kind === 'wild') { n.wild = true; wildwood.coopStart(coopLink(n)); continue; }
      lobby();
    }
  } else {
    const hostPeer = peers.find(([, info]) => info.host);
    if (n.peer && !n.room.hasPeer(n.peer)) {
      if (n.wild) { if (!n.wildGone) { n.wildGone = true; wildwood.coopGone(); } return; }
      if (coopWonAlone()) { toast(`${n.L.names[0]} left the room`); return; }
      exitOnline('The host closed the room');
      return;
    }
    if (hostPeer && hostPeer[1].ver !== VERSION) n.verClash = hostPeer[1].ver;
    for (const [id, info] of peers) if (!info.host && id !== n.room.me) n.room.ignore(id); // a third player is not ours to talk to
  }
  awayCheck();
  if (!view && ui.querySelector('.lobby')) lobbyStatus();
}

/** The other player is gone (away or left) during the play phase. */
const peerGone = (n: NonNullable<typeof net>) => !n.peer || !n.room.hasPeer(n.peer) || !!n.room.peerList.find(([id]) => id === n.peer)?.[1].away;

/** Co-op: the other player dropped out, but the boss is already down, so the fight is won: finish it on this
 *  device instead of waiting for the rest of the celebration. True when it did. */
function coopWonAlone() {
  const n = net;
  if (!n || n.L.kind !== 'coop' || n.L.phase !== 'play' || n.alone === n.L.rid) return false;
  if (view && !view.ended && view.game.boss && view.game.boss.hp <= 0) { n.alone = n.L.rid; view.endNow(true); return true; }
  if ((!view || view.ended) && n.result?.rid === n.L.rid && n.result.r.won) { coopFinishAlone(n.result.r); return true; }
  return false;
}

/** In a game: a notice while the other player's connection is gone. */
function awayCheck() {
  const n = net;
  if (!n) return;
  const info = n.room.peerList.find(([id]) => id === n.peer)?.[1];
  if (info?.away && coopWonAlone()) return;
  if (!view || view.ended) return;
  if (info?.away) {
    view.notice(`<b>Waiting for ${esc(info.name)}…</b><small>Their connection dropped. The ${n.wild ? 'level' : 'duel'} goes on as soon as they are back.</small>`,
      [{ id: 'b-nleave', label: 'Leave Room', on: () => exitOnline() }]);
  } else view.notice(null);
}

function onNetMsg(from: string, m: NetMsg) {
  const n = net!;
  if (m.t === 'g' || m.t === 'tk') { if (from === n.peer) n.link?.receive(m); return; }
  // Wildwood co-op: its own messages (they all start with 'w') go to the Wildwood screens
  if (typeof m.t === 'string' && m.t[0] === 'w') { if (n.wild && from === n.peer && !n.wildGone) wildwood.coopMsg(m); return; }
  if (n.host) {
    if (from !== n.peer) return;
    if (m.t === 'pick') {
      if (n.L.phase !== 'heroes') return;
      n.L.picks[1] = typeof m.hero === 'string' && (m.hero === RANDOM || n.L.pool.includes(m.hero)) ? m.hero : null;
      hostMaybeStart();
      if (n.L.phase === 'heroes') { sendLobby(); refreshSlots(); }
    }
    return;
  }
  // guest
  if (m.t === 'full') { exitOnline('This room already has two players'); return; }
  if (m.t === 'version') { exitOnline(`Your friend has version ${String(m.ver)}, you have ${VERSION}. Both of you: reload the game.`); return; }
  if (m.t !== 'lobby') return;
  if (n.peer && from !== n.peer) return;
  n.peer = from; // only a host sends the lobby
  const prev = n.L;
  const L = m.L as LobbyState;
  if (n.wild) return;
  if (L.kind === 'wild') { n.L = L; n.wild = true; wildwood.coopStart(coopLink(n)); return; }
  n.L = L;
  if (L.phase === 'play') {
    if (L.rid !== prev.rid || !view) startOnlineRound();
    return;
  }
  if (L.phase === 'between' || L.phase === 'final') {
    // the results come from the host; they wait until this device has played the round to its end too
    if (!view || view.ended || n.ended === L.rid) { if (JSON.stringify(prev) !== JSON.stringify(L) || !ui.querySelector('.online-res')) onlineResults(); }
    return;
  }
  if (view) { view.destroy(); view = null; renderer.showMenu(); audio.playMenu(); }
  if (JSON.stringify({ ...prev, picks: 0 }) !== JSON.stringify({ ...L, picks: 0 }) || !ui.querySelector('.lobby')) lobby();
  else { lobbyStatus(); refreshSlots(); }
}

/** Host: both players are ready, the round begins. */
function hostMaybeStart() {
  const n = net!, L = n.L;
  if (L.phase !== 'heroes' || !L.picks[0] || !L.picks[1]) return;
  // a random pick stays secret until now: the host draws it from the pool as the duel starts
  L.heroes = [poolHero(L.picks[0], L.pool), poolHero(L.picks[1], L.pool)];
  L.round = 1;
  L.rounds = [];
  L.phase = 'play';
  L.seed = Math.floor(Math.random() * 1e9);
  L.rid = rid();
  sendLobby();
  startOnlineRound();
}

function startOnlineRound() {
  const n = net!, L = n.L, me = n.host ? 0 : 1, first = L.round === 1 ? 0 : 1;
  n.link = new OnlineDuel(n.room, me, L.rid);
  n.ended = '';
  ui.innerHTML = '';
  startLevel(L.stage, L.heroes[first], 'online', undefined, undefined, {
    heroes: L.heroes, names: [me === 0 ? 'You' : L.names[0], me === 1 ? 'You' : L.names[1]], first, round: L.round,
    online: { link: n.link, me, seed: L.seed },
    ...(L.kind === 'coop' ? { coop: { balls: coopBalls(L.stage) } } : {}),
  });
  if (L.round === 1) revealPicks(L.picks, L.heroes, [me === 0 ? 'You' : L.names[0], me === 1 ? 'You' : L.names[1]]);
  awayCheck();
}

function onlineRoundEnd(r: GameResult) {
  const n = net;
  if (!n || !r.duel) return;
  n.ended = n.L.rid;
  // the replay shows both players by name (the game itself calls this device's player "You")
  endRecording(r, n.L.names);
  if (n.host) {
    n.L.rounds[n.L.round - 1] = r.duel;
    n.L.phase = n.L.round >= 2 || n.L.kind === 'coop' ? 'final' : 'between';
    if (n.L.kind === 'coop') n.L.coop = { won: r.won, hp: r.boss?.hp ?? 0, max: r.boss?.max ?? 1, name: r.boss?.name ?? 'The boss' };
    sendLobby();
    onlineResults();
  } else if ((n.L.phase === 'between' || n.L.phase === 'final') && n.L.rounds[n.L.round - 1]) onlineResults();
  else if (n.L.kind === 'coop' && r.won && peerGone(n)) coopFinishAlone(r);
  else {
    n.result = { rid: n.L.rid, r };
    h(`<div class="screen"><div class="panel" style="max-width:380px"><h2>Round Over</h2><p class="foot">Waiting for ${esc(n.L.names[0])}…</p></div></div>`);
  }
}

/** The round's (or match's) scores, as the host recorded them. */
function onlineResults() {
  const n = net!, L = n.L, me = n.host ? 0 : 1;
  if (L.kind === 'coop') { coopResults(); return; }
  const final = L.phase === 'final';
  const total = (k: number) => L.rounds.reduce((a, rd) => a + (rd?.[k]?.score ?? 0), 0);
  const t0 = total(0), t1 = total(1);
  const winner = !final ? -1 : t0 === t1 ? 2 : t0 > t1 ? 0 : 1;
  track('duel', L.heroes[me], winner === me, L.rounds[L.round - 1]?.[me]?.stats, final, L.rid);
  const heading = !final ? `Round ${L.round} Complete` : winner === 2 ? "It's a Draw!" : winner === me ? 'You Win!' : `${L.names[winner as 0 | 1]} Wins!`;
  const rows = [0, 1].map((k) => {
    const hr = heroById(L.heroes[k]);
    const cells = [0, 1].map((ri) => `<td>${L.rounds[ri] ? L.rounds[ri][k].score.toLocaleString() : '–'}</td>`).join('');
    const st = L.rounds.filter(Boolean).map((rd) => rd[k].stats);
    const sum = (f: (s: DuelSide['stats']) => number) => st.reduce((a, x) => a + f(x), 0);
    const best = (f: (s: DuelSide['stats']) => number) => st.reduce((a, x) => Math.max(a, f(x)), 0);
    return `<tr class="${winner === k ? 'win' : ''}" style="--pc:${DUEL_COLORS[k]}">
      <th><img src="${heroImg(hr)}" alt=""/><span><b>${esc(L.names[k])}${k === me ? ' (you)' : ''}</b><small>${esc(hr.name)}</small></span></th>${cells}<td class="tot">${total(k).toLocaleString()}</td></tr>
      <tr class="sub"><td colspan="4"><b class="or">Orange ${sum((s) => s.orange ?? 0)}</b> · Pegs ${sum((s) => s.pegsHit)} · Best shot ${best((s) => s.biggestShot).toLocaleString()} · Free balls ${sum((s) => s.freeBalls)}</td></tr>`;
  }).join('');
  const happy = final && winner === me;
  const hostBtn = !final ? `<button class="btn primary" id="b-next">Round 2 · ${esc(L.names[1])} starts</button>` : '<button class="btn primary" id="b-nextlevel">Next Level</button>';
  const wait = !final ? `Waiting for ${esc(L.names[0])} to start round 2…` : `Waiting for ${esc(L.names[0])} to pick the next level…`;
  h(`<div class="screen results online-res ${happy ? 'win' : 'lose'}">
      ${happy ? '<div class="rays"></div>' : ''}
      <div class="res-card duel-card">
        <div class="medal"><img src="${heroImg(heroById(L.heroes[winner === 1 ? 1 : winner === 0 ? 0 : me]))}" alt=""/></div>
        <div class="ribbon"><span>${esc(heading)}</span></div>
        <div class="level-name">${esc(levelById(L.stage).name)} · Online Duel</div>
        <table class="duel-table">
          <thead><tr><th></th><th>Round 1</th><th>Round 2</th><th>Total</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${n.host ? '' : `<p class="foot wait-note">${wait}</p>`}
        ${replays.replayRowHTML(false)}
        <div class="row">
          ${n.host ? hostBtn : ''}
          <button class="btn secondary" id="b-leave">Leave Room</button>
        </div>
      </div></div>`);
  replays.wireReplayRow(lastReplay, () => {});
  if (happy) {
    audio.play('win', { volume: 0.4 });
    const fw = setInterval(() => {
      if (!document.querySelector('.online-res.win')) { clearInterval(fw); return; }
      renderer.firework(2 + Math.random() * 16, 7 + Math.random() * 6);
    }, 650);
  }
  on('#b-next', () => {
    if (!net?.peer) return;
    L.round = 2; L.phase = 'play'; L.seed = Math.floor(Math.random() * 1e9); L.rid = rid();
    sendLobby();
    startOnlineRound();
  });
  on('#b-nextlevel', () => {
    view?.destroy(); view = null; renderer.showMenu(); audio.playMenu();
    n.L = { ...newLobby(L.kind), names: L.names, phase: n.peer ? 'stage' : 'wait', stage: L.stage };
    n.choice = RANDOM;
    sendLobby();
    lobby();
  });
  on('#b-leave', () => exitOnline());
}

/** Co-op: the other player's connection dropped after the boss fell; this device shows the won fight on its own. */
function coopFinishAlone(r: GameResult) {
  const n = net!, L = n.L;
  if (r.duel) L.rounds[0] = r.duel;
  L.phase = 'final';
  L.coop = { won: true, hp: 0, max: r.boss?.max ?? 1, name: r.boss?.name ?? 'The boss' };
  n.ended = L.rid;
  n.alone = L.rid;
  coopResults();
}

/** Co-op: how the fight against the boss went, and who did what. */
function coopResults() {
  const n = net!, L = n.L, me = n.host ? 0 : 1, C = L.coop;
  const won = !!C?.won;
  // a won map opens the next one for both players (each in their own profile)
  const fresh = won ? unlockCoop(L.stage) : null;
  if (fresh) n.opened = { rid: L.rid, def: fresh };
  const opened = n.opened?.rid === L.rid ? n.opened.def : null;
  if (n.rec?.rid !== L.rid) n.rec = { rid: L.rid, r: recordCoop(L.stage, L.rounds[0], won, L.mastery ?? 0) };
  track('coop', L.heroes[me], won, L.rounds[0]?.[me]?.stats, true, L.rid);
  h(coopCardHTML({
    masteryTier: L.mastery, level: L.stage, names: L.names, heroes: L.heroes, sides: L.rounds[0], won, hp: C?.hp, max: C?.max, boss: C?.name, me, opened, rec: n.rec.r, replay: replays.replayRowHTML(false),
    foot: n.alone === L.rid ? `<p class="foot wait-note">${esc(L.names[1 - me])}'s connection dropped during the celebration. The win counts for both of you.</p>`
      : n.host ? '' : `<p class="foot wait-note">Waiting for ${esc(L.names[0])} to pick the next fight…</p>`,
    buttons: `${n.host ? `<button class="btn primary" id="b-nextlevel">${won && L.stage - 200 + 1 < COOP_LEVELS.length ? 'Next Boss' : 'Choose a Fight'}</button>` : ''}<button class="btn secondary" id="b-leave">Leave Room</button>`,
  }));
  coopFireworks(won);
  replays.wireReplayRow(lastReplay, () => {});
  on('#b-nextlevel', () => {
    view?.destroy(); view = null; renderer.showMenu(); audio.playMenu();
    const next = won && L.stage - 200 + 1 < COOP_LEVELS.length && coopIsOpen(L.stage - 200 + 1) ? L.stage + 1 : L.stage;
    n.L = { ...newLobby('coop'), names: L.names, phase: n.peer ? 'stage' : 'wait', stage: next };
    n.choice = RANDOM;
    sendLobby();
    lobby();
  });
  on('#b-leave', () => exitOnline());
}

function onlinePause() {
  h(`<div class="screen">
      <div class="panel" style="max-width:380px">
        <h2>Menu</h2>
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-cont">Back to the Game</button>
          <button class="btn secondary" id="b-settings">Settings</button>
          <button class="btn danger" id="b-quit">Leave Room</button>
        </div>
        <div class="foot">The game goes on while this menu is open.</div>
      </div></div>`);
  on('#b-cont', resume);
  on('#b-settings', () => settingsScreen(() => pause(true), true));
  on('#b-quit', () => exitOnline());
}

/** The room: players, invite, and whatever the current phase asks for. */
function lobby() {
  const n = net;
  if (!n) return;
  const L = n.L, me = n.host ? 0 : 1, p = profile();
  const url = inviteUrl(n.room.key);
  let body = '';
  if (n.host && !n.peer) {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    body = `<div class="invite">
        <p>Send this link to a friend. Whoever opens it joins your room.</p>
        <div class="join-row"><input id="i-url" type="text" readonly value="${esc(url)}" aria-label="Invite link" /><button class="btn small" id="b-copy">Copy</button>${typeof navigator.share === 'function' ? '<button class="btn small" id="b-share">Share…</button>' : ''}</div>
        <div class="qr" aria-label="QR code of the invite link">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
        <small>Or let them scan the code with their phone camera.</small>
      </div>`;
  } else if (!n.peer) {
    body = `<p class="lobby-wait" id="l-wait">Looking for your friend's room…</p>`;
  } else if (L.phase === 'stage') {
    if (n.host && L.kind === 'coop') {
      body = `<h3>Choose the boss</h3>
        <div class="level-grid">${coopCards(L.stage)}</div>`;
    } else if (n.host) {
      const cards = LEVELS.map((Lv, i) => {
        const locked = i > (p?.herotrail.unlocked ?? 0);
        return `<div class="level-card ${locked ? 'locked' : ''} ${i === L.stage ? 'sel' : ''}" data-i="${i}" style="--bgimg:url(${BG}${Lv.theme.bg}_thumb.webp)">
          <div class="num">${i + 1}</div><img class="hero" src="${heroImg(heroById(Lv.heroId))}" alt=""/>
          <div class="name">${Lv.name}</div><div class="sub">${Lv.subtitle}</div>${locked ? `<div class="lock">${ICONS.lock}</div>` : ''}</div>`;
      }).join('');
      body = `<h3>Choose the level</h3>
        <div class="level-grid">
          <div class="level-card random" data-i="${RANDOM_LEVEL}"><div class="rnd-face">?</div><div class="name">Random Level</div><div class="sub">Any of your unlocked levels</div></div>
          ${cards}</div>
        <div class="foot">Both rounds are played on this level, ${DUEL_BALLS} balls each plus free balls. You shoot first in round 1, ${esc(L.names[1])} in round 2.</div>`;
    } else body = `<p class="lobby-wait">${esc(L.names[0])} is choosing ${L.kind === 'coop' ? 'a boss to fight together' : 'the level'}…</p>`;
  } else if (L.phase === 'heroes') {
    const ready = !!L.picks[me];
    body = `<h3>${esc(levelById(L.stage).name)}${L.kind === 'coop' ? ` · ${L.mastery ? MASTERY_NAMES[L.mastery] : 'Co-op'}` : ''} · Choose your hero</h3>
      <p class="foot" style="margin:-6px 0 10px;text-align:center">Both of you choose from the heroes ${n.host ? 'you have' : `${esc(L.names[0])} has`} unlocked.</p>
      <div class="heroes">${randomCard(n.choice === RANDOM)}${HEROES.map((hr) => {
        const locked = !L.pool.includes(hr.id);
        return `<div class="hero-card ${hr.id === n.choice ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}">
          <img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : hr.name}</b><small>${locked ? 'Not unlocked by the host' : hr.title}</small><span class="pw">${locked ? '???' : hr.powerName}</span></div></div>`;
      }).join('')}</div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="b-ready" ${ready ? 'disabled' : ''}>${ready ? 'Ready!' : 'Ready'}</button></div>`;
  } else body = `<p class="lobby-wait">Getting ready…</p>`;

  h(`<div class="screen">
      ${backBtn()}
      <div class="panel lobby levels" style="max-width:900px">
        <h2>${L.kind === 'coop' ? 'Online Co-op' : L.kind === 'wild' ? 'Wildwood Co-op' : 'Online Duel'}</h2>
        <div class="net-status" id="l-status"></div>
        <div class="duel-slots">${lobbySlots()}</div>
        ${body}
        <div class="row" style="margin-top:14px"><button class="btn secondary small" id="b-leave">Leave Room</button></div>
      </div></div>`);
  lobbyStatus();
  on('#b-back', () => exitOnline());
  on('#b-leave', () => exitOnline());
  on('#b-copy', () => {
    const inp = $('#i-url') as HTMLInputElement;
    navigator.clipboard?.writeText(url).then(() => toast('Invite link copied'), () => { inp.select(); toast('Select the link and copy it'); });
  });
  on('#b-share', () => { navigator.share?.({ title: 'Glowpeg Grove', text: 'Join me in Glowpeg Grove!', url }).catch(() => {}); });
  ui.querySelectorAll<HTMLElement>('.lobby .level-card').forEach((el) =>
    el.addEventListener('click', () => {
      const i = Number(el.dataset.i);
      if (i < 100 && i > (p?.herotrail.unlocked ?? 0)) { toast('Unlock it on the Hero Trail first'); return; }
      if (el.dataset.locked) { toast(lockedCoopText(i)); return; }
      if (!net?.host || !net.peer) return;
      const start = (m: number) => {
        if (!net?.host || !net.peer) return;
        net.L.stage = i >= 100 ? i : resolveLevel(i);
        net.L.mastery = i >= 200 ? Math.min(m, masteryOpen(i - 200)) : 0;
        net.L.phase = 'heroes';
        net.L.picks = [null, null];
        net.choice = RANDOM;
        sendLobby();
        lobby();
      };
      if (i >= 200) pickMastery(i, start); else start(0);
    }),
  );
  ui.querySelectorAll<HTMLElement>('.lobby .hero-card').forEach((el) =>
    el.addEventListener('click', () => {
      if (el.dataset.locked === 'true') { toast(net?.host ? `${joinsText(el.dataset.id!)} of the Hero Trail.` : 'The host has not unlocked this hero yet'); return; }
      if (!net) return;
      net.choice = el.dataset.id!;
      // changing the hero after Ready takes the Ready back
      if (net.L.picks[me]) { net.L.picks[me] = null; if (!net.host) net.room.send({ t: 'pick', hero: null }); else sendLobby(); refreshSlots(); }
      ui.querySelectorAll<HTMLElement>('.lobby .hero-card').forEach((c) => c.classList.toggle('sel', c === el));
      const b = $('#b-ready') as HTMLButtonElement | null;
      if (b) { b.disabled = false; b.textContent = 'Ready'; }
    }),
  );
  on('#b-ready', () => {
    if (!net) return;
    // Random stays Random (for both players) until the duel starts
    const hero = net.choice === RANDOM ? RANDOM : poolHero(net.choice, net.L.pool);
    net.L.picks[me] = hero;
    if (net.host) { hostMaybeStart(); if (net.L.phase === 'heroes') sendLobby(); }
    else net.room.send({ t: 'pick', hero });
    if (net.L.phase === 'heroes') { refreshSlots(); const b = $('#b-ready') as HTMLButtonElement | null; if (b) { b.disabled = true; b.textContent = 'Ready!'; } }
  });
}

/** The two players at the top of the room. */
function lobbySlots() {
  const n = net!, L = n.L, me = n.host ? 0 : 1;
  const slot = (k: number) => {
    const name = L.names[k];
    const pick = L.phase === 'heroes' ? L.picks[k] : L.phase === 'play' ? L.heroes[k] : null;
    if (k !== me && !n.peer) return `<div class="duel-slot empty" style="--pc:${DUEL_COLORS[k]}"><div class="rnd-face">?</div><span><b>${n.host ? 'Waiting for a friend…' : 'Host'}</b><small>&nbsp;</small></span></div>`;
    const sub = L.phase === 'heroes' ? (pick ? `Ready · ${pick === RANDOM ? 'Random hero' : esc(heroById(pick).name)}` : 'Choosing a hero…') : k === 0 ? 'Host' : 'Guest';
    const face = pick === RANDOM ? '<div class="rnd-face">?</div>' : pick ? `<img src="${heroImg(heroById(pick))}" alt=""/>` : '<div class="rnd-face">✦</div>';
    return `<div class="duel-slot" id="l-slot${k}" style="--pc:${DUEL_COLORS[k]}">${face}<span><b>${esc(k === me ? `${myName()} (you)` : name || '…')}</b><small>${sub}</small></span></div>`;
  };
  return `${slot(0)}<span class="vs">${L.kind === 'coop' ? '&amp;' : 'VS'}</span>${slot(1)}`;
}
const refreshSlots = () => { const el = ui.querySelector('.lobby .duel-slots'); if (el && net) el.innerHTML = lobbySlots(); };

/** The connection line at the top of the room (refreshed without rebuilding the screen). */
function lobbyStatus() {
  const n = net, el = ui.querySelector<HTMLElement>('#l-status');
  if (!n || !el) return;
  const on = n.room.online;
  const peer = n.peer ? n.room.peerList.find(([id]) => id === n.peer)?.[1] : undefined;
  let txt = on ? `<i class="dot ok"></i>Connected · encrypted` : `<i class="dot"></i>Connecting…`;
  if (peer?.away) txt += ` · <b>${esc(peer.name)}'s connection dropped</b>`;
  if (n.verClash) txt += ` · <b>Your friend has version ${esc(n.verClash)} (you: ${VERSION}). Both should reload the game.</b>`;
  if (!n.host && !n.peer && Date.now() - n.since > 12000) txt += ' · <b>No one is in this room. Check the link, or ask your friend to open the room again.</b>';
  el.innerHTML = txt;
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
  const finale = !chal && r.won && i === LEVELS.length - 1;
  const hero = heroById(currentHero);
  const CONF = ['#ffd45a', '#ff7ab8', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a'];
  const confetti = happy ? Array.from({ length: 46 }, (_, k) => {
    const shape = k % 3 === 0 ? 'round' : k % 3 === 1 ? 'strip' : 'star';
    return `<i class="cf ${shape}" style="left:${(Math.random() * 100).toFixed(1)}%;background:${CONF[k % CONF.length]};animation-duration:${(3.2 + Math.random() * 2.8).toFixed(2)}s,${(0.9 + Math.random()).toFixed(2)}s;animation-delay:${(-Math.random() * 6).toFixed(2)}s,0s"></i>`;
  }).join('') : '';
  const tile = (cls: string, label: string, value: string) => `<div class="tile ${cls}"><b>${value}</b><span>${label}</span></div>`;
  const ribbon = chal ? (chalDone ? 'Challenge Complete!' : 'Challenge Failed') : r.won ? (finale ? 'Grove Saved!' : 'Level Cleared!') : 'So Close!';
  const starsRow = chal ? `<div class="chal-goal ${chalDone ? 'ok' : ''}"><b>${esc(chal.name)}</b><span>${esc(chal.desc)}</span></div>`
    : `<div class="stars-row">${[0, 1, 2].map((k) => `<div class="star-slot"><i class="star ${k < starCount ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${(L.stars[k] / 1000).toLocaleString()}K</small></div>`).join('')}</div>`;
  const achHtml = fresh.length ? `<div class="ach-new"><div class="ach-new-title">Achievement${fresh.length > 1 ? 's' : ''} unlocked!</div>${fresh.map((a, k) => achBadge(a, true, undefined, k)).join('')}</div>` : '';
  h(`<div class="screen results ${happy ? 'win' : 'lose'}">
      ${happy ? `<div class="rays"></div><div class="confetti">${confetti}</div>` : ''}
      <div class="res-card">
        <div class="medal"><img src="${heroImg(hero)}" alt=""/></div>
        <div class="ribbon"><span>${ribbon}</span></div>
        <div class="level-name">${esc(L.name)}</div>
        ${starsRow}
        <div class="score-label">Score</div>
        <div class="big-score" id="r-score">0</div>
        ${newBest ? '<div class="newbest">New Best!</div>' : newStars ? '<div class="newbest">New Stars!</div>' : ''}
        ${r.stats.perfect ? '<div class="result-line">✦ Aced · +50,000 ✦</div>' : ''}
        ${r.stats.sharpshooter ? `<div class="result-line">✦ ${r.stats.shots === 1 ? 'One-Ball Wonder' : `Sharpshooter · ${r.stats.shots} balls`} · +${r.stats.sharpshooter.toLocaleString()} ✦</div>` : ''}
        <div class="tiles">
          ${tile('t-orange', 'Pegs hit', String(r.stats.pegsHit))}
          ${tile('t-gold', 'Biggest shot', r.stats.biggestShot.toLocaleString())}
          ${tile('t-blue', 'Best combo', String(r.stats.maxCombo))}
          ${tile('t-green', 'Free balls', String(r.stats.freeBalls))}
          ${tile('t-violet', 'Trick shots', String(r.stats.longShots + r.stats.bankShots + (r.stats.rushes ?? 0) + (r.stats.whirls ?? 0)))}
          ${r.stats.ballBonus ? tile('t-teal', 'Ball bonus', r.stats.ballBonus.toLocaleString()) : tile('t-teal', 'Powers used', String(r.stats.powers))}
        </div>
        ${achHtml}
        ${nextHero && mode === 'herotrail' ? `<div class="unlock"><img src="${heroImg(nextHero)}" alt=""/><span>New hero unlocked: <b>${esc(nextHero.name)}</b>!</span></div>` : ''}
        ${finale ? `<p class="finale">You've conquered all ${LEVELS.length} levels. Try for higher scores in Quick Play!</p>` : ''}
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
    if (k < 1) requestAnimationFrame(tick); else el.classList.add('done');
  };
  setTimeout(tick, 350);
  // keep fireworks going behind a win
  if (happy) {
    const fw = setInterval(() => {
      if (!document.querySelector('.results.win')) { clearInterval(fw); return; }
      renderer.firework(2 + Math.random() * 16, 7 + Math.random() * 6);
    }, 650);
  }
  const backToResults = () => { view?.destroy(); view = null; renderer.showMenu(); audio.playMenu(); if (chal) challengesScreen(); else levelSelect(mode === 'quick' ? 'quick' : 'herotrail'); };
  const resMode = mode;
  replays.wireReplayRow(replayId, () => { mode = resMode; backToResults(); });
  // the fever ode belongs to the level just played: leaving the results returns to the menu music
  on('#b-next', () => { view?.destroy(); view = null; audio.playMenu(); mode === 'herotrail' ? levelIntro(i + 1, LEVELS[i + 1].heroId) : heroPick(i + 1); });
  on('#b-retry', () => startLevel(i, currentHero, mode, undefined, chal ?? undefined));
  on('#b-menu', () => {
    view?.destroy(); view = null; renderer.showMenu(); audio.playMenu();
    if (chal) challengesScreen(); else levelSelect(mode === 'quick' ? 'quick' : 'herotrail');
  });
}

/** Round medallion badge for an achievement (locked ones are greyed, counters show progress). */
function achBadge(a: Achievement, got: boolean, prog?: [number, number], k = 0) {
  const pr = !got && prog ? `<div class="ach-prog"><i style="width:${(prog[0] / prog[1]) * 100}%"></i><span>${prog[0].toLocaleString()} / ${prog[1].toLocaleString()}</span></div>` : '';
  return `<div class="ach ${got ? 'got' : ''}" style="--k:${k}" title="${esc(a.desc)}"><div class="ach-medal ${a.level === undefined ? 'grove' : `lv${a.level}`}"><i>${got ? '✦' : '?'}</i></div><div class="ach-txt"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span>${pr}</div></div>`;
}

function achievementsScreen() {
  const p = profile()!;
  const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
  const sec = (title: string, list: Achievement[]) => `<h3 class="ach-sec">${title} <small>${list.filter((a) => p.achievements[a.id]).length} / ${list.length}</small></h3>
    <div class="ach-grid">${list.map((a) => achBadge(a, !!p.achievements[a.id], a.progress?.(p))).join('')}</div>`;
  const grove = ACHIEVEMENTS.filter((a) => a.level === undefined);
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel wide">
        <h2>Achievements</h2>
        <p class="foot" style="margin:-6px 0 10px">${got} of ${ACHIEVEMENTS.length} unlocked · ★ ${totalStars(p)} / ${LEVELS.length * 3} stars</p>
        <div class="ach-scroll">
          ${sec('The Grove', grove)}
          ${LEVELS.map((L, i) => sec(`Level ${i + 1} · ${esc(L.name)}`, ACHIEVEMENTS.filter((a) => a.level === i))).join('')}
        </div>
      </div></div>`);
  on('#b-back', title);
}

/** A challenge opens once the Hero Trail has unlocked both its level and its hero (index of the level needed). */
const challengeLevel = (c: Challenge) => Math.max(c.level, heroLevel(c.hero));

function challengesScreen() {
  const p = profile()!;
  mode = 'challenge';
  const done = CHALLENGES.filter((c) => p.challenges[c.id]).length;
  const cards = CHALLENGES.map((c) => {
    const L = LEVELS[c.level], hr = heroById(c.hero);
    const ok = !!p.challenges[c.id];
    const need = challengeLevel(c);
    const locked = need > p.herotrail.unlocked;
    const heroKnown = heroUnlocked(p, c.hero);
    return `<div class="chal-card ${ok ? 'ok' : ''} ${locked ? 'locked' : ''}" data-id="${c.id}" style="--bgimg:url(${BG}${L.theme.bg}_thumb.webp)">
      <img class="hero" src="${heroImg(hr)}" alt=""/>
      <div class="chal-txt"><b>${esc(c.name)}</b><span>${esc(c.desc)}</span><small>${locked
        ? `Unlocks with level ${need + 1} of the Hero Trail`
        : `${esc(L.name)} · ${heroKnown ? esc(hr.name) : '???'}${c.balls ? ` · ${c.balls} balls` : ''}`}</small></div>
      <div class="chal-state">${locked ? '<i class="lock"></i>' : ok ? '✓' : '▶'}</div>
    </div>`;
  }).join('');
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel wide">
        <h2>Challenges</h2>
        <p class="foot" style="margin:-6px 0 10px">${done} of ${CHALLENGES.length} completed · Pull off special shots, combos and catches. The run ends as soon as the goal is met. New challenges open as you progress on the Hero Trail.</p>
        <div class="chal-list">${cards}</div>
      </div></div>`);
  on('#b-back', modesScreen);
  ui.querySelectorAll<HTMLElement>('.chal-card').forEach((el) => el.addEventListener('click', () => {
    const c = challengeById(el.dataset.id!)!;
    if (challengeLevel(c) > p.herotrail.unlocked) { toast(`Reach level ${challengeLevel(c) + 1} on the Hero Trail first!`); return; }
    startLevel(c.level, c.hero, 'challenge', undefined, c);
  }));
}

function profilesScreen(first: boolean) {
  const restorable = findRestorable(slots);
  const rows = Array.from({ length: SLOT_COUNT }, (_, i) => {
    const s = slots[i], unread = unreadSlot(i);
    if (!s && unread === 'newer') return `<div class="slot"><div class="info"><b>Slot ${i + 1}: saved by a newer version</b>
      <small>This copy of the game is out of date. Reload to play this profile; it stays as it is.</small></div>
      <button class="btn small" data-reload>Reload</button></div>`;
    if (!s && unread) return `<div class="slot"><div class="info"><b>Slot ${i + 1}: this save cannot be read</b>
      <small>It is kept as it is. Try Restore below, or delete it to free the slot.</small></div>
      <button class="btn small danger" data-del="${i}">Delete</button></div>`;
    if (!s) return `<div class="slot"><div class="info"><b>Empty slot ${i + 1}</b><small>Start a fresh game</small></div>
      <button class="btn small" data-new="${i}">New Game</button></div>`;
    const cleared = Object.keys(s.herotrail.cleared).length;
    return `<div class="slot ${i === active ? 'active' : ''}">
      <div class="info"><b>${esc(s.name)}</b><small>${cleared}/${LEVELS.length} levels · ${bestScores(s).reduce((t, [, v]) => t + v, 0).toLocaleString()} pts${s.herotrail.inProgress ? ' · saved mid-level' : ''}</small>
      <small>Last played ${new Date(s.updated).toLocaleString()}</small></div>
      <button class="btn small" data-load="${i}">${i === active ? 'Active' : 'Load'}</button>
      <button class="btn small secondary" data-exp="${i}">Export</button>
      <button class="btn small danger" data-del="${i}">Delete</button></div>`;
  }).join('');
  h(`<div class="screen">
      ${first ? '' : backBtn()}
      <div class="panel" style="max-width:640px">
        <h2>${first ? 'Create Your Profile' : 'Save / Load'}</h2>
        <div class="slots">${rows}</div>
        <div class="row" style="margin-top:14px"><button class="btn small secondary" id="b-import">Import save file…</button>
          ${restorable.length ? `<button class="btn small secondary" id="b-restore">Restore (${restorable.length})…</button>` : ''}</div>
      </div></div>`);
  on('#b-back', title);
  ui.querySelectorAll<HTMLElement>('[data-new]').forEach((b) => b.addEventListener('click', () => newProfile(Number(b.dataset.new))));
  ui.querySelectorAll<HTMLElement>('[data-load]').forEach((b) => b.addEventListener('click', () => { active = Number(b.dataset.load); persist(); toast(`Loaded ${slots[active]!.name}`); title(); }));
  ui.querySelectorAll<HTMLElement>('[data-exp]').forEach((b) => b.addEventListener('click', () => exportSlot(slots[Number(b.dataset.exp)]!)));
  ui.querySelectorAll<HTMLElement>('[data-del]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.del);
    if (!confirm(`Delete profile "${slots[i]?.name ?? `in slot ${i + 1}`}"? This cannot be undone.`)) return;
    slots[i] = null;
    releaseSlot(i);
    if (active === i) active = slots.findIndex((s) => !!s);
    persist();
    profilesScreen(!profile());
  }));
  on('#b-import', async () => {
    const s = await importSlotFile();
    if (!s) { toast('That file is not a valid save.'); return; }
    if (!placeSlot(s)) return;
    toast(`Imported ${s.name}`);
    profilesScreen(false);
  });
  on('#b-restore', () => restoreScreen(restorable, first));
  on('[data-reload]', () => location.reload());
}

/** Put a save into the first free slot (or, if the player agrees, over the last one) and make it the active profile. */
function placeSlot(s: SaveSlot) {
  let i = slots.findIndex((x, k) => !x && !unreadSlot(k));
  if (i < 0) { if (!confirm(`All slots are full. Overwrite slot ${SLOT_COUNT}?`)) return false; i = SLOT_COUNT - 1; }
  releaseSlot(i);
  slots[i] = s;
  active = i;
  persist();
  return true;
}

/** Saves still found on this device for profiles that were lost (backups, older versions' keys, replays). */
function restoreScreen(list: Restorable[], first: boolean) {
  const rows = list.map((r, k) => {
    const s = r.slot, cleared = Object.values(s.herotrail.cleared).filter(Boolean).length;
    return `<div class="slot"><div class="info"><b>${esc(s.name)}</b>
      <small>${cleared}/${LEVELS.length} levels · ${totalScore(s).toLocaleString()} pts · last played ${s.updated ? new Date(s.updated).toLocaleString() : 'unknown'}</small>
      <small>${esc(r.from)}${r.partial ? ' · only best scores, stars and levels cleared' : ''}</small></div>
      <button class="btn small" data-restore="${k}">Restore</button></div>`;
  }).join('');
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel" style="max-width:640px">
        <h2>Restore</h2>
        <p>Saves still found on this device. Restoring puts a copy into a free slot; nothing else changes.</p>
        <div class="slots">${rows}</div>
      </div></div>`);
  on('#b-back', () => profilesScreen(first && !profile()));
  ui.querySelectorAll<HTMLElement>('[data-restore]').forEach((b) => b.addEventListener('click', () => {
    const r = list[Number(b.dataset.restore)];
    if (!placeSlot(JSON.parse(JSON.stringify(r.slot)) as SaveSlot)) return;
    toast(`Restored ${r.slot.name}`);
    profilesScreen(false);
  }));
}

function newProfile(i: number) {
  h(`<div class="screen"><div class="panel" style="max-width:420px">
      <h2>New Profile</h2>
      <p>What shall the grove call you?</p>
      <input type="text" id="name" maxlength="18" placeholder="Your name" value="Player ${i + 1}"/>
      <div class="row" style="margin-top:14px">
        <button class="btn secondary" id="b-cancel">Cancel</button>
        <button class="btn primary" id="b-ok">Create</button>
      </div></div></div>`);
  const input = $<HTMLInputElement>('#name');
  input.focus();
  input.select();
  const ok = () => {
    const name = input.value.trim() || `Player ${i + 1}`;
    releaseSlot(i);
    slots[i] = newSlot(name);
    active = i;
    persist();
    title();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
  on('#b-ok', ok);
  on('#b-cancel', () => profilesScreen(!profile()));
}

function settingsScreen(back: () => void, _inGame = false) {
  const s = settings;
  const tog = (id: keyof Settings, label: string) => `<label for="s-${id}">${label}</label><input type="checkbox" class="toggle" id="s-${id}" ${s[id] ? 'checked' : ''}/>`;
  h(`<div class="screen">
      <div class="panel" style="max-width:520px">
        <h2>Settings</h2>
        <div class="settings">
          <label for="s-music">Music volume</label><input type="range" id="s-music" min="0" max="1" step="0.05" value="${s.musicVolume}"/>
          <label for="s-sfx">Sound effects</label><input type="range" id="s-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}"/>
          <label for="s-quality">Graphics quality</label>
          <select id="s-quality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
          ${tog('antialias', 'Anti-aliasing (smooth edges)')}
          ${tog('bloom', 'Bloom glow')}
          ${tog('screenShake', 'Screen shake')}
          ${tog('slowMo', 'Final-peg slow motion')}
          ${tog('aimGuide', 'Aiming guide')}
          ${tog('colorblind', 'Colour-blind peg marks')}
          <label for="s-fpsLimit">Frame rate limit</label>
          <select id="s-fpsLimit"><option value="30">30 FPS (saves battery)</option><option value="60">60 FPS</option><option value="120">120 FPS</option></select>
          ${tog('showFps', 'Show frame rate (FPS)')}
          <label>Fullscreen</label><button class="btn small secondary" id="s-fs">Toggle</button>
        </div>
        <div class="row" style="margin-top:18px"><button class="btn primary" id="b-done">Done</button></div>
      </div></div>`);
  $<HTMLSelectElement>('#s-quality').value = s.quality;
  $<HTMLSelectElement>('#s-fpsLimit').value = String(s.fpsLimit);
  const apply = () => {
    settings = {
      musicVolume: Number($<HTMLInputElement>('#s-music').value),
      musicLast: Number($<HTMLInputElement>('#s-music').value) || settings.musicLast,
      sfxVolume: Number($<HTMLInputElement>('#s-sfx').value),
      quality: $<HTMLSelectElement>('#s-quality').value as Settings['quality'],
      bloom: $<HTMLInputElement>('#s-bloom').checked,
      antialias: $<HTMLInputElement>('#s-antialias').checked,
      screenShake: $<HTMLInputElement>('#s-screenShake').checked,
      slowMo: $<HTMLInputElement>('#s-slowMo').checked,
      aimGuide: $<HTMLInputElement>('#s-aimGuide').checked,
      colorblind: $<HTMLInputElement>('#s-colorblind').checked,
      showFps: $<HTMLInputElement>('#s-showFps').checked,
      fpsLimit: Number($<HTMLSelectElement>('#s-fpsLimit').value) as Settings['fpsLimit'],
    };
    fpsMeter.hidden = !settings.showFps;
    saveSettings(settings);
    audio.setVolumes(settings.musicVolume, settings.sfxVolume);
    renderer.applySettings(settings);
    view?.applySettings(settings);
    view?.layoutHud();
  };
  ui.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', apply));
  $('#s-sfx').addEventListener('change', () => audio.play('note05', { volume: 0.8 }));
  on('#s-fs', () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen not available'));
  });
  on('#b-done', back);
}

/** The best scores the playable modes keep in the save, read afresh each time: Hero Trail and Quick Play (per level),
 *  Wildwood (best run), duels and co-op (per level or map). */
function bestScores(p: SaveSlot): [string, number][] {
  const sum = (o: Record<string | number, number> | undefined) => Object.values(o ?? {}).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  const w = loadWild(p), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return [['Hero Trail', sum(p.herotrail.best)], ['Quick Play', sum(p.quick?.best)],
    ['Wildwood Runs', num(w.bestScore)],
    ['Duels', sum(p.duel?.best)], ['Co-op', sum(p.coop?.best)]];
}

function statsScreen() {
  const p = profile();
  // achievements the profile already qualifies for are counted before showing them
  if (p && syncAchievements(p).length) persist();
  const t = p?.stats;
  const n = (v: number | undefined) => (v ?? 0).toLocaleString();
  const row = (label: string, value: string) => `<div class="st-row"><span>${label}</span><b>${value}</b></div>`;
  const group = (name: string, rows: string) => `<section class="st-group"><h3>${name}</h3>${rows}</section>`;
  const fav = t ? Object.entries(t.heroRuns).sort((a, b) => b[1] - a[1])[0] : undefined;
  const cleared = p ? Object.values(p.herotrail.cleared).filter(Boolean).length : 0;
  // games of the modes left out (Endless, the Daily Challenge) are taken off the totals, as far as they were counted per mode
  const gone = (['endless', 'daily'] as const).map((k) => t?.modes[k] ?? { played: 0, won: 0 });
  const played = Math.max(0, (t?.runs ?? 0) - gone.reduce((a, m) => a + m.played, 0)), wonN = Math.max(0, (t?.wins ?? 0) - gone.reduce((a, m) => a + m.won, 0));
  const winRate = played ? `${Math.round((wonN / played) * 100)}%` : '–';
  const body = !p || !t ? '<p class="foot">Create a profile to keep statistics.</p>' : `<div class="stats-grid">
      ${group('Best scores', bestScores(p).map(([k, v]) => row(k, n(v))).join('') + row('<b>Total score</b>', n(bestScores(p).reduce((a, [, v]) => a + v, 0))))}
      ${group('Hero Trail', row('Stars', `${totalStars(p)} / ${LEVELS.length * 3}`) + row('Levels cleared', `${cleared} / ${LEVELS.length}`)
        + row('Aced', `${Object.keys(p.herotrail.aced).length} levels`) + row('Achievements', `${ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length} / ${ACHIEVEMENTS.length}`) + row('Challenges', `${CHALLENGES.filter((c) => p.challenges[c.id]).length} / ${CHALLENGES.length}`))}
      ${group('Play', row('Games played', n(played)) + row('Games won', n(wonN)) + row('Win rate', winRate) + row('Balls shot', n(t.shots))
        + row('Pegs hit', n(t.pegs)) + row('Biggest shot', n(t.bestShot)) + row('Best combo', n(t.bestCombo)))}
      ${group('Tricks', row('Long shots', n(t.longShots)) + row('Bank shots', n(t.bankShots)) + row('Orange rushes', n(t.rushes)) + row('Whirlwinds', n(t.whirls)) + row('Bucket catches', n(t.bucket)) + row('Free balls', n(t.freeBalls))
        + row('Lucky coins won', n(t.coinWins)) + row('Purple pegs', n(t.purple)) + row('Powers used', n(t.powers)) + row('Shields shattered', n(t.shields))
        + row('Aced', `${n(Math.round(t.perfect / ACED_BONUS))} games`) + row('100K bowl levels', n(t.jackpotStages.length)))}
      ${group('Games per mode', MODE_NAMES.filter(([k]) => k !== 'daily' && k !== 'endless').map(([k, name]) => { const m = t.modes[k]; return row(name, `${n(m?.played)} played · ${n(m?.won)} won`); }).join(''))}
      ${group('Co-op', row('Maps won', `${coopWonSet().size} / ${COOP_LEVELS.length}`) + row('Stars', `${Object.values(p.coop.stars).reduce((a, b) => a + b, 0)} / ${COOP_LEVELS.length * 3}`)
        + row('Mastery with 3 stars', `${Object.values(p.coop.mastery).reduce((a, b) => a + b, 0)} / ${COOP_LEVELS.length * MASTERY_MAX}`)
        + row('Best team score', n(Math.max(0, ...Object.values(p.coop.best)))))}
      ${(() => { const w = loadWild(p); return group('Wildwood', row('Runs', n(w.runs)) + row('Runs won', n(w.wins))
        + row('Best progress', `${w.wins > 0 ? PROGRESS_STEPS : Math.max(0, Math.min(PROGRESS_STEPS - 1, w.bestProgress - 1))} / ${PROGRESS_STEPS}`) + row('Seeds of Light', n(w.seeds))); })()}
      ${group('Heroes', row('Favourite hero', fav ? `${esc(heroById(fav[0]).name)} (${fav[1]})` : '–') + row('Heroes with a win', `${t.heroWins.length} / ${HEROES.length}`))}
    </div>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel stats-panel">
        <h2>Statistics</h2>
        ${p ? `<p class="foot" style="margin:-8px 0 14px">${esc(p.name)}</p>` : ''}
        ${body}
      </div></div>`);
  on('#b-back', title);
}

function heroesScreen() {
  const p = profile();
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Heroes of the Grove</h2>
        <div class="heroes">${HEROES.map((hr) => {
          const locked = !heroUnlocked(p, hr.id);
          return `<div class="hero-card ${locked ? 'locked' : ''}"><img src="${heroImg(hr)}" alt=""/>
            <div><b>${locked ? '???' : hr.name}</b><small>${locked ? joinsText(hr.id) : hr.title}</small>
            <span class="pw">${locked ? '???' : hr.powerName}</span><small>${locked ? '???' : hr.description}</small></div></div>`;
        }).join('')}</div>
      </div></div>`);
  on('#b-back', title);
}

function howTo() {
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel howto">
        <h2>How to Play</h2>
        <ul>
          <li><b>Aim</b> with the mouse or by dragging, <b>shoot</b> with a click or FIRE (keys: ←/→, Space).</li>
          <li>Hit every <b>orange peg</b> to clear the level. The <b>bucket</b> catches you a free ball.</li>
          <li>The last orange peg starts <b>Extreme Fever</b>: land in a bowl for bonus points.</li>
        </ul>
        <ul class="howto-pegs">
          <li><img src="${PEG_ART.orange}" alt=""/><span><b>Orange</b>: hit them all to win.</span></li>
          <li><img src="${PEG_ART.blue}" alt=""/><span><b>Blue</b>: points.</span></li>
          <li><img src="${PEG_ART.purple}" alt=""/><span><b>Purple</b>: big bonus, moves every turn.</span></li>
          <li><img src="${PEG_ART.green}" alt=""/><span><b>Green</b>: your hero's power.</span></li>
        </ul>
      </div></div>`);
  on('#b-back', title);
}

function credits() {
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Credits</h2>
        <div class="credits">
          <p><b>Glowpeg Grove</b> is an original game. Levels, gameplay and shaders were made for this project.</p>
          <div class="homage">
            <p>Inspired by <b>Peggle</b> by <b>PopCap Games</b>.</p>
            <p class="fine">Glowpeg Grove is a fan project and is not affiliated with or endorsed by PopCap Games or Electronic Arts. Peggle is a trademark of its owner.</p>
          </div>
          <h3>2D art (CraftPix.net free assets)</h3>
          <ul>
            <li>Backgrounds: Free Cartoon Forest 2D Backgrounds, Free Fairy-Tale 2D Backgrounds</li>
            <li>Interface: Free Jungle Cartoon GUI, Buttons PNG</li>
            <li>Pegs: Crystals PNG, Buttons PNG (recoloured)</li>
            <li>Heroes: Free Wizard Sprite, Free 2D Fairy Sprite Sheets, Free Elf Character Sprites, Free 2D Elf Sprite Sheets, 2D Trolls Free Sprite</li>
          </ul>
          <p style="font-size:14px;color:var(--muted)">From craftpix.net, used under the CraftPix free licence.</p>
          <h3>Music</h3>
          <ul>
            <li>"Divertimento K131", "Monkeys Spinning Monkeys", "Dance of the Sugar Plum Fairy", "Glitter Blast", "March of the Spoons", "Teddy Bear Waltz", "Frost Waltz (Alternate)", "Fairytale Waltz", "Hall of the Mountain King", "Merry Go", "Carefree", "Fluffing a Duck", "Sneaky Snitch", "Scheming Weasel (faster version)", "Galway" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 License</li>
            <li>Extreme Fever: Beethoven, Symphony No. 9 (“Freude, schöner Götterfunken”), Pro Musica Orchester &amp; Chor Wien, J. Horenstein, 1956 – Public Domain (archive.org)</li>
          </ul>
          <h3>Sound effects (CC0)</h3>
          <ul>
            <li>Built from instrument samples of VS Chamber Orchestra: Community Edition (Versilian Studios, CC0)</li>
          </ul>
          <h3>Libraries</h3>
          <ul><li>three.js (MIT)</li><li>planck.js, a Box2D port (MIT)</li><li>Vite (MIT)</li><li>Fonts: Lilita One and Nunito (SIL Open Font License)</li></ul>
        </div>
      </div></div>`);
  on('#b-back', title);
}

/** Step-by-step install help for browsers without an install dialog. */
function installHelp(back: () => void) {
  const mode = installMode();
  const steps = mode === 'inapp'
    ? `<p>This page is open inside another app (for example WhatsApp), which cannot install games.</p>
       <ol>
         <li>Tap the menu (<b>⋮</b> or <b>…</b>) at the top or bottom of the screen.</li>
         <li>Choose <b>Open in browser</b> (or <b>Open in Chrome</b> / <b>Open in Safari</b>).</li>
         <li>In the browser, install it from the bar or menu it offers, or use <b>Get the app</b> on the start screen.</li>
       </ol>`
    : mode === 'ios'
      ? `<ol>
           <li>Open this page in <b>Safari</b>.</li>
           <li>Tap the <b>Share</b> button (the square with the arrow).</li>
           <li>Choose <b>Add to Home Screen</b>, then tap <b>Add</b>.</li>
         </ol>`
      : `<ol>
           <li>Open the browser menu (<b>⋮</b> top right in Chrome, <b>≡</b> in Samsung Internet or Firefox).</li>
           <li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li>
           <li>Confirm with <b>Install</b> / <b>Add</b>.</li>
         </ol>`;
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel" style="max-width:460px">
        <h2>Install App</h2>
        <div class="howto">
          <p>Play Glowpeg Grove like an app: full screen, from your home screen, even offline.</p>
          ${steps}
        </div>
      </div></div>`);
  on('#b-back', back);
}

// ---------------- Replays, Daily Challenge, Wildwood Run (their screens live in files of their own) ----------------
const screenCtx: Ctx = {
  ui, h, on, toast, esc, backBtn, profile, renderer, startExtraLevel, leaveLevel,
  modes: () => modesScreen(), home: () => title(),
  heroUnlocked: (id) => heroUnlocked(profile(), id),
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

let last = performance.now();
function frame(now: number) {
  // frame rate limit: skip display refreshes until the next frame is due (a little slack keeps
  // a 60 FPS limit on a 120 Hz screen at every second refresh instead of drifting)
  const minMs = 1000 / settings.fpsLimit;
  if (now - last < minMs - 2) { requestAnimationFrame(frame); return; }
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
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('resize', () => { if (!view) renderer.resize(); });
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
  // (an online duel goes on without this device: no pause menu to dismiss when coming back)
  if (document.hidden && view && !view.paused && mode !== 'online') pause();
});

// an update never reloads the page in the middle of a level or while in an online room
initPWA(() => !view && !net);
onInstallChange(() => {
  // the browser may announce its own install bar a moment after the start screen appears (then ours goes)
  const slot = ui.querySelector<HTMLElement>('#install-slot');
  if (slot) { slot.innerHTML = installHintWanted() ? installHintHTML() : ''; wireInstallHint(); }
});

if (import.meta.env.DEV) { (window as any).__start = startLevel; (window as any).__audio = audio; (window as any).__results = results; }
splash();
