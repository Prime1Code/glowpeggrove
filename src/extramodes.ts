// The screens of the extra modes: replays, the daily challenge and the Wildwood Run.
// main.ts hands in its helpers (Ctx); these screens start levels through it.

import type { Renderer } from './render/Renderer';
import type { DuelSetup, GameResult, LevelExtras } from './GameView';
import type { OnlineDuel } from './net/online';
import type { NetMsg } from './net/room';
import type { Mods } from './game/mods';
import type { LevelDef } from './levels';
import type { SaveSlot } from './storage';
import type { Challenge } from './progress';
import { challengeById } from './progress';
import { coopLevel, levelById } from './bosses';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import { modDiff, mods } from './game/mods';
import { BUILD } from './version';
import {
  ReplayRecorder, ReplayPlayer, keepReplay, saveReplay, deleteReplay, getReplay, listReplays, unpackReplay, importReplay, replayLink,
  dailyBestReplay, isTwoPlayer, type Replay, type ReplayHeader, type ReplayMode, type ReplaySide, type ReplayStart, type StoredReplay,
} from './replay';
import { dailyFor, dailyRecord, dailyStreak, recordDaily, dayLabel, todayUTC } from './daily';
import {
  loadWild, saveWild, newRun, runMods, levelTarget, relicChoices, LEGEND_CHANCE, SHRINE_LEGEND_CHANCE, randomCurse, relicPrice, supplyPrice, seedsFor, hasSkill, canBuySkill, skillNow, litOnTheWay, skillOpen, skillById,
  relicById, relicRun, activeRelics, gainRelic, runFx, bookFx, fxName, levelPicks, noteFound, foundRelics, RELICS, type Relic, curseById, NODE_INFO, SKILLS, BRANCHES, MASTERY_TIERS, PROGRESS_STEPS, BALLS_PRICE, CLEANSE_PRICE, SEED_PRICE, runHas, shrineRestBalls, choiceCount, masteryOpen,
  coopRunOf, runSeed, type WildBook, type MapNode, type LevelRecord, type RunState,
} from './wildwood';
import { WildMap, drawTree, TREE, SEASONS, seasonOf, NODE_ART, PEG_ART, type TreeState } from './wildview';

export type LevelMode = 'daily' | 'wild' | 'replay';
/** Wildwood co-op: the room with the friend, as main.ts hands it over. */
export interface CoopLink {
  host: boolean;
  /** the friend's name */
  partner: string;
  send(m: NetMsg): void;
  /** the game link of a level played together */
  duel(rid: string): OnlineDuel;
  /** the friend's connection is gone for now */
  away(): boolean;
  /** leave the room (back to the Multiplayer menu) */
  leave(msg?: string): void;
  /** the room is still the one this link was made for */
  live(): boolean;
}
export interface Ctx {
  ui: HTMLElement;
  h(html: string): void;
  on(sel: string, fn: () => void): void;
  toast(msg: string): void;
  esc(s: string): string;
  backBtn(): string;
  profile(): SaveSlot | null;
  renderer: Renderer;
  /** play a level; `end` gets its result, `exit`/`restart` serve the pause menu and the replay bar */
  startExtraLevel(L: LevelDef, hero: string, mode: LevelMode, extra: LevelExtras, end: (r: GameResult) => void, opts?: { exit?: () => void; restart?: () => void; challenge?: Challenge; duel?: DuelSetup }): void;
  /** leave the level view for the menus */
  leaveLevel(): void;
  modes(): void;
  /** the main menu */
  home(): void;
  heroUnlocked(id: string): boolean;
  /** count a finished Daily or Wildwood level in the statistics */
  record(mode: 'daily' | 'wild', hero: string, r: GameResult): void;
  bg: string;
}

// Wildwood co-op: what the two devices tell each other
/** waiting at a stop to play it together: `inv` names the invitation (a friend who declined it answers with that
 *  name), `help`: this player is already through the step and only lends the friend a hand */
interface CoopReady { f: number; i: number; hero: string; balls: number; mods: Partial<Mods>; target: number; inv?: string; help?: boolean }
interface CoopGo { rid: string; f: number; i: number; heroes: [string, string]; balls: [number, number]; mods: [Partial<Mods>, Partial<Mods>]; field: Partial<Mods>; target: number }
interface CoopPartner { f: number; i: number; ok: boolean[]; done: number; st: string; hero?: string; balls: number; ready: CoopReady | null; ch: { f: number; choices: string[] } | null; dec: string | null; out: boolean }
interface CoopState {
  link: CoopLink;
  /** the run's id (null until the host has said which run is played) */
  id: string | null;
  /** the friend's hello: their saved co-op run's id and their highest open mastery tier */
  hi: { has: string | null; mo: number } | null;
  /** host: the run message sent (sent again when the friend says hello again) */
  wrun: NetMsg | null;
  /** the run is being decided on (a screen for it is up) */
  setup: boolean;
  /** the friend's last state */
  p: CoopPartner | null;
  /** where this player is: hi, setup, map, choose, wait, play, joint, shop, reward, over */
  st: string;
  ready: CoopReady | null;
  /** a new run being set up: its seed and mastery tier */
  nr: { seed: number; mastery: number } | null;
  joint: CoopGo | null;
  gone: boolean;
  timer: ReturnType<typeof setInterval>;
  /** the screen to update when the friend's state changes */
  onP: (() => void) | null;
  /** the run has ended here: its last state keeps going to the friend */
  final: { f: number; i: number; ok: boolean[]; out?: boolean } | null;
  /** the friend's invitations this player declined (the last one goes to the friend) */
  dec: string[];
}

const fmt = (n: number) => Math.round(n).toLocaleString();
const CONF = ['#ffd45a', '#ff7ab8', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a'];
const confetti = () => Array.from({ length: 40 }, (_, k) => `<i class="cf ${['round', 'strip', 'star'][k % 3]}" style="left:${(Math.random() * 100).toFixed(1)}%;background:${CONF[k % CONF.length]};animation-duration:${(3.2 + Math.random() * 2.8).toFixed(2)}s,${(0.9 + Math.random()).toFixed(2)}s;animation-delay:${(-Math.random() * 6).toFixed(2)}s,0s"></i>`).join('');

export function createExtraModes(c: Ctx) {
  const { h, on, toast, esc } = c;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => c.ui.querySelector(sel) as T;
  /** the active profile (the menus are only reached with one) */
  const me = () => c.profile()!;
  const myName = () => me().name;

  // ======================= replays =======================
  /** A recorder for a level about to start (its seed is set: a replay starts from the same one). */
  function recorder(mode: ReplayMode, L: LevelDef, extra: LevelExtras, title: string, more: Partial<ReplayStart> = {}) {
    return new ReplayRecorder({
      mode, stage: L.id, mods: modDiff(mods(extra.mods ?? {})),
      ...(extra.balls !== undefined ? { balls: extra.balls } : {}), ...(extra.score !== undefined ? { score: extra.score } : {}),
      ...(extra.carry ? { carry: true } : {}), title, ...more,
    });
  }
  /** Finish a recording and keep it among the recent replays. `names`: the players as the game showed them
   *  (a solo level: this profile's player). */
  function finishRecording(rec: ReplayRecorder | null | undefined, r: GameResult, names: readonly string[] = [myName()]): Promise<string | null> {
    if (!rec || !rec.game) return Promise.resolve(null);
    const played = (st: GameResult['stats']) => Object.fromEntries(Object.entries(st).filter(([, v]) => v)) as Partial<GameResult['stats']>;
    const players: ReplaySide[] = r.duel
      ? r.duel.map((sd, i) => ({ name: names[i] ?? `Player ${i + 1}`, hero: sd.heroId, score: sd.score, stats: played(sd.stats) }))
      : [{ name: names[0], hero: r.hero, score: r.score, stats: played(r.stats) }];
    const sum = (f: (p: ReplaySide) => number) => players.reduce((a, p) => a + f(p), 0);
    const rep = rec.finish(players, { score: r.duel ? sum((p) => p.score) : r.score, won: r.won, shots: sum((p) => p.stats?.shots ?? 0) });
    return keepReplay(rep).catch(() => null);
  }

  /** "Watch / Save / Share" for the replay of the level just played (on a results screen). */
  const replayRowHTML = (watch = true) => `<div class="row replay-row">${watch ? '<button class="btn secondary small" id="b-rwatch">▶ Watch Replay</button>' : ''}<button class="btn secondary small" id="b-rsave">Save Replay</button><button class="btn secondary small" id="b-rshare">Share</button></div>`;
  function wireReplayRow(idP: Promise<string | null>, back: () => void) {
    on('#b-rwatch', () => void idP.then((id) => { const r = id && getReplay(id); if (r) watch(r, back); else toast('No replay for this level'); }));
    on('#b-rsave', () => void idP.then((id) => {
      if (id && saveReplay(id)) { toast('Replay saved'); const b = $('#b-rsave') as HTMLButtonElement | null; if (b) { b.disabled = true; b.textContent = 'Saved'; } }
      else toast('Could not save (storage full?)');
    }));
    on('#b-rshare', () => void idP.then((id) => { const r = id && getReplay(id); if (r) share(r); }));
  }

  async function share(r: StoredReplay, text?: string) {
    const url = replayLink(r.d);
    const msg = text ?? (r.h.players.length > 1 ? `Watch ${whoPlayed(r.h)} on ${r.h.title} in Glowpeg Grove: ${fmt(r.h.res.score)} points!` : `Watch my ${r.h.title} run in Glowpeg Grove: ${fmt(r.h.res.score)} points!`);
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: 'Glowpeg Grove replay', text: msg, url }); return; } catch { /* cancelled: copy instead */ }
    }
    try { await navigator.clipboard.writeText(`${msg}\n${url}`); toast('Replay link copied'); }
    catch { shareBox(`${msg}\n${url}`); }
  }
  /** Where nothing can be copied for the player: the text to select by hand. */
  function shareBox(text: string) {
    const el = document.createElement('div');
    el.className = 'share-box';
    el.innerHTML = `<div class="panel"><h3>Share</h3><textarea readonly>${esc(text)}</textarea><div class="row"><button class="btn small" id="b-sbclose">Close</button></div></div>`;
    c.ui.appendChild(el);
    el.querySelector('textarea')!.select();
    el.querySelector<HTMLElement>('#b-sbclose')!.onclick = () => el.remove();
  }

  /** Who played a replay, for its labels ("Ana", "Ana & Ben"). */
  const whoPlayed = (hd: ReplayHeader) => hd.players.map((p) => p.name).join(' & ');

  /** Play a stored replay; `back` returns to where it was opened from. */
  async function watch(s: StoredReplay, back: () => void) {
    const rep = await unpackReplay(s.d);
    if (!rep) { toast('This replay cannot be read'); return; }
    const hd = rep.h, two = isTwoPlayer(hd);
    if (hd.b !== BUILD) toast(`Recorded with v${hd.b}: it may play out a little differently`);
    const L0 = hd.mode === 'coop' ? coopLevel(hd.stage, hd.mastery ?? 0) : levelById(hd.stage);
    const chal = hd.chal ? challengeById(hd.chal) : undefined;
    const L = chal?.balls ? { ...L0, balls: chal.balls } : L0;
    const player = new ReplayPlayer(rep);
    const again = () => void watch(s, back);
    const P = hd.players, first = hd.first ?? 0;
    // Duel and Co-op play back as on one device: both players' turns, in the order they were taken
    const duel: DuelSetup | undefined = two && P.length === 2 ? {
      heroes: [P[0].hero, P[1].hero], names: [P[0].name, P[1].name], first, round: hd.round ?? 1,
      ...(hd.mode === 'coop' ? { coop: { balls: hd.balls ?? L.balls } } : {}),
    } : undefined;
    c.startExtraLevel(L, P[two ? first : 0].hero, 'replay', {
      seed: hd.seed, mods: hd.mods, ...(two ? {} : { balls: hd.balls, score: hd.score, carry: hd.carry }), replay: player,
      label: `Replay · ${whoPlayed(hd)}`, intro: [two ? `${whoPlayed(hd)}` : `${P[0].name}'s replay`, `${hd.title}${hd.sub ? ` · ${hd.sub}` : ''}`],
    }, (r) => replayEnd(s, r, again, back), { exit: () => { c.leaveLevel(); back(); }, restart: again, challenge: chal, duel });
  }
  function replayEnd(s: StoredReplay, r: GameResult, again: () => void, back: () => void) {
    const hd = s.h, P = hd.players;
    const scores = r.duel && P.length === 2
      ? `<div class="daily-stats">${r.duel.map((sd, i) => `<div><b>${fmt(sd.score)}</b><small>${esc(P[i].name)}</small></div>`).join('')}</div>` : '';
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(P[0].hero))}" alt=""/></div>
          <div class="ribbon"><span>Replay Over</span></div>
          <div class="level-name">${esc(hd.title)}${hd.sub ? ` · ${esc(hd.sub)}` : ''}</div>
          <div class="score-label">${P.length > 1 ? (hd.mode === 'coop' ? 'Team score' : 'Both scores') : `${esc(P[0].name)}'s score`}</div>
          <div class="big-score done">${fmt(r.duel ? r.duel.reduce((a, sd) => a + sd.score, 0) : r.score)}</div>
          ${scores}
          <div class="row">
            <button class="btn primary" id="b-again">Watch Again</button>
            ${s.saved ? '' : '<button class="btn secondary" id="b-rsave">Save</button>'}
            <button class="btn secondary" id="b-rshare">Share</button>
            <button class="btn secondary" id="b-back2">Back</button>
          </div>
        </div></div>`);
    on('#b-again', again);
    on('#b-rsave', () => { if (saveReplay(s.id)) { toast('Replay saved'); s.saved = true; ($('#b-rsave') as HTMLButtonElement).disabled = true; } });
    on('#b-rshare', () => void share(s));
    on('#b-back2', () => { c.leaveLevel(); back(); });
  }

  function replaysScreen(tab: 'saved' | 'recent' = 'saved') {
    const all = listReplays();
    const list = all.filter((r) => (tab === 'saved' ? r.saved : !r.saved));
    const row = (r: StoredReplay) => {
      const hd = r.h, hr = heroById(hd.players[0].hero);
      const when = new Date(hd.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return `<div class="replay-item" data-id="${r.id}">
          <img src="${heroImg(hr)}" alt=""/>
          <div class="ri-txt"><b>${esc(hd.title)}</b><small>${esc(hd.sub ?? MODE_NAMES[hd.mode])} · ${esc(whoPlayed(hd))} · <span class="nowrap">${when}</span></small><span>${fmt(hd.res.score)} ${hd.res.won ? '✦ cleared' : ''}</span></div>
          <div class="ri-btns"><button class="btn small" data-act="watch">▶</button>${r.saved ? '' : '<button class="btn small secondary" data-act="save">Save</button>'}<button class="btn small secondary" data-act="share">Share</button><button class="btn small danger" data-act="del">✕</button></div>
        </div>`;
    };
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel" style="max-width:720px">
          <h2>Replays</h2>
          <div class="tabs"><button class="tab ${tab === 'saved' ? 'on' : ''}" id="t-saved">Saved (${all.filter((r) => r.saved).length})</button><button class="tab ${tab === 'recent' ? 'on' : ''}" id="t-recent">Recent (${all.filter((r) => !r.saved).length})</button></div>
          <div class="replay-list">${list.length ? list.map(row).join('') : `<p class="foot">${tab === 'saved' ? 'No saved replays yet. After a level, tap “Save” to keep its replay, or open a replay link a friend sent you.' : 'Your last few games show up here.'}</p>`}</div>
        </div></div>`);
    on('#b-back', c.home);
    on('#t-saved', () => replaysScreen('saved'));
    on('#t-recent', () => replaysScreen('recent'));
    c.ui.querySelectorAll<HTMLElement>('.replay-item [data-act]').forEach((b) => b.addEventListener('click', () => {
      const id = b.closest<HTMLElement>('.replay-item')!.dataset.id!, r = getReplay(id);
      if (!r) return;
      const act = b.dataset.act;
      if (act === 'watch') void watch(r, () => replaysScreen(tab));
      else if (act === 'save') { if (saveReplay(id)) { toast('Replay saved'); replaysScreen(tab); } else toast('Could not save (storage full?)'); }
      else if (act === 'share') void share(r);
      else if (act === 'del') {
        if (b.dataset.sure) { deleteReplay(id); replaysScreen(tab); }
        else { b.dataset.sure = '1'; b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕'; } }, 2500); }
      }
    }));
  }

  /** The page was opened with a replay link: show it (and keep it among the saved ones). */
  async function openReplayLink(d: string) {
    const rep = await unpackReplay(d);
    if (!rep) { toast('This replay link is broken'); c.home(); return; }
    const id = importReplay(rep, d);
    const s = getReplay(id);
    if (s) void watch(s, () => replaysScreen('saved'));
  }

  // ======================= daily challenge =======================
  function dailyScreen() {
    const p = me(), d = dailyFor(), L = levelById(d.level), hr = heroById(d.hero);
    const rec = dailyRecord(p), streak = dailyStreak(p);
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel daily-panel" style="max-width:560px">
          <h2>Daily Challenge</h2>
          <div class="daily-date">${esc(dayLabel(d.date))}</div>
          <div class="daily-card" style="--bgimg:url(${c.bg}${L.theme.bg}_thumb.webp)">
            <div class="dc-level"><b>${esc(L.name)}</b><small>${esc(L.subtitle)}</small></div>
            <div class="dc-hero"><img src="${heroImg(hr)}" alt=""/><span><b>${esc(hr.name)}</b><small>${esc(hr.powerName)}</small></span></div>
          </div>
          <div class="daily-rule"><b>Rule of the day: ${esc(d.rule.name)}</b><span>${esc(d.rule.desc)}</span></div>
          <div class="daily-stats">
            <div><b>${rec ? fmt(rec.best) : '–'}</b><small>Best today</small></div>
            <div><b>${rec?.tries ?? 0}</b><small>Tries</small></div>
            <div><b>${streak}🔥</b><small>Day streak</small></div>
          </div>
          <div class="row"><button class="btn primary" id="b-dplay">${rec ? 'Try Again' : 'Play'}</button>${rec?.best ? '<button class="btn secondary" id="b-dshare">Share Best</button>' : ''}</div>
          <div class="foot">Everyone gets the same level, hero, peg layout and rule today. A new challenge starts at midnight UTC. Your best try is kept as a replay.</div>
        </div></div>`);
    on('#b-back', c.modes);
    on('#b-dplay', () => playDaily());
    on('#b-dshare', () => shareDaily());
  }
  function shareDaily(score?: number) {
    const d = dailyFor(), rec = dailyRecord(me());
    const r = dailyBestReplay(d.date);
    const text = `Glowpeg Grove · Daily ${dayLabel(d.date)} · ${d.rule.name}\n${fmt(score ?? rec?.best ?? 0)} points · ${dailyStreak(me())}🔥 day streak`;
    if (r) void share(r, text);
    else navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => shareBox(text));
  }
  function playDaily() {
    const d = dailyFor(), L = levelById(d.level);
    const extra: LevelExtras = { seed: d.seed, mods: d.rule.mods, balls: d.balls, label: `Daily · ${d.rule.name}`, intro: [`Daily · ${d.rule.name}`, d.rule.desc] };
    const rec = extra.record = recorder('daily', L, extra, L.name, { sub: `Daily ${dayLabel(d.date)}`, day: d.date });
    c.startExtraLevel(L, d.hero, 'daily', extra, (r) => { c.record('daily', d.hero, r); dailyResults(r, finishRecording(rec, r), d.date); }, { restart: playDaily, exit: () => { c.leaveLevel(); dailyScreen(); } });
  }
  function dailyResults(r: GameResult, idP: Promise<string | null>, date: string) {
    const p = me();
    const isToday = date === todayUTC();
    const best = isToday ? recordDaily(p, date, r.score, r.won) : false;
    // the day's best try stays as a saved replay
    if (best) void idP.then((id) => {
      if (!id) return;
      const old = dailyBestReplay(date);
      saveReplay(id);
      if (old && old.id !== id) deleteReplay(old.id);
    });
    const rec = dailyRecord(p, date), streak = dailyStreak(p);
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        ${best ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(dailyFor(date).hero))}" alt=""/></div>
          <div class="ribbon"><span>${best ? 'New Daily Best!' : r.won ? 'Level Cleared!' : 'Daily Done'}</span></div>
          <div class="level-name">Daily · ${esc(dayLabel(date))} · ${esc(dailyFor(date).rule.name)}</div>
          <div class="score-label">Score</div>
          <div class="big-score done">${fmt(r.score)}</div>
          <div class="daily-stats"><div><b>${fmt(rec?.best ?? r.score)}</b><small>Best today</small></div><div><b>${rec?.tries ?? 1}</b><small>Tries</small></div><div><b>${streak}🔥</b><small>Day streak</small></div></div>
          ${replayRowHTML()}
          <div class="row">
            <button class="btn primary" id="b-dretry">Try Again</button>
            <button class="btn secondary" id="b-dshare2">Share</button>
            <button class="btn secondary" id="b-dmenu">Daily</button>
          </div>
        </div></div>`);
    wireReplayRow(idP, dailyScreen);
    on('#b-dretry', playDaily);
    on('#b-dshare2', () => void idP.then((id) => {
      const s = id && getReplay(id);
      const text = `Glowpeg Grove · Daily ${dayLabel(date)} · ${dailyFor(date).rule.name}\n${fmt(r.score)} points · ${streak}🔥 day streak`;
      if (s) void share(s, text); else shareDaily(r.score);
    }));
    on('#b-dmenu', () => { c.leaveLevel(); dailyScreen(); });
  }

  // ======================= Wildwood Run =======================
  // (loaded whenever its menu or tree opens)
  let book!: WildBook;
  const save = () => { saveWild(me(), book); if (co?.id) coopSend(); };
  /** the run being played: the co-op run while a friend's room is open, else the book's own */
  const run = () => (co ? book.coopRun!.run : book.run!);
  /** Wildwood co-op (null: playing alone) */
  let co: CoopState | null = null;

  function wildMenu() {
    book = loadWild(me());
    const R = book.run;
    // steps cleared: the save keeps the step a run reached (the boss counts as reached even when it won), so a won run
    // stands for all of them and otherwise the step the best run ended on was not cleared
    const bestDone = book.wins > 0 ? PROGRESS_STEPS : Math.max(0, Math.min(PROGRESS_STEPS - 1, book.bestProgress - 1));
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-panel" style="max-width:600px">
          <h2>Wildwood Run</h2>
          <div class="daily-stats">
            <div><b>${book.seeds}✦</b><small>Seeds of Light</small></div>
            <div><b>${book.wins} / ${book.runs}</b><small>Wins / runs</small></div>
            <div><b>${bestDone ? `${bestDone}/${PROGRESS_STEPS}` : '–'}</b><small>Best progress</small></div>
            ${(book.mastery ?? -1) >= 0 ? `<div><b>${MASTERY_TIERS[book.mastery!].name}</b><small>${MASTERY_TIERS[book.mastery!].title} · new runs</small></div>` : ''}
          </div>
          <div class="menu" style="margin:14px auto 0">
            ${R ? `<button class="btn primary" id="b-wcont">Continue</button><small class="mode-desc">Progress ${Math.max(1, R.progress + 1)}/${R.map.length} · ${R.balls} balls</small>` : ''}
            <button class="btn ${R ? 'secondary' : 'primary'}" id="b-wnew">${R ? 'Abandon &amp; Start New' : 'New Run'}</button>
            <button class="btn secondary" id="b-wcoll">Relic Collection</button>
          </div>
        </div></div>`);
    on('#b-back', c.modes);
    on('#b-wcont', () => resumeRun());
    on('#b-wcoll', relicCollection);
    on('#b-wnew', () => {
      const b = $('#b-wnew');
      if (book.run && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Sure? The run is lost'; return; }
      if (book.run) { endRun(false, true); }
      startRun();
    });
  }

  /** Every relic owned so far: the tiers of one relic share a row (tiers not found yet stay dim), single relics get a row each. */
  function relicCollection() {
    const found = new Set(foundRelics(book));
    const known = RELICS.filter((r) => found.has(r.id) || !r.retired);
    const rows: Relic[][] = [];
    for (const r of known) {
      if (r.family) {
        if (rows.some((row) => row[0].family === r.family)) continue;
        const fam = known.filter((o) => o.family === r.family).sort((a, b) => (a.tier ?? 1) - (b.tier ?? 1));
        if (fam.some((o) => found.has(o.id))) rows.push(fam);
      } else if (found.has(r.id)) rows.push([r]);
    }
    rows.sort((a, b) => a[0].rarity - b[0].rarity || a[0].name.localeCompare(b[0].name));
    const total = RELICS.filter((r) => !r.retired).length, have = RELICS.filter((r) => !r.retired && found.has(r.id)).length;
    const card = (r: Relic) => `<div class="ware r${r.rarity} ${found.has(r.id) ? '' : 'unfound'}" ${found.has(r.id) ? '' : 'title="Not found yet"'}>${wareInner(r.id)}</div>`;
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-panel" style="max-width:900px">
          <h2>Relic Collection</h2>
          <p class="foot" style="text-align:center;margin:-4px 0 12px">${have} of ${total} relics found. A relic counts once you have carried it on a run.</p>
          ${rows.length ? `<div class="coll-rows">${rows.map((row) => `<div class="coll-row${row.length > 1 ? ' fam' : ''}">${row.map(card).join('')}</div>`).join('')}</div>`
            : '<p class="foot" style="text-align:center">No relics yet. Pick one on a run and it shows up here.</p>'}
        </div></div>`);
    on('#b-back', wildMenu);
  }

  /** A new run starts in the Skill Tree: skills (and the mastery tier) are chosen before the hero sets out. */
  function startRun() {
    treeFrom = 'start';
    wildTree();
  }
  /** Back from the Skill Tree opened on the map. */
  const leaveTree = () => resumeRun();

  function wildHeroPick(first?: string) {
    const twin = bookFx(book).has('twinSouls');
    const heroes = HEROES.filter((x) => c.heroUnlocked(x.id) && x.id !== first);
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel levels" style="max-width:900px">
          <h2>${first ? 'Your second soul' : 'Choose your hero'}</h2>
          ${twin ? `<p class="foot" style="margin:-4px 0 10px">Twin Souls: ${first ? `${esc(heroById(first).name)} travels with a second hero. Switch between them on the map.` : 'pick two heroes for this run.'}</p>` : ''}
          <div class="heroes">${heroes.map((hr) => `<div class="hero-card" data-id="${hr.id}"><img src="${heroImg(hr)}" alt=""/><div><b>${esc(hr.name)}</b><small>${esc(hr.title)}</small><span class="pw">${esc(hr.powerName)}</span></div></div>`).join('')}</div>
          <div class="foot">Unlock more heroes on the Hero Trail.</div>
        </div></div>`);
    on('#b-back', first ? () => wildHeroPick() : co ? () => wildTree() : startRun);
    c.ui.querySelectorAll<HTMLElement>('.hero-card').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.id!;
      if (twin && !first && heroes.length > 1) { wildHeroPick(id); return; }
      if (co) {
        // a co-op run: the room's seed (the friend's map is the same) and the mastery tier the host chose
        if (!co.nr || !co.id || co.gone) return;
        const keep = book.mastery;
        book.mastery = co.nr.mastery;
        const R = newRun(book, first ?? id, first ? id : undefined, co.nr.seed);
        book.mastery = keep;
        book.coopRun = { id: co.id, partner: co.link.partner, run: R, ok: [] };
        co.nr = null;
        save();
        resumeRun();
        return;
      }
      book.run = newRun(book, first ?? id, first ? id : undefined);
      save();
      resumeRun();
    }));
  }

  function resumeRun() {
    const R = run();
    if (R.pending) { rewardScreen(); return; }
    if (R.playing) {
      const n = R.map[R.progress][R.node];
      // co-op: back at the stop, together or alone as the friend now stands
      if (co) { coopEnter(n); return; }
      playNode(n);
      return;
    }
    const kind = R.progress >= 0 ? R.map[R.progress][R.node].kind : null;
    if (R.shop && kind === 'shop') { shopScreen(); return; }
    mapScreen();
  }

  // a relic's or curse's name and text show in a tooltip over the chip: on a tap, and with a mouse on hover
  const relicChip = (id: string) => { const r = relicById(id); return r ? `<button class="relic r${r.rarity}" aria-label="${esc(`${r.name}: ${r.desc}`)}" data-tip="r${r.rarity}" data-name="${esc(r.name)}" data-label="${RARITY[r.rarity]}" data-desc="${esc(r.desc)}">${r.glyph}</button>` : ''; };
  const curseChip = (id: string) => { const k = curseById(id); return k ? `<button class="relic curse" aria-label="${esc(`${k.name}: ${k.desc}`)}" data-tip="curse" data-name="${esc(k.name)}" data-label="Curse" data-desc="${esc(k.desc)}">${k.glyph}</button>` : ''; };
  const relicChips = (R: RunState) => R.relics.map(relicChip).join('') + R.curses.map(curseChip).join('') || undefined;
  const COINS_HELP = 'Coins are the run\'s money. Every cleared level pays 15 plus 2 for each step of Progress (elites 30 more), gold pegs pay too, and skipping a relic gives 15. Spend them in shops on relics, balls or a cleansing. They are gone when the run ends: Seeds of Light are what you keep.';
  const runBar = (map = false) => {
    const R = run(), hr = heroById(R.hero), h2 = R.hero2 ? heroById(R.hero2) : null;
    const N = R.map.length, masteryTier = R.mastery ?? -1, fl = Math.max(1, Math.min(N, R.progress + 1));
    const pips = Array.from({ length: N }, (_, k) => `<i class="${k < fl ? 'on' : ''}${k === N - 1 ? ' boss' : ''}"></i>`).join('');
    return `<div class="run-bar">
      <span class="rb-heroes"><img src="${heroImg(hr)}" alt="" title="${esc(hr.name)}"/>${h2 ? `<button class="rb-swap" id="b-swap" ${map ? '' : 'disabled'} title="Twin Souls: switch to ${esc(h2.name)}"><img src="${heroImg(h2)}" alt=""/></button>` : ''}</span>
      <span class="rb-pill" title="Balls"><i class="ico-ball"></i><b>${R.balls}</b><small>balls</small></span>
      <span class="rb-pill gold" id="rb-coins" title="Coins"><img class="ico-peg" src="${PEG_ART.gold}" alt=""/><b>${R.coins}</b><small>coins</small><button class="qm" id="b-coins" aria-label="What are coins?">?</button></span>
      ${masteryTier >= 0 ? `<span class="rb-mastery" title="${esc(MASTERY_TIERS.slice(0, masteryTier + 1).map((t) => `${t.title}: ${t.desc}`).join(' · '))}"><img src="${PEG_ART.red}" alt=""/>${MASTERY_TIERS[masteryTier].name}</span>` : ''}
      ${R.shards ? `<span class="rb-pill" title="${esc(fxName(R, 'purplePrize', 'Purple Prize'))}: ${runFx(R).n('purplePrize') || 3} shards make a relic"><img class="ico-peg" src="${PEG_ART.purple}" alt=""/><b>${R.shards}</b><small>/${runFx(R).n('purplePrize') || 3} shards</small></span>` : ''}
      <span class="rb-progress" title="Progress ${fl} of ${N}"><span><small class="rb-pw">Progress</small> <b>${fl}</b><small>/${N}</small></span><span class="pips">${pips}</span></span>
      <span class="rb-relics">${R.relics.map(relicChip).join('')}${R.curses.map(curseChip).join('')}</span></div>`;
  };
  /** The Skill Tree button, top right in the map's panel: a round frame holding a tree drawn like the Skill Tree (a trunk
   *  with pegs for fruit), with the Seeds of Light there are to spend under it. It glows while a skill can be lit. */
  const treeBtn = () => {
    const ready = SKILLS.some((s) => canBuySkill(book, s));
    return `<button class="tree-btn${ready ? ' ready' : ''}" id="b-wtree" aria-label="Skill Tree">
      <span class="tb-ico"><svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="tb-bark" x1="0" x2="1"><stop offset="0" stop-color="#6b3a12"/><stop offset=".5" stop-color="#c8844a"/><stop offset="1" stop-color="#5a2e0c"/></linearGradient></defs>
        <path d="M21.4 46c.8-5 .9-9-.4-13-1.2-3.6-4.4-6.2-8-8.6l1.2-1.4c3.3 1.8 6 3.9 7.7 6.6.2-3.4-.6-6.6-2.4-9.8l1.6-.8c2 3 3 6.2 3.1 9.5 1-3.6 2.9-6.6 5.8-9.2l1.2 1.3c-2.7 2.6-4.3 5.5-5.1 9 2.4-2.6 5.5-4.4 9.2-5.4l.5 1.7c-4 1.3-7 3.6-8.6 7.2-1 3.6-.9 7.6-.1 12.9z" fill="url(#tb-bark)" stroke="#2a1405" stroke-width=".8" stroke-linejoin="round"/>
        <image href="${PEG_ART.blue}" x="6" y="17" width="11" height="11"/><image href="${PEG_ART.purple}" x="13.5" y="7" width="11" height="11"/>
        <image href="${PEG_ART.gold}" x="25.5" y="9" width="11" height="11"/><image href="${PEG_ART.green}" x="32.5" y="18.5" width="11" height="11"/></svg></span>
      <span class="tb-text"><b>Skill Tree</b><small>${book.seeds} ✦ Seeds</small></span></button>`;
  };
  let tip: HTMLElement | null = null, tipFor: HTMLElement | null = null;
  const hideTip = () => { tip?.remove(); tip = tipFor = null; };
  const showTip = (el: HTMLElement) => {
    hideTip();
    const t = document.createElement('div');
    t.className = `chip-tip ${el.dataset.tip ?? ''}`;
    t.setAttribute('role', 'tooltip');
    t.innerHTML = `<div class="ct-head"><span class="ct-glyph">${esc(el.textContent ?? '')}</span><b>${esc(el.dataset.name ?? '')}</b><span class="ware-rar">${esc(el.dataset.label ?? '')}</span></div><p>${esc(el.dataset.desc ?? '')}</p>`;
    c.ui.appendChild(t);
    // over the chip, or under it where there is no room above; never off the screen's sides
    const r = el.getBoundingClientRect(), tw = t.offsetWidth, th = t.offsetHeight;
    const left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
    const below = r.top - th - 12 < 8;
    t.classList.toggle('below', below);
    Object.assign(t.style, { left: `${Math.round(left)}px`, top: `${Math.round(below ? r.bottom + 12 : r.top - th - 12)}px` });
    t.style.setProperty('--ax', `${Math.round(r.left + r.width / 2 - left)}px`);
    tip = t; tipFor = el;
  };
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  document.addEventListener('pointerdown', (e) => { if (tip && !(e.target as HTMLElement).closest?.('.relic')) hideTip(); }, true);
  addEventListener('resize', hideTip);
  document.addEventListener('scroll', hideTip, true);
  function wireChips() {
    tip = tipFor = null; // a new screen: the old tooltip went with the old one
    c.ui.querySelectorAll<HTMLElement>('.relic[data-tip]').forEach((el) => {
      el.addEventListener('click', (e) => { e.stopPropagation(); if (tipFor === el && !hover.matches) hideTip(); else showTip(el); });
      el.addEventListener('mouseenter', () => { if (hover.matches) showTip(el); });
      el.addEventListener('mouseleave', () => { if (hover.matches && tipFor === el) hideTip(); });
      el.addEventListener('focus', () => { if (el.matches(':focus-visible')) showTip(el); });
      el.addEventListener('blur', () => { if (tipFor === el) hideTip(); });
    });
    on('#rb-coins', () => toast(COINS_HELP));
  }

  let wmap: WildMap | null = null;
  const nodeName = (n: MapNode) => (n.kind === 'boss' ? bossName(n) : NODE_INFO[n.kind].name);
  const bossName = (n: MapNode) => levelById(n.stage).pegs.find((p) => p.boss)?.boss?.name ?? 'The Boss';
  const NODE_TEXT: Record<string, { reward: string; risk: number }> = {
    stage: { reward: 'Coins + a relic', risk: 1 }, elite: { reward: 'A rarer relic + 30 more coins', risk: 3 }, shop: { reward: 'Shopping', risk: 0 },
    shrine: { reward: '', risk: 1 }, boss: { reward: 'Seeds of Light ✦', risk: 5 },
  };

  /** A played level's numbers, two to a row (the ones that only count now and then only where they did). */
  function levelStats(rec: LevelRecord) {
    const S = rec.stats ?? {}, v = (k: string) => (typeof S[k] === 'number' ? S[k] : 0);
    const rows: [string, string][] = [
      ['Shots', fmt(v('shots'))], ['Pegs lit', fmt(v('pegsHit'))], ['Orange pegs', fmt(v('orange'))], ['Biggest shot', fmt(v('biggestShot'))],
      ['Best combo', fmt(v('maxCombo'))], ['Long shots', fmt(v('longShots'))], ['Bank shots', fmt(v('bankShots'))], ['Free balls', fmt(v('freeBalls'))],
      ['Bucket catches', fmt(v('bucket'))], ['Coin tosses won', fmt(v('coinWins'))], ['Bonus peg', v('purple') ? 'lit' : '–'],
      ['Green pegs', `${fmt(v('greens'))} / ${fmt(v('greenTotal'))}`], ['Powers used', fmt(v('powers'))], ['Gold coins', fmt(rec.coins ?? 0)],
    ];
    const extra: [string, number][] = [['Fever bowl', v('bowl')], ['Ball bonus', v('ballBonus')], ['Aced', v('perfect')], ['Sharpshooter', v('sharpshooter')],
      ['Shields broken', v('shields')], ['Gold pegs', v('gold')], ['Bombs', v('bombs')], ['Boss damage', v('boss')], ['Orange rushes', v('rushes')], ['Whirlwinds', v('whirls')]];
    for (const [k, x] of extra) if (x) rows.push([k, fmt(x)]);
    return `<h4 class="wm-sh">Level stats</h4><div class="wm-stats">${rows.map(([k, x]) => `<div><span>${k}</span><b>${x}</b></div>`).join('')}</div>`;
  }

  function mapScreen(sel: { f: number; i: number } | null = null) {
    const R = run();
    // co-op: a step both have finished is settled first (lost by both: the run is over)
    if (co) {
      if (co.p?.out) { friendOut(); return; }
      // a level reached but not played yet (the room closed while waiting there): back to it
      const here = R.progress >= 0 ? R.map[R.progress][R.node] : null;
      if (here && ['stage', 'elite', 'boss'].includes(here.kind) && book.coopRun!.ok.length - 1 < R.progress) { coopEnter(here); return; }
      coopSt('map');
      if (coopResolve()) return;
    }
    wmap?.dispose();
    const art = (k: MapNode['kind']) => PEG_ART[NODE_ART[k].peg];
    h(`<div class="screen wild-screen">
        ${c.backBtn()}
        <div class="panel wild-map2">
          <h2>Wildwood Run</h2>
          ${treeBtn()}
          ${runBar(true)}
          ${R.log.length ? `<div class="run-log">${R.log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
          ${co ? `<div class="run-log coop-line" id="wc-line">${partnerLine()}</div>` : ''}
          <div class="wm-layout solo">
            <div class="wm-box"><div class="wm-scroll" id="wm-scroll"></div><div class="wm-toast" id="wm-toast"></div><div class="wm-quick" id="wm-quick" hidden></div>
              ${infoBtn('b-wmapinfo', 'Map info')}</div>
          </div>
        </div></div>`);
    R.log = [];
    save();
    wireChips();
    on('#b-back', () => { if (co) { coopLeaveAsk(); return; } wmap?.dispose(); wildMenu(); });
    on('#b-wtree', () => { wmap?.dispose(); treeFrom = 'run'; wildTree(); });
    on('#b-wmapinfo', () => mapInfo(art));
    on('#b-swap', () => { if (!R.hero2) return; [R.hero, R.hero2] = [R.hero2, R.hero]; save(); toast(`${heroById(R.hero).name} leads the way`); mapScreen(sel); });
    const box = $('#wm-scroll');
    const boss = R.map[R.map.length - 1][0];
    // a stop's kept result (only where the run walked: the record names its node)
    const resultAt = (f: number, i: number) => { const x = R.results?.[String(f)]; return x && typeof x === 'object' && typeof x.score === 'number' && x.node === i && (R.path ?? [])[f] === i ? x : null; };
    const M = new WildMap(R, { sel, bossName: bossName(boss), target: (n) => levelTarget(R, n), result: (f, i) => resultAt(f, i)?.score ?? null, onSelect: (p) => info(p, true) }, heroImg(heroById(R.hero)));
    wmap = M;
    box.appendChild(M.svg);
    const reachable = () => new Set(R.progress < 0 ? R.map[0].map((_, i) => i) : R.map[R.progress][R.node].next);
    // a tap on a peg opens its info in a dialog (with Play or Visit where the trail leads now); the bar on the map
    // keeps the picked stop's button once the dialog is closed
    let cur = sel;
    const info = (p: { f: number; i: number } | null, open = false) => {
      cur = p;
      M.select(p);
      const f = p ? p.f : R.progress, i = p ? p.i : R.node;
      const quick = $('#wm-quick');
      const season = SEASONS[seasonOf(f)];
      if (f < 0) {
        quick.hidden = true;
        if (open) nodeDialog(`<div class="wm-head"><img src="${heroImg(heroById(R.hero))}" alt="" class="round"/><div><div class="kick">${season.name} · The camp</div><h3>Ready to set out</h3></div></div><p>Choose one of the glowing pegs above to start your trek. Levels ask for a score target; your balls carry on from level to level.</p>`, null);
        return;
      }
      const block = f === R.progress + 1 && reachable().has(i) ? coopBlock() : null;
      const n = R.map[f][i], can = f === R.progress + 1 && reachable().has(i) && !block, here = f === R.progress && i === R.node;
      const walked = (R.path ?? [])[f] === i && f <= R.progress;
      const known = n.kind === 'boss' || seasonOf(f) <= seasonOf(R.progress) || can || walked;
      const rec = walked ? resultAt(f, i) : null;
      const where = here ? 'You are here' : walked ? (rec && !rec.won ? 'Missed' : 'Cleared') : can ? 'Reachable now' : f <= R.progress ? 'Passed by' : 'Further up';
      const T = NODE_TEXT[n.kind], S = n.stage >= 0 ? levelById(n.stage) : null;
      const shrine = n.kind === 'shrine';
      const reward = shrine ? `+${shrineRestBalls(R)} balls, −1 curse, or a rare relic (${SHRINE_LEGEND_CHANCE * 100}% Legendary chance; with a curse +30 coins)` : T.reward;
      let hh = `<div class="wm-head">${known ? `<img src="${art(n.kind)}" alt=""/>` : '<span class="wm-unknown">?</span>'}<div><div class="kick">${season.name} · ${n.kind === 'boss' ? 'Boss' : `Progress ${f + 1}/${R.map.length}`} · ${where}</div><h3>${known ? esc(nodeName(n)) : 'Hidden in the mist'}</h3></div></div>`;
      if (!known) hh += '<p>This season is still covered in mist. Reach it and you see what waits here.</p>';
      else {
        hh += `<p>${esc(NODE_INFO[n.kind].desc)}</p><div class="wm-rows">`;
        if (S && n.kind !== 'boss') hh += `<div><span>Map</span><span>${esc(S.name)}</span></div>`;
        if (rec) hh += `<div><span>Your score</span><b>${fmt(rec.score)}</b></div>`;
        if (rec && rec.target) hh += `<div><span>Score target then</span><span>${fmt(rec.target)} · ${rec.won ? 'reached ✦' : 'missed'}</span></div>`;
        else if (n.target && !rec) hh += `<div><span>Score target</span><b>${fmt(levelTarget(R, n))}</b></div>`;
        if (n.kind === 'elite' && runFx(R).n('eliteBalls') > 0) hh += `<div><span>${esc(fxName(R, 'eliteBalls', 'Thick Bark'))}</span><span>+${runFx(R).n('eliteBalls')} balls</span></div>`;
        hh += `<div><span>Reward</span><span>${reward}</span></div><div><span>Danger</span><span class="wm-risk">${shrine ? 'Only what you pay: 4 balls or a curse' : '☠'.repeat(T.risk) || '–'}</span></div></div>`;
      }
      if (rec) hh += levelStats(rec);
      if (co?.p && co.p.f === f && co.p.i === i) hh += `<p class="wm-hint">${pn()} is here.</p>`;
      if (block) hh += `<p class="wm-hint">${block}</p>`;
      if (here) hh += '<p class="wm-hint">Tap a glowing peg above you to choose the next stop.</p>';
      const label = ['stage', 'elite', 'boss'].includes(n.kind) ? 'Play' : 'Visit';
      if (can) {
        quick.innerHTML = `<img src="${art(n.kind)}" alt=""/><div class="q"><b>${esc(nodeName(n))}</b><small>${n.target ? `Target ${fmt(levelTarget(R, n))}` : reward}</small></div>`;
        const q = document.createElement('button'); q.className = 'btn'; q.textContent = label; q.onclick = () => go(f, i); quick.appendChild(q);
      }
      quick.hidden = !(can && p);
      if (open) nodeDialog(hh, can ? { label, act: () => go(f, i) } : null);
    };
    /** the stop's info over the map: while it is open the bar's button hides (one Play or Visit at a time) */
    const nodeDialog = (body: string, act: { label: string; act: () => void } | null) => {
      c.ui.querySelector('.wconfirm.wm-dlg')?.remove();
      const quick = $('#wm-quick'), wasHidden = quick.hidden;
      quick.hidden = true;
      const box = document.createElement('div');
      box.className = 'screen wconfirm wm-dlg';
      box.innerHTML = `<div class="panel wild-panel wconfirm-box infobox">${body}<div class="row">${act ? `<button class="btn primary wc-ok">${act.label}</button>` : ''}<button class="btn ${act ? 'secondary' : 'primary'} wc-no">Close</button></div></div>`;
      c.ui.appendChild(box);
      const close = () => { box.remove(); quick.hidden = wasHidden; };
      box.querySelector<HTMLElement>('.wc-no')!.addEventListener('click', close);
      box.addEventListener('click', (e) => { if (e.target === box) close(); });
      box.querySelector<HTMLElement>('.wc-ok')?.addEventListener('click', () => { box.remove(); act!.act(); });
      box.querySelector<HTMLElement>('.wc-ok, .wc-no')!.focus();
    };
    const go = (f: number, i: number) => {
      const block = coopBlock();
      if (block) { toast(block); return; }
      M.travel(f, i, box, () => {
        const season0 = seasonOf(R.progress);
        R.progress = f; R.node = i;
        R.path = [...(R.path ?? []).slice(0, f), i];
        const n = R.map[f][i];
        const enter = () => {
          if (n.kind === 'shop') { R.shop = { relics: relicChoices(R, 3 + runFx(R).n('shopSlots'), false, 5), sold: [], balls: 0 }; save(); shopScreen(); }
          else if (n.kind === 'shrine') { save(); shrineScreen(); }
          else if (co) coopEnter(n);
          else playNode(n);
        };
        // co-op: a shop or shrine counts as won at once
        if (co && n.kind !== 'stage' && n.kind !== 'elite' && n.kind !== 'boss') markStep(true);
        if (seasonOf(f) !== season0) {
          save(); M.render();
          const t = $('#wm-toast');
          t.innerHTML = `<small>SEASON ${['I', 'II', 'III', 'IV'][seasonOf(f)]}</small>${SEASONS[seasonOf(f)].name}`;
          t.classList.add('show');
          audio.play('gem', { volume: 0.5, rate: 0.8 });
          setTimeout(enter, 1500);
        } else enter();
      });
    };
    info(sel);
    requestAnimationFrame(() => M.scrollTo(box));
    if (import.meta.env.DEV) Object.assign(window, { __wgo: go, __wrun: run, __wco: () => co, __wbook: () => book, __wmap: mapScreen });
    if (co) {
      const C = co;
      // through this step, but no ball left for the next level: new balls, or the run ends
      // (also after helping the friend to a won level, whatever this player's own step brought)
      if (R.balls < 1 && (book.coopRun!.ok[R.progress] === true || helpedOut === book.coopRun!.id)) { outOfBalls(); return; }
      // the friend's token where they stand on the shared map (their hero; gone when they leave)
      const mate = () => {
        const P = C.p, ph = P?.hero ? heroById(P.hero) : null;
        M.setPartner(P && !C.gone && ph && Number.isInteger(P.f) && Number.isInteger(P.i) && P.f >= -1 ? { f: P.f, i: P.i, src: heroImg(ph), name: C.link.partner || 'Friend' } : null);
      };
      mate();
      C.onP = () => {
        if (co !== C || C.st !== 'map' || wmap !== M) return;
        mate();
        const line = c.ui.querySelector('#wc-line');
        if (line) line.innerHTML = partnerLine();
        if (!c.ui.querySelector('.wm-dlg')) info(cur);
      };
    }
  }

  function playNode(n: MapNode) {
    const R = run(), L = levelById(n.stage);
    if (co) { co.ready = null; coopSt('play'); }
    R.playing = true;
    save();
    const boss = n.kind === 'boss';
    const bark = n.kind === 'elite' && again !== `${R.progress}:${R.node}` ? runFx(R).n('eliteBalls') : 0;
    const extra: LevelExtras = {
      seed: (R.seed + R.progress * 7919 + R.node * 104729) % 1e9, mods: runMods(R, n), balls: R.balls + bark, carry: true, relics: relicChips(R),
      label: boss ? 'Wildwood · Boss' : `Wildwood · Progress ${R.progress + 1}/${R.map.length}${n.kind === 'elite' ? ' · Elite' : ''}`,
      intro: boss ? [L.name, `Defeat ${bossName(n)}!`] : [n.kind === 'elite' ? 'Elite Level' : `Progress ${R.progress + 1}/${R.map.length}`, `Reach ${fmt(levelTarget(R, n))} points`],
    };
    const rec = extra.record = recorder('wild', L, extra, L.name, { sub: `Wildwood · Progress ${R.progress + 1}/${R.map.length}` });
    c.startExtraLevel(L, R.hero, 'wild', extra, (r) => { c.record('wild', R.hero, r); levelEnd(n, r, finishRecording(rec, r)); }, { exit: () => { if (co) { coopLeaveNow(); return; } c.leaveLevel(); wildMenu(); } });
  }

  /** the stop being tried again ("progress:node"), in this session */
  let again: string | null = null;
  /** `joint`: a co-op level played together (its team target and the team's score). */
  function levelEnd(n: MapNode, r: GameResult, idP: Promise<string | null>, joint?: { target: number; team: number }) {
    const R = run();
    R.playing = false;
    R.warm = false;
    // every orange peg gone, but the score target missed: the level is played again, with the balls left
    const retry = !r.won && n.kind !== 'boss' && r.balls > 0;
    if (!retry) R.score += Math.max(0, r.score);
    R.balls = r.balls;
    R.coins += r.coins ?? 0;
    const boss = n.kind === 'boss', elite = n.kind === 'elite';
    const lines: string[] = [];
    let wind = false;
    if (r.won) {
      R.stages++;
      if (elite) R.elites++;
      const gain = boss ? 0 : 15 + R.progress * 2 + (elite ? 30 : 0);
      R.coins += gain;
      if (gain) lines.push(`+${gain} coins`);
      const fx = runFx(R);
      if (fx.n('longShotCoins') > 0 && r.stats.longShots) { const k = fx.n('longShotCoins') * r.stats.longShots; R.coins += k; lines.push(`${fxName(R, 'longShotCoins', 'Long Shot Tips')}: +${k} coins`); }
      if (fx.n('hoard') > 0 && !boss) { const k = Math.floor(R.coins * fx.n('hoard') / 100); if (k) { R.coins += k; lines.push(`${fxName(R, 'hoard', 'Golden Hoard')}: +${k} coins`); } }
      { const n = fx.n('ballsPerStage'); if (n) { R.balls += n; lines.push(`${fxName(R, 'ballsPerStage', 'Relics')}: +${n} ball${n > 1 ? 's' : ''}`); } }
      if (fx.n('encore') > 0 && r.stats.greenTotal && r.stats.greens >= r.stats.greenTotal) { R.balls += fx.n('encore'); lines.push(`${fxName(R, 'encore', 'Encore')}: every green peg lit, +${fx.n('encore')} balls`); }
      if (elite || boss) { book.seeds++; R.found = (R.found ?? 0) + 1; lines.push('A Seed of Light: +1 ✦, yours to keep'); }
      if ((elite || boss) && R.curses.includes('thin')) { R.balls = Math.max(1, R.balls - 2); lines.push('Thin Pockets: −2 balls'); }
      let picks = levelPicks(R, n.kind);
      const need = fx.n('purplePrize'), prize = fxName(R, 'purplePrize', 'Purple Prize');
      if (need > 0 && r.stats.purple && !boss) {
        R.shards = (R.shards ?? 0) + 1;
        if (R.shards >= need) { R.shards -= need; picks++; lines.push(`${prize}: ${need} shards, one more relic!`); } else lines.push(`${prize}: shard ${R.shards}/${need}`);
      }
      // co-op, played together: the two players never get the same relics to choose from (the host draws first)
      if (!boss && co && joint && !co.link.host) R.pending = { kind: 'relic', choices: [], rare: elite, picks, hold: true };
      else if (!boss) {
        R.pending = { kind: 'relic', choices: relicChoices(R, choiceCount(R) + picks - 1, elite, 1, LEGEND_CHANCE), rare: elite, picks };
        if (co && joint) book.coopRun!.ch = { f: R.progress, choices: [...R.pending.choices] };
      }
    } else if (retry) {
      lines.push(`Target missed: try again with your ${R.balls} balls`);
    } else if (R.secondWind && !boss) {
      R.secondWind = false;
      R.balls = runFx(R).n('secondWind') || 3;
      wind = true;
      lines.push(`${fxName(R, 'secondWind', 'Second Wind')}: you carry on with ${R.balls} balls`);
    }
    // the level's score and numbers stay with the run (the map shows them); an unexpected value there is kept aside
    // under another key rather than overwritten
    const stats: Record<string, number> = {};
    for (const [k, v] of Object.entries(r.stats)) if (typeof v === 'number') stats[k] = v;
    if (R.results !== undefined && (typeof R.results !== 'object' || R.results === null || Array.isArray(R.results))) {
      (R as unknown as Record<string, unknown>).resultsOld = R.results;
      R.results = undefined;
    }
    if (!retry) (R.results ??= {})[String(R.progress)] = { node: R.node, score: Math.max(0, r.score), target: boss ? 0 : joint ? joint.target : levelTarget(R, n), won: r.won, coins: r.coins ?? 0, stats };
    const over = !r.won && !wind && !retry;
    // a level to try again: a reload goes back into it
    if (retry) R.playing = true;
    // an elite's extra balls come with the first try only
    again = retry ? `${R.progress}:${R.node}` : null;
    // co-op: the step is done for this player; whether a loss ends the run waits for the friend's result
    if (co && !retry) {
      markStep(!over);
      if (over && !boss && !joint) lines.push(`If ${co.link.partner || 'your friend'} reaches their target, the run goes on, but your next level needs at least 1 ball.`);
    }
    save();
    const target = r.boss ? '' : joint ? `<div class="result-line">Team ${fmt(joint.team)} of ${fmt(joint.target)} · ${r.won ? 'reached ✦' : 'missed'}</div>`
      : `<div class="result-line">Target ${fmt(levelTarget(R, n))} · ${r.targetMet || r.won ? 'reached ✦' : 'missed'}</div>`;
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        ${r.won && boss ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(R.hero))}" alt=""/></div>
          <div class="ribbon"><span>${boss ? (r.won ? 'Boss Defeated!' : 'The Boss Prevails') : r.won ? 'Level Cleared!' : retry ? 'Target Missed' : wind ? 'Saved by Second Wind' : 'Out of Balls'}</span></div>
          <div class="level-name">${esc(levelById(n.stage).name)} · Progress ${R.progress + 1}/${R.map.length}</div>
          <div class="score-label">${joint ? 'Your score' : 'Level score'}</div>
          <div class="big-score done">${fmt(r.score)}</div>
          ${target}
          <div class="daily-stats"><div><b>${R.balls}</b><small>Balls left</small></div><div><b>${R.coins}</b><small>Coins</small></div><div><b>${(r.coins ?? 0)}</b><small>From gold</small></div></div>
          ${lines.length ? `<div class="run-log">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
          ${joint ? '' : replayRowHTML()}
          <div class="row"><button class="btn primary" id="b-wnext">${boss && r.won ? 'Finish the Run' : retry ? 'Try Again' : over && !co ? 'End of the Run' : 'Continue'}</button></div>
        </div></div>`);
    if (!joint) wireReplayRow(idP, () => { c.leaveLevel(); resumeRun(); });
    if (co) coopSt('result');
    on('#b-wnext', () => {
      c.leaveLevel();
      if (boss && r.won) endRun(true);
      else if (retry) { if (co) coopEnter(n); else playNode(n); }
      else if (over && !co) endRun(false);
      else resumeRun();
    });
  }

  const RARITY = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
  /** a relic as a card, the same in the shop and among the relics to choose from */
  const wareInner = (id: string) => { const r = relicById(id); return `<span class="ware-medal"><i>${r.glyph}</i></span><span class="ware-rar">${RARITY[r.rarity]}</span><b>${esc(r.name)}</b><span class="ware-desc">${esc(r.desc)}</span>`; };
  const price = (n: number, ok = true) => `<span class="price${ok ? '' : ' short'}"><img src="${PEG_ART.gold}" alt=""/>${n}</span>`;
  /** The info button (map info, skill tree help): a gold-rimmed glass gem with a drawn “i”, in the corner of a view. */
  const infoBtn = (id: string, label: string) => `<button class="info-btn" id="${id}" aria-label="${label}"><svg viewBox="0 0 40 40" aria-hidden="true">
    <defs><linearGradient id="ib-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#f0c45a"/><stop offset="1" stop-color="#9a6418"/></linearGradient>
    <radialGradient id="ib-glass" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#7b5cf0"/><stop offset=".55" stop-color="#34208a"/><stop offset="1" stop-color="#160a3e"/></radialGradient></defs>
    <circle cx="20" cy="20" r="19" fill="#2a1404" opacity=".55"/><circle cx="20" cy="19.4" r="18" fill="url(#ib-gold)"/><circle cx="20" cy="19.4" r="15" fill="url(#ib-glass)"/>
    <path d="M9.5 15.5a11 9 0 0 1 21 0a14 9 0 0 0-21 0z" fill="#fff" opacity=".22"/>
    <circle cx="20" cy="12.4" r="2.3" fill="url(#ib-gold)"/><path d="M16.6 17h4.9v9.6h2.1V29h-7.2v-2.4h2.1v-7.2h-1.9z" fill="url(#ib-gold)"/></svg></button>`;
  /** A dialog over the screen with a title, some content and Close. */
  function infoDialog(title: string, body: string, cls = '') {
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box infobox ${cls}"><h2>${title}</h2>${body}<div class="row"><button class="btn primary wc-no">Close</button></div></div>`;
    c.ui.appendChild(box);
    const close = () => box.remove();
    box.querySelector<HTMLElement>('.wc-no')!.addEventListener('click', close);
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
  }
  /** nothing is bought or taken on the first tap: the picked card is shown again, and only its button does it */
  function confirmPick(el: HTMLElement, ok: string, act: () => void) {
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><div class="${el.className} still">${el.innerHTML}</div>
      <div class="row"><button class="btn primary wc-ok">${esc(ok)}</button><button class="btn secondary wc-no">Cancel</button></div></div>`;
    c.ui.appendChild(box);
    const close = () => box.remove();
    box.querySelector<HTMLElement>('.wc-no')!.addEventListener('click', close);
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    box.querySelector<HTMLElement>('.wc-ok')!.addEventListener('click', () => { close(); act(); });
    box.querySelector<HTMLElement>('.wc-ok')!.focus();
  }

  function rewardScreen() {
    const R = run(), P = R.pending!;
    if (co) {
      coopSt('reward');
      // co-op: the friend's relics come first, so the two choices differ
      if (P.kind === 'relic' && P.hold) {
        const C = co;
        coopNote('Choose a Relic', `<p class="foot" style="text-align:center">Waiting for ${pn()}'s relics, so the two of you get different ones to choose from…</p>`);
        C.onP = null;
        return;
      }
    }
    const picks = P.picks ?? 1;
    const card = (id: string) => `<button class="ware r${relicById(id).rarity}" data-id="${id}">${wareInner(id)}</button>`;
    const keepsake = P.kind === 'keepsake';
    const rare = P.kind === 'relic' && P.rare;
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:820px">
          <h2>${keepsake ? 'Keepsake' : picks > 1 ? `Choose ${picks} Relics` : 'Choose a Relic'}</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">${!keepsake && P.choices.some((id) => relicById(id)?.rarity === 5) ? '<b class="legend-note">A Legendary relic glows among them!</b> ' : ''}${keepsake ? 'Your Keepsake skill lets you start with one of these.' : picks > 1 ? `Take ${picks} with you for the rest of the run.` : rare ? 'An elite reward: rarer relics.' : 'Take one with you for the rest of the run.'}</p>
          <div class="shop-wares">${P.choices.map(card).join('')}</div>
          <div class="row" style="margin-top:12px">
            ${R.rerolls > 0 ? `<button class="btn secondary" id="b-reroll">Reroll (${R.rerolls} left)</button>` : ''}
            ${!keepsake && runFx(R).n('ballBag') > 0 ? `<button class="btn secondary" id="b-bag">${esc(fxName(R, 'ballBag', 'Ball Bag'))} · +${runFx(R).n('ballBag')} balls</button>` : ''}
            ${keepsake ? '' : '<button class="btn secondary" id="b-skip">Skip · +15 coins</button>'}
          </div>
        </div></div>`);
    wireChips();
    const done = () => { R.pending = undefined; save(); mapScreen(); };
    c.ui.querySelectorAll<HTMLElement>('.ware').forEach((el) => el.addEventListener('click', () => confirmPick(el, 'Take it', () => {
      gainRelic(R, el.dataset.id!);
      audio.play('gem', { volume: 0.6, rate: 1.2 });
      if (picks > 1) { P.picks = picks - 1; P.choices = P.choices.filter((x) => x !== el.dataset.id); save(); rewardScreen(); return; }
      done();
    })));
    on('#b-reroll', () => {
      R.rerolls--;
      // co-op: not the relics the friend may choose from after the same level
      const other = co?.p?.ch && co.p.ch.f === R.progress && book.coopRun?.ch?.f === R.progress ? co.p.ch.choices : [];
      P.choices = relicChoices(R, P.choices.length, rare, 2 + R.rerolls * 3, P.picks !== undefined ? LEGEND_CHANCE : SHRINE_LEGEND_CHANCE, other);
      if (co && book.coopRun?.ch?.f === R.progress) book.coopRun.ch = { f: R.progress, choices: [...P.choices] };
      save(); rewardScreen();
    });
    on('#b-bag', () => { const k = runFx(R).n('ballBag'); R.balls += k; R.log.push(`${fxName(R, 'ballBag', 'Ball Bag')}: +${k} balls instead of a relic`); if (picks > 1) { P.picks = picks - 1; save(); rewardScreen(); } else done(); });
    on('#b-skip', () => { R.coins += 15; done(); });
  }

  function shopScreen() {
    const R = run(), S = R.shop!;
    if (co) coopSt('shop');
    // every ware at the run's shop price (Merchant's Coin): the relics and the supplies alike
    const pBalls = supplyPrice(R, BALLS_PRICE), pSeed = supplyPrice(R, SEED_PRICE), pCleanse = supplyPrice(R, CLEANSE_PRICE);
    const items = S.relics.map((id) => {
      const r = relicById(id), p = relicPrice(R, book, r), sold = S.sold.includes(id);
      return `<button class="ware r${r.rarity} ${sold ? 'sold' : ''}" data-id="${id}" ${sold || R.coins < p ? 'disabled' : ''}>
        ${wareInner(id)}
        ${sold ? '<span class="ware-sold">Sold</span>' : price(p, R.coins >= p)}</button>`;
    }).join('');
    const pawn = runFx(R).n('pawn') > 0 && R.relics.length;
    const sellPrice = (id: string) => Math.round(relicPrice(R, book, relicById(id)) * runFx(R).n('pawn') / 100);
    const curse = R.curses.length ? curseById(R.curses[0]) : null;
    h(`<div class="screen wild-screen">
        <div class="panel wild-panel shop-panel">
          <h2>The Wandering Shop</h2>
          ${runBar()}
          <p class="shop-intro">A lantern-lit cart between the roots. Coins only count in this run, so spend them.</p>
          <h3 class="shop-h"><span>Relics</span></h3>
          <div class="shop-wares">${items}</div>
          <h3 class="shop-h"><span>Supplies</span></h3>
          <div class="shop-svcs">
            <button class="svc" id="b-balls" ${R.coins < pBalls ? 'disabled' : ''}><span class="svc-ico"><i class="ico-ball"></i><i class="ico-ball"></i><i class="ico-ball"></i></span><span class="svc-t"><b>+3 balls</b><small>${S.balls ? `Bought ${S.balls}× here` : 'As often as you like'}</small></span>${price(pBalls, R.coins >= pBalls)}</button>
            <button class="svc" id="b-seed" ${S.seed || R.coins < pSeed ? 'disabled' : ''}><span class="svc-ico seed"><img src="${PEG_ART.orange}" alt=""/><svg viewBox="-12 -12 24 24"><path d="M0-11C1.2-3 3-1.2 11 0 3 1.2 1.2 3 0 11-1.2 3-3 1.2-11 0-3-1.2-1.2-3 0-11Z"/></svg></span><span class="svc-t"><b>Seed of Light</b><small>${S.seed ? 'Bought here · it waits in your Skill Tree' : '+1 ✦ to keep, one per shop'}</small></span>${S.seed ? '<span class="price plus">✓</span>' : price(pSeed, R.coins >= pSeed)}</button>
            ${curse ? `<button class="svc" id="b-cleanse" ${R.coins < pCleanse ? 'disabled' : ''}><span class="svc-ico curse">${curse.glyph}</span><span class="svc-t"><b>Cleanse a curse</b><small>${esc(curse.name)} is lifted</small></span>${price(pCleanse, R.coins >= pCleanse)}</button>` : ''}
          </div>
          ${pawn ? `<h3 class="shop-h"><span>Pawnbroker</span></h3><div class="shop-svcs">${R.relics.map((id) => `<button class="svc sell" data-sell="${id}"><span class="svc-ico">${relicById(id).glyph}</span><span class="svc-t"><b>${esc(relicById(id).name)}</b><small>Sell for half its price</small></span><span class="price plus"><img src="${PEG_ART.gold}" alt=""/>+${sellPrice(id)}</span></button>`).join('')}</div>` : ''}
          <div class="shop-foot"><button class="btn primary" id="b-leave">Leave the shop</button></div>
        </div></div>`);
    wireChips();
    c.ui.querySelectorAll<HTMLElement>('.ware:not([disabled])').forEach((el) => el.addEventListener('click', () => confirmPick(el, 'Buy', () => {
      const r = relicById(el.dataset.id!), price = relicPrice(R, book, r);
      if (R.coins < price || S.sold.includes(r.id)) return;
      R.coins -= price; gainRelic(R, r.id); S.sold.push(r.id);
      audio.play('gem', { volume: 0.6 });
      save(); shopScreen();
    })));
    c.ui.querySelectorAll<HTMLElement>('[data-sell]').forEach((el) => el.addEventListener('click', () => confirmPick(el, 'Sell', () => {
      const id = el.dataset.sell!;
      if (!R.relics.includes(id)) return;
      R.coins += sellPrice(id); R.relics = R.relics.filter((x) => x !== id);
      toast(`${relicById(id).name} sold`);
      save(); shopScreen();
    })));
    const buy = (sel: string, act: () => void) => on(sel, () => confirmPick($(sel), 'Buy', act));
    buy('#b-balls', () => { if (R.coins >= pBalls) { R.coins -= pBalls; R.balls += 3; S.balls++; save(); shopScreen(); } });
    buy('#b-seed', () => { if (!S.seed && R.coins >= pSeed) { R.coins -= pSeed; S.seed = true; book.seeds++; R.found = (R.found ?? 0) + 1; audio.play('gem', { volume: 0.6, rate: 0.9 }); toast('+1 Seed of Light, yours to keep'); save(); shopScreen(); } });
    buy('#b-cleanse', () => { if (R.coins >= pCleanse && R.curses.length) { R.coins -= pCleanse; const k = R.curses.shift()!; toast(`${curseById(k).name} is gone`); save(); shopScreen(); } });
    on('#b-leave', () => { R.shop = undefined; save(); mapScreen(); });
  }

  /** The map info: what each peg on the map stands for, in a dialog of its own (the info button on the map). */
  function mapInfo(art: (k: MapNode['kind']) => string) {
    const rows = (['stage', 'elite', 'shop', 'shrine', 'boss'] as const).map((k) => `<div class="info-row"><img src="${art(k)}" alt=""/><div><b>${NODE_INFO[k].name}</b><small>${esc(NODE_INFO[k].desc)}</small></div></div>`).join('');
    infoDialog('Map Info', `<div class="info-rows">${rows}</div>`);
  }

  /** a new curse, unless Ash Charm burns the first one */
  function addCurse(id: string) {
    const R = run();
    if (R.ash) { R.ash = false; toast(`Ash Charm: ${curseById(id).name} fizzles`); return; }
    R.curses.push(id);
  }

  /** The shrine: one thing per visit, rest, wash away a curse, offer balls
   *  or make a pact. Shrine Rite (lift a curse) and Kindred (swap the hero) come on top and do not use up the visit. */
  function shrineScreen(riteDone = false) {
    const R = run(), n = shrineRestBalls(R);
    if (co) coopSt('shop');
    const curse = randomCurse(R, 3);
    const fx = runFx(R), warm = fx.has('warmHands'), kindred = fx.has('heroSwap');
    const rite = !riteDone && fx.has('shrineCleanse') && R.curses.length;
    const balls = '<span class="svc-ico"><i class="ico-ball"></i><i class="ico-ball"></i><i class="ico-ball"></i></span>';
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:640px">
          <h2>The Mossy Shrine</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">Clear water and old stones. Choose one thing, then walk on.</p>
          <div class="shop-svcs shrine-opts">
            <button class="svc" id="b-rest">${balls}<span class="svc-t"><b>Rest · +${n} balls</b><small>${warm ? 'Warm Hands: your next level starts powered up' : 'Drink and catch your breath'}</small></span></button>
            ${R.curses.length ? `<button class="svc" id="b-wash"><span class="svc-ico curse">${curseById(R.curses[0]).glyph}</span><span class="svc-t"><b>Wash away ${esc(curseById(R.curses[0]).name)}</b><small>${esc(curseById(R.curses[0]).desc)}</small></span></button>` : ''}
            <button class="svc" id="b-blood" ${R.balls <= 4 ? 'disabled' : ''}>${balls}<span class="svc-t"><b>Offer 4 balls</b><small>Gain a rare relic</small></span></button>
            ${curse ? `<button class="svc" id="b-pact"><span class="svc-ico curse">${curseById(curse).glyph}</span><span class="svc-t"><b>Accept ${esc(curseById(curse).name)}</b><small>${esc(curseById(curse).desc)} · gain a rare relic and 30 coins</small></span></button>` : ''}
          </div>
          ${rite ? `<h3 class="shop-h"><span>Shrine Rite · free</span></h3><div class="shop-svcs shrine-opts"><button class="svc" id="b-rite"><span class="svc-ico curse">${curseById(R.curses[0]).glyph}</span><span class="svc-t"><b>Lift ${esc(curseById(R.curses[0]).name)}</b><small>Does not use up your visit</small></span></button></div>` : ''}
          ${kindred ? `<h3 class="shop-h"><span>Kindred · swap your hero</span></h3><div class="heroes swap">${HEROES.filter((x) => c.heroUnlocked(x.id)).map((hr) => `<div class="hero-card ${hr.id === R.hero ? 'picked' : ''}" data-id="${hr.id}"><img src="${heroImg(hr)}" alt=""/><div><b>${esc(hr.name)}</b><span class="pw">${esc(hr.powerName)}</span></div></div>`).join('')}</div>` : ''}
          <div class="shop-foot"><button class="btn secondary" id="b-pass">Walk on</button></div>
        </div></div>`);
    wireChips();
    const relic = (salt: number) => { R.pending = { kind: 'relic', choices: relicChoices(R, choiceCount(R), true, salt, SHRINE_LEGEND_CHANCE), rare: true }; save(); rewardScreen(); };
    on('#b-rest', () => { R.balls += n; if (warm) R.warm = true; R.log.push(`Rested at the shrine: +${n} balls${warm ? ', your next level starts powered up' : ''}`); save(); mapScreen(); });
    on('#b-wash', () => { const k = R.curses.shift()!; R.log.push(`${curseById(k).name} washed away`); save(); mapScreen(); });
    on('#b-blood', () => { R.balls -= 4; relic(9); });
    on('#b-pact', () => { if (curse) addCurse(curse); R.coins += 30; relic(11); });
    on('#b-rite', () => { const k = R.curses.shift()!; R.log.push(`Shrine Rite: ${curseById(k).name} lifted`); toast(`${curseById(k).name} lifted`); save(); shrineScreen(true); });
    on('#b-pass', () => mapScreen());
    c.ui.querySelectorAll<HTMLElement>('.heroes.swap .hero-card').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.id!;
      if (id === R.hero) return;
      if (id === R.hero2) R.hero2 = R.hero;
      R.hero = id; save(); toast(`${heroById(id).name} joins the trek`); shrineScreen(riteDone);
    }));
  }


  /** `why`: the run ends because a co-op player has no balls left for a level (shown in a dialog); `out`: it was this player */
  function endRun(won: boolean, abandoned = false, why = '', out = false) {
    // co-op: the co-op run (its last state keeps going to the friend, so they can settle the step too)
    const coop = !!co, R = coop ? coopRunOf(book) : book.run;
    if (!R) return;
    if (coop && co && !abandoned && co.id && book.coopRun?.id === co.id) { co.final = { f: R.progress, i: R.node, ok: [...book.coopRun.ok], out: out || undefined }; co.st = 'over'; co.onP = null; }
    const seeds = seedsFor(R, won), masteryTier = R.mastery ?? -1;
    const nextMasteryTier = masteryTier + 1, wasOpen = nextMasteryTier > 4 || masteryOpen(book, nextMasteryTier);
    book.seeds += seeds;
    book.runs++;
    if (won) book.wins++;
    if (won && (R.mastery ?? -1) >= 0) book.masteryWon = Math.max(book.masteryWon ?? -1, R.mastery!);
    book.bestProgress = Math.max(book.bestProgress, R.progress + 1);
    book.bestScore = Math.max(book.bestScore, R.score);
    noteFound(book);
    if (coop) book.coopRun = undefined;
    else book.run = null;
    save();
    if (abandoned) return;
    const opened = !wasOpen && masteryOpen(book, nextMasteryTier);
    h(`<div class="screen results ${won ? 'win' : 'lose'}">
        ${won ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(R.hero))}" alt=""/></div>
          <div class="ribbon"><span>${won ? 'The Grove Is Safe!' : 'The Run Ends'}</span></div>
          <div class="level-name">Wildwood Run · ${won ? 'Victory' : `Progress ${R.progress + 1}/${R.map.length}`}${masteryTier >= 0 ? ` · ${MASTERY_TIERS[masteryTier].name}` : ''}</div>
          <div class="score-label">Run score</div>
          <div class="big-score done">${fmt(R.score)}</div>
          <div class="daily-stats"><div><b>${R.stages}</b><small>Levels cleared</small></div><div><b>${R.relics.length}</b><small>Relics</small></div><div><b>+${seeds}✦</b><small>Seeds of Light${masteryTier >= 0 ? ` (+${Math.round(MASTERY_TIERS[masteryTier].bonus * 100)}%)` : ''}</small></div>${R.found ? `<div><b>+${R.found}✦</b><small>Found on the way</small></div>` : ''}</div>
          ${opened ? `<div class="run-log">${MASTERY_TIERS[nextMasteryTier].name} · ${MASTERY_TIERS[nextMasteryTier].title} is open in the Mastery row of your Skill Tree: a harder run, more Seeds</div>` : ''}
          <div class="run-bar" style="justify-content:center">${R.relics.map(relicChip).join('')}${R.curses.map(curseChip).join('')}</div>
          ${coop ? `<div class="row"><button class="btn primary" id="b-wcleave">Back to Multiplayer</button></div>`
            : '<div class="row"><button class="btn primary" id="b-wagain">New Run</button><button class="btn secondary" id="b-wmenu">Menu</button></div>'}
        </div></div>`);
    wireChips();
    if (won) audio.play('win', { volume: 0.4 });
    on('#b-wagain', startRun);
    on('#b-wmenu', wildMenu);
    on('#b-wcleave', () => coopLeaveNow());
    if (why) infoDialog('Out of Balls', `<p class="foot" style="text-align:center">${why}</p>`);
  }

  // ======================= Wildwood co-op =======================
  // Two players, each with their own run on one map (the same seed). A Progress step goes on once both have finished
  // it (a shop or shrine counts as won). Lost by both, the run ends for both; so it does when a player has no ball
  // left to start a level. A level both choose (elites and the boss always) is played together: turns on one field, the team's
  // score against a higher target, each with their own balls, and their own relics and skills on their own shots only.

  const masteryTop = () => { let m = -1; for (let i = 0; i < MASTERY_TIERS.length; i++) if (masteryOpen(book, i)) m = i; return m; };
  const pn = () => esc(co?.link.partner || 'Your friend');
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const objOrNull = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
  /** the co-op run of the room's run id (null while it is being set up) */
  const coopHere = () => (co?.id && book.coopRun?.id === co.id ? coopRunOf(book) : null);

  /** The room with the friend is open: say hello and find out whether a saved run goes on. */
  function coopStart(link: CoopLink) {
    coopEnd();
    book = loadWild(me());
    const timer = setInterval(() => { if (co && co.timer === timer) coopSend(); }, 2000);
    co = { link, id: null, hi: null, wrun: null, p: null, st: 'hi', ready: null, nr: null, joint: null, gone: false, timer, onP: null, final: null, setup: false, dec: [] };
    // a saved co-op run this version cannot read (from a newer one) is never replaced: no co-op until the game is updated
    if (book.coopRun !== undefined && book.coopRun !== null && !coopRunOf(book)) {
      clearInterval(timer);
      co.st = 'over';
      coopNote('Wildwood Co-op', '<p class="foot" style="text-align:center">Your saved co-op run comes from a newer version of the game. Reload the game to update it, then open the room again. Your run stays as it is.</p>');
      return;
    }
    coopSend();
    coopNote('Wildwood Co-op', `<p class="lobby-wait">Meeting ${pn()}…</p>`);
  }
  /** The room is closed (main.ts leaves it). */
  function coopEnd() {
    if (!co) return;
    clearInterval(co.timer);
    co = null;
    wmap?.dispose();
  }
  /** A plain screen of the co-op (waiting, a note), with Leave Room under it. */
  function coopNote(title: string, body: string, buttons = '') {
    h(`<div class="screen"><div class="panel wild-panel coop-note" style="max-width:560px">
        <h2>${title}</h2>${body}
        <div class="row" style="margin-top:14px">${buttons}<button class="btn secondary" id="b-wcleave">Leave Room</button></div>
      </div></div>`);
    wireChips();
    on('#b-wcleave', coopLeaveAsk);
  }
  function coopLeaveAsk() {
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><h2>Leave the room?</h2><p class="foot" style="text-align:center">${coopHere() ? `Your co-op run is saved: open a room with ${pn()} again to carry on.` : 'The co-op run has not started yet.'}</p>
      <div class="row"><button class="btn primary wc-ok">Leave Room</button><button class="btn secondary wc-no">Stay</button></div></div>`;
    c.ui.appendChild(box);
    box.querySelector<HTMLElement>('.wc-no')!.addEventListener('click', () => box.remove());
    box.querySelector<HTMLElement>('.wc-ok')!.addEventListener('click', () => { box.remove(); coopLeaveNow(); });
  }
  function coopLeaveNow(msg?: string) {
    const C = co;
    if (!C) return;
    C.link.leave(msg);
  }

  /** This player's state for the friend (sent on every change and every two seconds). */
  function coopSend() {
    const C = co;
    if (!C) return;
    if (!C.id) { C.link.send({ t: 'whi', has: coopRunOf(book) ? book.coopRun!.id : null, mo: masteryTop() }); return; }
    if (C.final) { C.link.send({ t: 'wst', id: C.id, ...C.final, st: 'over', ok: C.final.ok }); return; }
    const R = coopHere(), K = R ? book.coopRun! : null;
    C.link.send({ t: 'wst', id: C.id, f: R ? R.progress : -2, i: R ? R.node : -1, ok: K?.ok ?? [], st: C.st, hero: R?.hero, balls: R?.balls, ready: C.ready, ch: K?.ch ?? null, dec: C.dec[C.dec.length - 1] ?? null });
  }
  const coopSt = (st: string) => { if (co) { co.st = st; co.onP = null; coopSend(); } };

  function coopMsg(m: NetMsg) {
    const C = co;
    if (!C || (C.st === 'over' && !C.id)) return;
    if (m.t === 'whi') {
      C.hi = { has: typeof m.has === 'string' ? m.has : null, mo: num(m.mo, -1) };
      if (C.link.host) { if (C.wrun) C.link.send(C.wrun); else if (!C.setup) hostDecide(); }
    } else if (m.t === 'wrun') { if (!C.link.host) guestRun(m); }
    else if (m.t === 'wst') coopStatus(m);
    else if (m.t === 'wgo') { if (!C.link.host) jointGo(m as unknown as CoopGo); }
    else if (m.t === 'wno') jointAbort(String(m.rid));
  }

  /** Host: the same saved run on both sides goes on; anything else starts a new run. */
  function hostDecide() {
    const C = co!, mine = coopRunOf(book) ? book.coopRun!.id : null;
    C.setup = true;
    if (mine && C.hi?.has === mine) { const m = { t: 'wrun', id: mine, cont: true }; C.wrun = m; C.link.send(m); enterRun(m); return; }
    coopSetup(-1);
  }
  /** Host: a new co-op run, at a mastery tier both players have opened. */
  function coopSetup(masteryTier: number) {
    const C = co!, top = Math.min(masteryTop(), C.hi?.mo ?? -1), old = coopRunOf(book);
    const masteryTiers = [-1, ...MASTERY_TIERS.map((_, i) => i).filter((i) => i <= top)];
    coopNote('Wildwood Co-op', `${masteryTiers.length > 1 ? `<h3 class="shop-h"><span>Mastery</span></h3><div class="row coop-mastery">${masteryTiers.map((i) => `<button class="btn small ${i === masteryTier ? 'primary' : 'secondary'}" data-m="${i}">${i < 0 ? 'Off' : `${MASTERY_TIERS[i].name} · ${esc(MASTERY_TIERS[i].title)}`}</button>`).join('')}</div>` : ''}
      ${old ? `<div class="run-log">Your saved co-op run${book.coopRun!.partner ? ` with ${esc(book.coopRun!.partner)}` : ''} (Progress ${Math.max(1, old.progress + 1)}) ends when this one starts. Its Seeds of Light are yours.</div>` : ''}
      ${C.hi?.has ? `<div class="run-log">${pn()} has another saved co-op run; it ends for them when they join this one.</div>` : ''}`,
      '<button class="btn primary" id="b-wcgo">Start the Run</button>');
    c.ui.querySelectorAll<HTMLElement>('.coop-mastery .btn').forEach((b) => b.addEventListener('click', () => coopSetup(+b.dataset.m!)));
    on('#b-wcgo', () => {
      const b = $('#b-wcgo');
      if (old && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Sure? Your old co-op run ends'; return; }
      if (!co || co.gone) return;
      const m = { t: 'wrun', id: Math.random().toString(36).slice(2, 12), cont: false, seed: runSeed(), mastery: masteryTier };
      co.wrun = m;
      co.link.send(m);
      enterRun(m);
    });
  }
  /** Guest: the host's run (a saved one going on, or a new one). */
  function guestRun(m: NetMsg) {
    const C = co!, id = String(m.id);
    if (C.id === id || C.setup) return;
    if (m.cont) {
      if (coopRunOf(book) && book.coopRun!.id === id) { C.setup = true; enterRun(m); }
      return;
    }
    C.setup = true;
    const old = coopRunOf(book);
    if (!old) { enterRun(m); return; }
    coopNote('Wildwood Co-op', `<p class="foot" style="text-align:center">${pn()} starts a new co-op run.</p>
      <div class="run-log">Your saved co-op run${book.coopRun!.partner ? ` with ${esc(book.coopRun!.partner)}` : ''} (Progress ${Math.max(1, old.progress + 1)}) ends if you join. Its Seeds of Light are yours.</div>`,
      '<button class="btn primary" id="b-wcjoin">Join the new run</button>');
    on('#b-wcjoin', () => { if (co === C && !C.gone) enterRun(m); });
  }
  /** Both: into the run, a saved one (to where it stands) or a new one (Skill Tree, then the hero). */
  function enterRun(m: NetMsg) {
    const C = co!, id = String(m.id);
    if (m.cont) { C.id = id; coopSend(); resumeRun(); return; }
    // another saved co-op run ends first (its Seeds of Light are counted, nothing else is lost)
    if (coopRunOf(book) && book.coopRun!.id !== id) endRun(false, true);
    C.id = id;
    C.nr = { seed: Math.abs(Math.floor(num(m.seed, 1))) % 1e9, mastery: Math.max(-1, Math.min(num(m.mastery, -1), masteryTop())) };
    coopSt('setup');
    treeFrom = 'coop';
    wildTree();
  }

  /** The friend's state: their step, their results so far, and whether they wait at a level to play it together. */
  function coopStatus(m: NetMsg) {
    const C = co!;
    if (!C.id || m.id !== C.id) return;
    const ok = Array.isArray(m.ok) ? m.ok.map((x) => x === true) : [];
    const rd = objOrNull(m.ready), ch = objOrNull(m.ch);
    C.p = {
      f: num(m.f, -2), i: num(m.i, -1), ok, done: ok.length - 1, st: String(m.st ?? ''),
      hero: typeof m.hero === 'string' && HEROES.some((x) => x.id === m.hero) ? m.hero : undefined, balls: num(m.balls, 0),
      ready: rd && typeof rd.hero === 'string' && HEROES.some((x) => x.id === rd.hero) ? { f: num(rd.f, -9), i: num(rd.i, -9), hero: rd.hero, balls: Math.max(1, num(rd.balls, 1)), mods: objOrNull(rd.mods) ?? {}, target: num(rd.target, 0), inv: typeof rd.inv === 'string' ? rd.inv.slice(0, 16) : undefined, help: rd.help === true } : null,
      ch: ch ? { f: num(ch.f, -9), choices: strs(ch.choices) } : null, dec: typeof m.dec === 'string' ? m.dec.slice(0, 16) : null, out: m.out === true,
    };
    coopTick();
  }
  function coopTick() {
    const C = co, R = coopHere();
    if (!C || !C.p || !R) return;
    // the friend's relics after a level played together are known: this player's choice is drawn without them
    const P = R.pending;
    if (P?.kind === 'relic' && P.hold && C.p.ch && C.p.ch.f === R.progress) {
      P.choices = relicChoices(R, choiceCount(R) + (P.picks ?? 1) - 1, P.rare, 1, LEGEND_CHANCE, C.p.ch.choices);
      P.hold = false;
      book.coopRun!.ch = { f: R.progress, choices: [...P.choices] };
      save();
      if (C.st === 'reward') { rewardScreen(); return; }
    }
    // the friend had no balls left for a level: the run is over for both (in a level, shop or shrine: once back on the map)
    if (C.p.out && ['map', 'choose', 'invited', 'wait', 'balls'].includes(C.st)) { document.querySelector('.wconfirm')?.remove(); friendOut(); return; }
    if (C.st === 'map' && coopResolve()) return;
    hostJoint();
    // the friend invites this player to their stop (only on the map, or while choosing how to play a stop)
    const inv = C.p.st === 'wait' ? C.p.ready : null;
    if (inv?.inv && !inv.help && (C.st === 'map' || C.st === 'choose') && !C.dec.includes(inv.inv) && joinable(mine(), inv.f, inv.i)) { invited(inv); return; }
    C.onP?.();
  }
  /** A Progress step both have finished: lost by both ends the run (so does the friend having no balls left for a
   *  level). True: the run ended. */
  function coopResolve() {
    const C = co!, R = run(), ok = book.coopRun!.ok, f = R.progress;
    if (C.p?.out) { friendOut(); return true; }
    if (f < 0 || ok.length - 1 < f || !C.p || C.p.done < f) return false;
    if (!ok[f] && !C.p.ok[f]) { endRun(false); return true; }
    return false;
  }
  /** the co-op run in which this player helped the friend to a won level and has no ball left (this session) */
  let helpedOut: string | null = null;
  /** Co-op, through a step without a ball left: 3 balls for twice the shop's price, or for a random relic of this
   *  player's; with neither, the run ends for both. */
  function outOfBalls() {
    const C = co!, R = run(), cost = supplyPrice(R, BALLS_PRICE) * 2, buy = R.coins >= cost, trade = R.relics.length > 0;
    C.st = 'balls';
    coopSend();
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><h2>Out of Balls</h2>
      <div class="row ob-row">${buy ? `<button class="btn primary" id="b-obbuy">+3 balls ${price(cost)}</button>` : ''}
      ${trade ? `<button class="btn ${buy ? 'secondary' : 'primary'}" id="b-obtrade">+3 balls for a random relic</button>` : ''}
      ${buy || trade ? '' : '<button class="btn primary" id="b-obend">End the Run</button>'}</div></div>`;
    c.ui.appendChild(box);
    const done = (msg: string) => { R.balls += 3; helpedOut = null; save(); box.remove(); toast(msg); mapScreen(); };
    on('#b-obbuy', () => { if (co !== C || R.coins < cost) return; R.coins -= cost; done('+3 balls'); });
    on('#b-obtrade', () => {
      if (co !== C || !R.relics.length) return;
      const id = R.relics[Math.floor(Math.random() * R.relics.length)];
      R.relics = R.relics.filter((x) => x !== id);
      done(`${relicById(id).name} traded for 3 balls`);
    });
    on('#b-obend', () => { box.remove(); endRun(false, false, '', true); });
  }
  /** Every player needs at least 1 ball to start a level: without one, the co-op run ends for both. */
  const meOut = () => endRun(false, false, `You have no balls left for this level. The run ends for you and ${pn()}.`, true);
  const friendOut = () => endRun(false, false, `${pn()} has no balls left for their next level. The run ends for both of you.`);
  /** This player's outcome of the Progress step they are on. */
  function markStep(won: boolean) {
    const R = run(), ok = book.coopRun!.ok;
    while (ok.length < R.progress) ok.push(true);
    ok[R.progress] = won;
    ok.length = R.progress + 1;
  }
  /** On the map: why the next step cannot be taken yet (null: it can). */
  const coopBlock = (): string | null => {
    const C = co;
    if (!C) return null;
    if (C.gone) return `${pn()} has left the room. Your co-op run is saved.`;
    if (!C.p) return `Waiting for ${pn()}…`;
    if (C.p.done < run().progress) return `Waiting for ${pn()} to finish Progress ${run().progress + 1}.`;
    return null;
  };
  const COOP_ST: Record<string, string> = { map: 'on the map', wait: 'waiting to play together', play: 'playing a level', joint: 'playing with you', shop: 'at a shop or shrine', reward: 'choosing a relic', over: 'the run is over', setup: 'choosing skills and a hero', result: 'looking at the results', choose: 'choosing how to play a level', invited: 'answering your invitation', balls: 'out of balls' };
  /** One line on where the friend is. */
  const partnerLine = () => {
    const C = co!, p = C.p, R = run();
    if (C.gone) return `${pn()} has left the room.`;
    if (!p || p.f < -1) return `${pn()} is ${p?.st === 'setup' || C.st === 'setup' ? 'choosing skills and a hero' : 'getting ready'}…`;
    const node = p.f >= 0 ? R.map[p.f]?.[p.i] : null;
    const where = node ? nodeName(node) : 'the camp';
    return `${pn()}${p.hero ? ` · ${esc(heroById(p.hero).name)}` : ''} · Progress ${Math.max(1, p.f + 1)} · ${esc(where)} · ${COOP_ST[p.st] ?? 'on the way'} · ${p.balls} balls${C.link.away() ? ' · connection dropped' : ''}`;
  };

  /** Where a player stands in the run, for who can play a stop together. */
  interface Spot { f: number; i: number; done: number; balls: number }
  const mine = (): Spot => { const R = run(); return { f: R.progress, i: R.node, done: book.coopRun!.ok.length - 1, balls: R.balls }; };
  const theirs = (): Spot | null => { const p = co?.p; return p && p.f >= -1 ? { f: p.f, i: p.i, done: p.done, balls: p.balls } : null; };
  /** Can this player play stop (f, i) of the shared map? 'join': it is their stop too (they stand on it, or their
   *  trail leads there on this step); 'help': they are through this step already and lend a hand with their balls;
   *  null: not now. */
  function joinable(a: Spot | null, f: number, i: number): 'join' | 'help' | null {
    if (!a || a.balls < 1) return null;
    if (a.done >= f) return 'help';
    if (a.f === f) return a.i === i ? 'join' : null;
    if (a.f !== f - 1 || a.done < f - 1) return null;
    const next = f === 0 ? run().map[0].map((_, k) => k) : run().map[f - 1]?.[a.i]?.next ?? [];
    return next.includes(i) ? 'join' : null;
  }
  /** the friend is free to answer an invitation: on the map or choosing how to play a stop, not in a level, shop or shrine */
  const partnerFree = () => !!co && !co.gone && !!co.p && ['map', 'choose', 'invited'].includes(co.p.st);
  const sameStop = (rd: CoopReady | null | undefined, f: number, i: number) => !!rd && rd.f === f && rd.i === i;

  /** A level reached on the map (or tried again): alone, or with the friend after an invitation. Elites and the boss
   *  are played together whenever the friend can. */
  function coopEnter(n: MapNode) {
    const C = co!, R = run(), f = R.progress, i = R.node;
    if (R.balls < 1) { meOut(); return; }
    R.playing = true;
    save();
    const must = n.kind === 'elite' || n.kind === 'boss';
    // the friend waits here already (they invited this player, or they try this stop again too): together
    if (C.p?.st === 'wait' && sameStop(C.p.ready, f, i) && !C.p.ready!.help) { jointWait(n); return; }
    if (C.gone) { if (must) jointWait(n); else playNode(n); return; }
    coopSt('choose');
    let shown = '';
    const draw = () => {
      if (co !== C || C.st !== 'choose') return;
      if (C.p?.st === 'wait' && sameStop(C.p.ready, f, i) && !C.p.ready!.help) { jointWait(n); return; }
      const can = joinable(theirs(), f, i), free = !!can && partnerFree();
      const html = `<div class="run-log coop-line">${partnerLine()}</div>`;
      const btns = `<button class="btn primary" id="b-wcinv" ${free ? '' : 'disabled'}>Invite ${pn()}</button>${must ? '' : '<button class="btn secondary" id="b-wcalone">Play alone</button>'}`;
      if (html + btns === shown && c.ui.querySelector('.coop-note')) return;
      shown = html + btns;
      coopNote(n.kind === 'boss' ? esc(bossName(n)) : esc(levelById(n.stage).name), html, btns);
      on('#b-wcinv', () => jointWait(n, true));
      on('#b-wcalone', () => playNode(n));
    };
    draw();
    C.onP = draw;
  }
  /** Waiting at a level to play it together (the host starts it once both wait there). `invite`: this player
   *  invited the friend; a decline brings back the choice. `help`: this player answered the friend's invitation
   *  to a step they are through already. */
  function jointWait(n: MapNode, invite = false, help?: CoopReady) {
    const C = co!, R = run(), bark = n.kind === 'elite' && again !== `${R.progress}:${R.node}` ? runFx(R).n('eliteBalls') : 0;
    const f = help ? help.f : R.progress, i = help ? help.i : R.node;
    const inv = invite ? Math.random().toString(36).slice(2, 10) : undefined;
    C.ready = { f, i, hero: R.hero, balls: Math.max(1, R.balls + (help ? 0 : bark)), mods: runMods(R, n), target: n.target ? levelTarget(R, n) : 0, inv, help: help ? true : undefined };
    coopSt('wait');
    let shown = '';
    const back = () => { if (co !== C) return; C.ready = null; if (help) mapScreen(); else coopEnter(n); };
    const draw = () => {
      if (co !== C || C.st !== 'wait') return;
      const p = C.p;
      if (inv && p?.dec === inv) { toast(`${C.link.partner || 'Your friend'} declined`); back(); return; }
      // the invitation is answered by coming here; the friend went off to something else (or invites to another
      // stop themselves: the host's invitation stands, the guest's gives way)
      const away = p && !C.gone && !['map', 'choose', 'invited', 'wait'].includes(p.st);
      const other = p?.st === 'wait' && !sameStop(p.ready, f, i) && !C.link.host;
      if (!help && (away || other)) { back(); return; }
      if (help && (!p || p.st !== 'wait' || !sameStop(p.ready, f, i))) { back(); return; }
      const html = `<div class="run-log coop-line">${partnerLine()}</div>`;
      if (html === shown && c.ui.querySelector('.coop-note')) return;
      shown = html;
      const title = n.kind === 'boss' ? esc(bossName(n)) : esc(levelById(n.stage).name);
      coopNote(title, html, C.gone ? '' : `<button class="btn secondary" id="b-wccancel">${help ? 'Back' : 'Cancel'}</button>`);
      on('#b-wccancel', back);
    };
    draw();
    C.onP = draw;
    hostJoint();
  }
  /** The friend invites this player to their stop: join (going there, or lending a hand on a step already
   *  done) or decline. */
  function invited(inv: CoopReady) {
    const C = co!, R = run(), n = R.map[inv.f]?.[inv.i], how = joinable(mine(), inv.f, inv.i);
    if (!n || !how || !inv.inv) return;
    const was = C.st === 'choose' && R.progress >= 0 ? R.map[R.progress][R.node] : null;
    // already choosing how to play this very stop: straight in
    if (was && how === 'join' && R.progress === inv.f && R.node === inv.i) { jointWait(n); return; }
    coopSt('invited');
    const back = () => { if (co !== C) return; if (was) coopEnter(was); else mapScreen(); };
    coopNote(n.kind === 'boss' ? esc(bossName(n)) : esc(levelById(n.stage).name), `<div class="run-log">${esc(C.link.partner || 'Your friend')} invites you · Progress ${inv.f + 1}</div>`,
      '<button class="btn primary" id="b-wcyes">Join</button><button class="btn secondary" id="b-wcdec">Decline</button>');
    on('#b-wcyes', () => {
      if (co !== C || !C.p || C.p.st !== 'wait' || C.p.ready?.inv !== inv.inv) { back(); return; }
      if (how === 'help') { jointWait(n, false, inv); return; }
      if (R.balls < 1) { meOut(); return; }
      if (R.progress !== inv.f || R.node !== inv.i) { R.progress = inv.f; R.node = inv.i; R.path = [...(R.path ?? []).slice(0, inv.f), inv.i]; }
      R.playing = true;
      save();
      jointWait(n);
    });
    on('#b-wcdec', () => { C.dec = [...C.dec.slice(-9), inv.inv!]; back(); });
    // the invitation is taken back: back to where this player was
    C.onP = () => { if (co === C && C.st === 'invited' && !(C.p?.st === 'wait' && C.p.ready?.inv === inv.inv)) back(); };
  }
  /** Host: both wait at the same level, so it begins: one field (the level as it is, the run's mastery tier), each
   *  player's own balls and shot rules, and a target 1.6 times their average. */
  function hostJoint() {
    const C = co;
    if (!C || !C.link.host || C.st !== 'wait' || !C.ready || !C.p?.ready || C.p.st !== 'wait' || C.gone) return;
    const a = C.ready, b = C.p.ready;
    if (a.f !== b.f || a.i !== b.i) return;
    const R = run(), n = R.map[a.f]?.[a.i];
    if (!n) return;
    const bare: RunState = { ...R, relics: [], curses: [], skills: [], warm: false, hero2: undefined };
    const field = runMods(bare, n);
    const target = a.target || b.target ? Math.round(((a.target + b.target) * 0.8) / 500) * 500 : 0;
    field.target = target;
    const g: CoopGo = { rid: Math.random().toString(36).slice(2, 10), f: a.f, i: a.i, heroes: [a.hero, b.hero], balls: [a.balls, b.balls], mods: [a.mods, b.mods], field, target };
    C.link.send({ t: 'wgo', ...g });
    jointGo(g);
  }
  /** A level played together starts (on the host's word). */
  function jointGo(g: CoopGo) {
    const C = co!, R = run();
    const help = !!C.ready?.help;
    if (C.st !== 'wait' || !C.ready || C.ready.f !== g.f || C.ready.i !== g.i || (!help && (R.progress !== g.f || R.node !== g.i))
      || !Array.isArray(g.heroes) || !Array.isArray(g.balls) || !Array.isArray(g.mods) || !objOrNull(g.field)) {
      C.link.send({ t: 'wno', rid: g.rid });
      return;
    }
    C.joint = g; C.ready = null;
    coopSt('joint');
    // lending a hand on a step already done: this player's own stop stays as it is
    if (!help) { R.playing = true; save(); }
    const n = R.map[g.f][g.i], L = levelById(n.stage), me = C.link.host ? 0 : 1, boss = n.kind === 'boss';
    const seed = (R.seed + g.f * 7919 + g.i * 104729) % 1e9;
    const names: [string, string] = me === 0 ? ['You', C.link.partner || 'Friend'] : [C.link.partner || 'Friend', 'You'];
    const extra: LevelExtras = {
      seed, mods: g.field, carry: true, relics: relicChips(R),
      label: boss ? 'Wildwood Co-op · Boss' : `Wildwood Co-op · Progress ${g.f + 1}/${R.map.length}${n.kind === 'elite' ? ' · Elite' : ''}`,
      intro: boss ? [L.name, `Defeat ${bossName(n)} together!`] : [n.kind === 'elite' ? 'Elite Level · Together' : 'Together', `Reach ${fmt(g.target)} points as a team`],
    };
    c.startExtraLevel(L, g.heroes[0], 'wild', extra, (r) => (help ? helpEnd(n, g, r) : jointEnd(n, g, r)), {
      exit: () => coopLeaveNow(),
      duel: { heroes: [g.heroes[0], g.heroes[1]], names, first: 0, round: 1, online: { link: C.link.duel(g.rid), me, seed }, coop: { balls: [g.balls[0], g.balls[1]], mods: [g.mods[0], g.mods[1]] } },
    });
  }
  /** Host: the friend could not start the level after all (they had just gone alone): back to the stop. */
  function jointAbort(rid: string) {
    const C = co;
    if (!C || C.joint?.rid !== rid || C.st !== 'joint') return;
    c.leaveLevel();
    C.joint = null;
    const R = run();
    if (R.progress >= 0 && book.coopRun!.ok.length - 1 < R.progress) coopEnter(R.map[R.progress][R.node]);
    else mapScreen();
  }
  /** A level played together is over: each player takes their own score, balls, coins and stats from it. */
  function jointEnd(n: MapNode, g: CoopGo, r: GameResult) {
    const C = co;
    if (!C) return;
    const me = C.link.host ? 0 : 1, side = r.duel?.[me];
    const team = (r.duel ?? []).reduce((a, s) => a + s.score, 0);
    const own: GameResult = { ...r, score: side?.score ?? 0, balls: side?.balls ?? 0, coins: side?.coins ?? 0, stats: side?.stats ?? r.stats };
    C.joint = null;
    c.record('wild', run().hero, own);
    levelEnd(n, own, Promise.resolve(null), { target: g.target, team });
  }
  /** A level this player helped the friend with (a step they were through already): they keep the balls left and
   *  the coins from gold pegs; nothing else of their run changes. */
  function helpEnd(n: MapNode, g: CoopGo, r: GameResult) {
    const C = co;
    if (!C) return;
    const me = C.link.host ? 0 : 1, side = r.duel?.[me], R = run();
    const team = (r.duel ?? []).reduce((a, s) => a + s.score, 0);
    C.joint = null;
    c.record('wild', R.hero, { ...r, score: side?.score ?? 0, balls: side?.balls ?? 0, coins: side?.coins ?? 0, stats: side?.stats ?? r.stats });
    R.balls = Math.max(0, side?.balls ?? 0);
    R.coins += side?.coins ?? 0;
    helpedOut = r.won && R.balls < 1 ? book.coopRun!.id : null;
    save();
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(R.hero))}" alt=""/></div>
          <div class="ribbon"><span>${r.won ? 'Level Cleared!' : 'Target Missed'}</span></div>
          <div class="level-name">${esc(levelById(n.stage).name)} · Progress ${g.f + 1}/${R.map.length}</div>
          <div class="score-label">Your score</div>
          <div class="big-score done">${fmt(side?.score ?? 0)}</div>
          ${g.target ? `<div class="result-line">Team ${fmt(team)} of ${fmt(g.target)} · ${r.won ? 'reached ✦' : 'missed'}</div>` : ''}
          <div class="daily-stats"><div><b>${R.balls}</b><small>Balls left</small></div><div><b>${R.coins}</b><small>Coins</small></div><div><b>${side?.coins ?? 0}</b><small>From gold</small></div></div>
          <div class="row"><button class="btn primary" id="b-wnext">Continue</button></div>
        </div></div>`);
    coopSt('result');
    on('#b-wnext', () => { c.leaveLevel(); resumeRun(); });
  }
  /** The friend has left the room: a level played together stops; anything else is saved and waits. */
  function coopGone() {
    const C = co;
    if (!C) return;
    C.gone = true;
    if (C.st === 'joint') c.leaveLevel();
    if (['joint', 'wait', 'choose', 'hi', 'setup', 'over'].includes(C.st) || !coopHere()) {
      if (C.st === 'over') { toast(`${C.link.partner || 'Your friend'} left the room`); return; }
      coopNote('Wildwood Co-op', `<p class="foot" style="text-align:center">${pn()} has left the room.${coopHere() ? ` Your co-op run is saved: open a room with ${pn()} again to carry on.` : ''}</p>`);
      return;
    }
    toast(`${C.link.partner || 'Your friend'} left the room. Your co-op run is saved.`);
    C.onP?.();
  }

  /** where the Skill Tree was opened: before a new run ('start'), on the map during one ('run'), or before a co-op run */
  let treeFrom: 'start' | 'run' | 'coop' = 'start';

  function wildTree(sel = 'heart', lit: string | null = null) {
    book = loadWild(me());
    const fromRun = treeFrom === 'run' && !!(co ? coopHere() : book.run);
    const coopNew = treeFrom === 'coop' && !!co?.nr;
    const state = (id: string): TreeState => {
      const n = TREE[id];
      if (n.root) return 'own';
      const s = skillById(id)!;
      return hasSkill(book, id) ? 'own' : skillOpen(book, s) ? 'avail' : 'locked';
    };
    const masteryTier = coopNew ? co!.nr!.mastery : book.mastery ?? -1, msel = sel.startsWith('mastery') ? +sel.slice(7) : -1;
    if (msel < 0 && !TREE[sel]) sel = 'heart';
    const lit0 = SKILLS.filter((s) => hasSkill(book, s.id)).length;
    h(`<div class="screen wild-screen">
        ${c.backBtn()}
        <div class="panel wild-tree2">
          <h2>Skill Tree</h2>
          <div class="wt-top">
            <div class="wt-seeds"><span>✦</span><b>${book.seeds}</b><small>Seeds of Light</small></div>
            <div class="wt-stat"><b>${lit0} / ${SKILLS.length}</b><small>pegs lit</small></div>
            ${fromRun ? '' : '<button class="btn primary" id="b-wgo">Choose your hero</button>'}
          </div>
          <p class="foot wt-hint">${coopNew ? `A co-op run with ${pn()}: light your skills, then choose your hero. Your skills and relics count on your own shots only.` : fromRun ? 'Skills marked “at once” work in this run straight away; the others count from your next run on.' : 'Light your skills before you set out: they work from the first level on.'}</p>
          <div class="wt-mastery">
            <div class="wt-mhead"><b>Mastery</b><small>${masteryTier >= 0 ? `${MASTERY_TIERS[masteryTier].name} · ${esc(MASTERY_TIERS[masteryTier].title)}` : 'Off · normal runs'}</small></div>
            <div class="wt-mrow" style="--fill:${masteryTier < 0 ? 0 : masteryTier / 4}">
              ${MASTERY_TIERS.map((T, i) => {
                const open = masteryOpen(book, i), cls = [open ? 'open' : 'locked', masteryTier >= i ? 'on' : '', masteryTier === i ? 'cur' : '', msel === i ? 'sel' : ''].join(' ');
                return `<button class="wt-m ${cls}" data-m="${i}" aria-label="${T.name} · ${esc(T.title)}${open ? '' : ' (locked)'}"><span class="gem"><img src="${PEG_ART.red}" alt=""/><i>${['I', 'II', 'III', 'IV', 'V'][i]}</i>${open ? '' : `<img class="lk" src="${import.meta.env.BASE_URL}ui/lock.webp" alt=""/>`}</span><small>${esc(T.title)}</small></button>`;
              }).join('')}
            </div>
          </div>
          <div class="wt-layout">
            <div class="wt-box"><div class="wt-scroll" id="wt-scroll"><svg class="wt-svg" role="img" aria-label="Skill tree"></svg></div>${infoBtn('b-wthelp', 'About the Skill Tree')}</div>
            <div class="wm-side"><div class="wm-card" id="wt-info"></div></div>
          </div>
          <div class="foot">Seeds of Light come from every Wildwood Run, more the further you get and the higher your mastery.</div>
        </div></div>`);
    on('#b-back', fromRun ? leaveTree : coopNew ? coopLeaveAsk : wildMenu);
    on('#b-wgo', () => wildHeroPick());
    // the branches and how the tree works: in a dialog behind the info button on the tree
    on('#b-wthelp', () => infoDialog('Skill Tree', `<div class="info-rows">${BRANCHES.map((b) => `<div class="info-row"><img src="${PEG_ART[b.peg]}" alt=""/><div><b style="color:${b.hex}">${b.name}</b><small>${b.theme}</small></div></div>`).join('')}
      <div class="info-row"><img src="${PEG_ART.red}" alt=""/><div><b style="color:#ff6a5a">Mastery</b><small>The red row above the tree: optional harder runs for more Seeds</small></div></div></div>
      <p class="ib-text">Every skill is a peg: light it with Seeds of Light to grow the tree. A bright peg in a golden ring can be lit now; a dark peg with a padlock needs the skill below it first. Skills only work in the Wildwood.</p>`));
    const svg = c.ui.querySelector<SVGSVGElement>('.wt-svg')!;
    drawTree(svg, { state, sel, onSelect: (id) => wildTree(id) }, lit);
    c.ui.querySelectorAll<HTMLElement>('.wt-m').forEach((b) => { b.onclick = () => wildTree('mastery' + b.dataset.m); });
    const box = $('#wt-scroll');
    const keep = wtScroll;
    requestAnimationFrame(() => { box.scrollLeft = keep ?? (box.scrollWidth - box.clientWidth) / 2; });
    box.addEventListener('scroll', () => { wtScroll = box.scrollLeft; });
    // the card for the chosen peg
    const card = $('#wt-info');
    if (msel >= 0) {
      const T = MASTERY_TIERS[msel], open = masteryOpen(book, msel);
      card.innerHTML = `<div class="wm-head"><img src="${PEG_ART.red}" alt="" style="${open ? '' : 'opacity:.55'}"/><div><div class="kick">${T.name}</div><h3>${T.title}</h3></div></div><p>${esc(T.desc)}</p>
        <div class="wm-rows"><div><span>Seeds of Light</span><b>+${Math.round(T.bonus * 100)}%</b></div><div><span>Includes</span><span>Every mastery tier below it</span></div><div><span>Opens</span><span>${msel === 0 ? 'Defeat a boss once' : `Win a run on ${MASTERY_TIERS[msel - 1].name}`}</span></div></div>`;
      if (coopNew) card.insertAdjacentHTML('beforeend', `<p class="foot" style="text-align:left;margin-top:8px">${pn() === 'Your friend' ? 'The host' : co!.link.host ? 'You' : pn()} chose the mastery tier of this co-op run.</p>`);
      else if (open) {
        const b = document.createElement('button'); b.className = 'btn'; b.textContent = masteryTier === msel ? 'Turn mastery off' : `Run on ${T.name}`;
        b.onclick = () => { book.mastery = masteryTier === msel ? -1 : msel; save(); wildTree(sel); }; card.appendChild(b);
        card.insertAdjacentHTML('beforeend', `<p class="foot" style="text-align:left;margin-top:8px">${fromRun ? 'The mastery tier counts from your next new run on.' : 'The mastery tier counts for the run you are about to start.'}</p>`);
      }
      return;
    }
    const n = TREE[sel], st = state(sel);
    if (n.root) {
      card.innerHTML = `<div class="wm-head"><img src="${PEG_ART.orange}" alt=""/><div><div class="kick">Root</div><h3>Heartwood</h3></div></div><p>The seed of the tree. You start with 7 Seeds of Light, enough for two first skills; every Wildwood Run brings more. Light the pegs above with them. Tap any peg to see what it does.</p>`;
    } else {
      const s = skillById(sel)!, br = BRANCHES[s.branch];
      const needs = s.needs.map((x) => skillById(x)!.name);
      card.innerHTML = `<div class="wm-head"><img src="${PEG_ART[br.peg]}" alt="" style="${st === 'locked' ? 'opacity:.55' : ''}"/><div><div class="kick">${br.name}</div><h3>${esc(s.name)}</h3></div></div><p>${esc(s.desc)}</p>
        <div class="wm-rows"><div><span>Cost</span><b>${s.cost} ✦</b></div>${needs.length ? `<div><span>Needs</span><span style="text-align:right">${needs.map(esc).join(s.any ? ' or ' : ' + ')}</span></div>` : ''}<div><span>Status</span><span>${st === 'own' ? 'Lit' : st === 'avail' ? 'Ready' : 'Locked'}</span></div>${fromRun && st !== 'own' ? `<div><span>Lit now</span><span>${skillNow(s.id) ? 'Works at once' : 'From your next run'}</span></div>` : ''}</div>`;
      if (st !== 'own') {
        const b = document.createElement('button'); b.className = 'btn'; b.textContent = `Light it · ${s.cost} ✦`;
        b.disabled = !canBuySkill(book, s);
        b.onclick = () => {
          if (!canBuySkill(book, s)) return;
          book.seeds -= s.cost; book.tree.push(s.id);
          if (fromRun) litOnTheWay(run(), s.id);
          audio.play('gem', { volume: 0.6, rate: 1.1 });
          save(); wildTree(sel, sel);
        };
        card.appendChild(b);
        if (st === 'avail' && book.seeds < s.cost) card.insertAdjacentHTML('beforeend', `<p class="foot" style="text-align:left;margin-top:8px">${s.cost - book.seeds} more Seeds of Light needed.</p>`);
      }
    }
  }
  let wtScroll: number | null = null;

  return { replaysScreen, openReplayLink, recorder, finishRecording, replayRowHTML, wireReplayRow, dailyScreen, wildMenu, coopStart, coopMsg, coopGone, coopEnd };
}

const MODE_NAMES: Record<ReplayMode, string> = { herotrail: 'Hero Trail', quick: 'Quick Play', challenge: 'Challenge', endless: 'Endless', daily: 'Daily', wild: 'Wildwood', duel: 'Duel', coop: 'Co-op' };
export type ExtraModes = ReturnType<typeof createExtraModes>;
export type { Replay, ReplayHeader };
