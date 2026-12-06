// The next chapter's screens: ghost replays, the daily challenge and the Wildwood Run.
// main.ts hands in its helpers (Ctx); these screens start stages through it.

import type { Renderer } from './render/Renderer';
import type { GameResult, StageExtras } from './GameView';
import type { LevelDef } from './levels';
import type { SaveSlot } from './storage';
import type { Challenge } from './progress';
import { challengeById } from './progress';
import { levelById } from './bosses';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import { modDiff, mods } from './game/mods';
import { BUILD } from './version';
import {
  ReplayRecorder, ReplayPlayer, keepReplay, saveReplay, deleteReplay, getReplay, listReplays, unpackReplay, importReplay, replayLink,
  type Replay, type ReplayHeader, type ReplayMode, type StoredReplay,
} from './replay';
import { dailyFor, dailyRecord, dailyStreak, recordDaily, dayLabel, todayUTC, profileKey } from './daily';
import {
  loadWild, saveWild, newRun, reachable, runMods, stageTarget, relicChoices, randomCurse, relicPrice, seedsFor, hasSkill, canBuySkill,
  relicById, curseById, NODE_INFO, SKILLS, FLOORS, BALLS_PRICE, CLEANSE_PRICE, type RunState, type WildBook, type MapNode,
} from './wildwood';

export type StageMode = 'daily' | 'wild' | 'replay';
export interface Ctx {
  ui: HTMLElement;
  h(html: string): void;
  on(sel: string, fn: () => void): void;
  toast(msg: string): void;
  esc(s: string): string;
  backBtn(): string;
  profile(): SaveSlot | null;
  renderer: Renderer;
  /** play a stage; `end` gets its result, `exit`/`restart` serve the pause menu and the replay bar */
  startStage(L: LevelDef, hero: string, mode: StageMode, extra: StageExtras, end: (r: GameResult) => void, opts?: { exit?: () => void; restart?: () => void; challenge?: Challenge }): void;
  /** leave the stage view for the menus */
  leaveStage(): void;
  modes(): void;
  /** the main menu */
  home(): void;
  heroUnlocked(id: string): boolean;
  bg: string;
}

const fmt = (n: number) => Math.round(n).toLocaleString();
const CONF = ['#ffd45a', '#ff7ab8', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a'];
const confetti = () => Array.from({ length: 40 }, (_, k) => `<i class="cf ${['round', 'strip', 'star'][k % 3]}" style="left:${(Math.random() * 100).toFixed(1)}%;background:${CONF[k % CONF.length]};animation-duration:${(3.2 + Math.random() * 2.8).toFixed(2)}s,${(0.9 + Math.random()).toFixed(2)}s;animation-delay:${(-Math.random() * 6).toFixed(2)}s,0s"></i>`).join('');

export function createChapter(c: Ctx) {
  const { h, on, toast, esc } = c;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => c.ui.querySelector(sel) as T;
  const myName = () => c.profile()?.name ?? 'Player';

  // ======================= replays =======================
  /** A recorder for a solo stage about to start. */
  function recorder(mode: ReplayMode, L: LevelDef, hero: string, extra: StageExtras, title: string, sub?: string, chal?: string) {
    return new ReplayRecorder({
      mode, lv: L.id, hero, seed: extra.seed!, mods: modDiff(mods(extra.mods ?? {})),
      ...(extra.balls !== undefined ? { balls: extra.balls } : {}), ...(extra.score !== undefined ? { score: extra.score } : {}),
      ...(extra.carry ? { carry: true } : {}), ...(chal ? { chal } : {}), name: myName(), title, ...(sub ? { sub } : {}),
    });
  }
  /** Finish a recording and keep it among the recent replays. */
  function finishRecording(rec: ReplayRecorder | null | undefined, r: GameResult): Promise<string | null> {
    if (!rec || !rec.game) return Promise.resolve(null);
    const rep = rec.finish({ score: r.score, won: r.won, shots: r.stats.shots });
    return keepReplay(rep).catch(() => null);
  }

  /** "Watch / Save / Share" for the replay of the stage just played (on a results screen). */
  const replayRowHTML = () => '<div class="row replay-row"><button class="btn secondary small" id="b-rwatch">▶ Watch Replay</button><button class="btn secondary small" id="b-rsave">Save</button><button class="btn secondary small" id="b-rshare">Share</button></div>';
  function wireReplayRow(idP: Promise<string | null>, back: () => void) {
    on('#b-rwatch', () => void idP.then((id) => { const r = id && getReplay(id); if (r) watch(r, back); else toast('No replay for this stage'); }));
    on('#b-rsave', () => void idP.then((id) => {
      if (id && saveReplay(id)) { toast('Replay saved'); const b = $('#b-rsave') as HTMLButtonElement | null; if (b) { b.disabled = true; b.textContent = 'Saved'; } }
      else toast('Could not save (storage full?)');
    }));
    on('#b-rshare', () => void idP.then((id) => { const r = id && getReplay(id); if (r) share(r); }));
  }

  async function share(r: StoredReplay, text?: string) {
    const url = replayLink(r.d);
    const msg = text ?? `Watch my ${r.h.title} run in Glowpeg Grove: ${fmt(r.h.res.score)} points!`;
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

  /** Play a stored replay; `back` returns to where it was opened from. */
  async function watch(s: StoredReplay, back: () => void) {
    const rep = await unpackReplay(s.d);
    if (!rep) { toast('This replay cannot be read'); return; }
    const hd = rep.h;
    if (hd.b !== BUILD) toast(`Recorded with v${hd.b}: it may play out a little differently`);
    const L0 = levelById(hd.lv);
    const chal = hd.chal ? challengeById(hd.chal) : undefined;
    const L = chal?.balls ? { ...L0, balls: chal.balls } : L0;
    const player = new ReplayPlayer(rep);
    const again = () => void watch(s, back);
    c.startStage(L, hd.hero, 'replay', {
      seed: hd.seed, mods: hd.mods, balls: hd.balls, score: hd.score, carry: hd.carry, replay: player,
      label: `Replay · ${hd.name}`, intro: [`${hd.name}'s replay`, `${hd.title}${hd.sub ? ` · ${hd.sub}` : ''}`],
    }, (r) => replayEnd(s, r, again, back), { exit: () => { c.leaveStage(); back(); }, restart: again, challenge: chal });
  }
  function replayEnd(s: StoredReplay, r: GameResult, again: () => void, back: () => void) {
    const hd = s.h;
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(hd.hero))}" alt=""/></div>
          <div class="ribbon"><span>Replay Over</span></div>
          <div class="stage-name">${esc(hd.title)}${hd.sub ? ` · ${esc(hd.sub)}` : ''}</div>
          <div class="score-label">${esc(hd.name)}'s score</div>
          <div class="big-score done">${fmt(r.score)}</div>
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
    on('#b-back2', () => { c.leaveStage(); back(); });
  }

  function replaysScreen(tab: 'saved' | 'recent' = 'saved') {
    const all = listReplays();
    const list = all.filter((r) => (tab === 'saved' ? r.saved : !r.saved));
    const row = (r: StoredReplay) => {
      const hd = r.h, hr = heroById(hd.hero);
      const when = new Date(hd.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return `<div class="replay-item" data-id="${r.id}">
          <img src="${heroImg(hr)}" alt=""/>
          <div class="ri-txt"><b>${esc(hd.title)}</b><small>${esc(hd.sub ?? MODE_NAMES[hd.mode])} · ${esc(hd.name)} · ${when}</small><span>${fmt(hd.res.score)} ${hd.res.won ? '✦ cleared' : ''}</span></div>
          <div class="ri-btns"><button class="btn small" data-act="watch">▶</button>${r.saved ? '' : '<button class="btn small secondary" data-act="save">Save</button>'}<button class="btn small secondary" data-act="share">Share</button><button class="btn small danger" data-act="del">✕</button></div>
        </div>`;
    };
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel" style="max-width:720px">
          <h2>Ghost Replays</h2>
          <div class="tabs"><button class="tab ${tab === 'saved' ? 'on' : ''}" id="t-saved">Saved (${all.filter((r) => r.saved).length})</button><button class="tab ${tab === 'recent' ? 'on' : ''}" id="t-recent">Recent (${all.filter((r) => !r.saved).length})</button></div>
          <div class="replay-list">${list.length ? list.map(row).join('') : `<p class="foot">${tab === 'saved' ? 'No saved replays yet. After a stage, tap “Save” to keep its replay, or open a replay link a friend sent you.' : 'Your last few solo stages show up here.'}</p>`}</div>
          <div class="foot">Replays record every shot of a solo stage (Adventure, Quick Play, Challenges, Daily, Wildwood). Share one as a link: whoever opens it watches your game, shot for shot.</div>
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
    const p = c.profile(), d = dailyFor(), L = levelById(d.level), hr = heroById(d.hero);
    const rec = dailyRecord(p), streak = dailyStreak(p);
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel daily-panel" style="max-width:560px">
          <h2>Daily Challenge</h2>
          <div class="daily-date">${esc(dayLabel(d.date))}</div>
          <div class="daily-card" style="--bgimg:url(${c.bg}${L.theme.bg}_thumb.webp)">
            <div class="dc-stage"><b>${esc(L.name)}</b><small>${esc(L.subtitle)}</small></div>
            <div class="dc-hero"><img src="${heroImg(hr)}" alt=""/><span><b>${esc(hr.name)}</b><small>${esc(hr.powerName)}</small></span></div>
          </div>
          <div class="daily-rule"><b>Rule of the day: ${esc(d.rule.name)}</b><span>${esc(d.rule.desc)}</span></div>
          <div class="daily-stats">
            <div><b>${rec ? fmt(rec.best) : '–'}</b><small>Best today</small></div>
            <div><b>${rec?.tries ?? 0}</b><small>Tries</small></div>
            <div><b>${streak}🔥</b><small>Day streak</small></div>
          </div>
          <div class="row"><button class="btn primary" id="b-dplay">${rec ? 'Try Again' : 'Play'}</button>${rec?.best ? '<button class="btn secondary" id="b-dshare">Share Best</button>' : ''}</div>
          <div class="foot">Everyone gets the same stage, hero, peg layout and rule today. A new challenge starts at midnight UTC. Your best try is kept as a replay.</div>
        </div></div>`);
    on('#b-back', c.modes);
    on('#b-dplay', () => playDaily());
    on('#b-dshare', () => shareDaily());
  }
  const dailyReplayKey = (date: string) => `glowpeg.nc.dailyrep.${profileKey(c.profile())}.${date}`;
  function shareDaily(score?: number) {
    const d = dailyFor(), rec = dailyRecord(c.profile());
    let id: string | null = null;
    try { id = localStorage.getItem(dailyReplayKey(d.date)); } catch { /* blocked */ }
    const r = id ? getReplay(id) : null;
    const text = `Glowpeg Grove · Daily ${dayLabel(d.date)} · ${d.rule.name}\n${fmt(score ?? rec?.best ?? 0)} points · ${dailyStreak(c.profile())}🔥 day streak`;
    if (r) void share(r, text);
    else navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => shareBox(text));
  }
  function playDaily() {
    const d = dailyFor(), L = levelById(d.level);
    const extra: StageExtras = { seed: d.seed, mods: d.rule.mods, balls: d.balls, label: `Daily · ${d.rule.name}`, intro: [`Daily · ${d.rule.name}`, d.rule.desc] };
    extra.link = recorder('daily', L, d.hero, extra, L.name, `Daily ${dayLabel(d.date)}`);
    const rec = extra.link as ReplayRecorder;
    c.startStage(L, d.hero, 'daily', extra, (r) => dailyResults(r, finishRecording(rec, r), d.date), { restart: playDaily, exit: () => { c.leaveStage(); dailyScreen(); } });
  }
  function dailyResults(r: GameResult, idP: Promise<string | null>, date: string) {
    const p = c.profile();
    const isToday = date === todayUTC();
    const best = isToday ? recordDaily(p, date, r.score, r.won) : false;
    // the day's best try stays as a saved replay
    if (best) void idP.then((id) => {
      if (!id) return;
      saveReplay(id);
      try {
        const k = dailyReplayKey(date), old = localStorage.getItem(k);
        if (old && old !== id) deleteReplay(old);
        localStorage.setItem(k, id);
      } catch { /* blocked */ }
    });
    const rec = dailyRecord(p, date), streak = dailyStreak(p);
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        ${best ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(dailyFor(date).hero))}" alt=""/></div>
          <div class="ribbon"><span>${best ? 'New Daily Best!' : r.won ? 'Stage Cleared!' : 'Daily Done'}</span></div>
          <div class="stage-name">Daily · ${esc(dayLabel(date))} · ${esc(dailyFor(date).rule.name)}</div>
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
    on('#b-dmenu', () => { c.leaveStage(); dailyScreen(); });
  }

  // ======================= Wildwood Run =======================
  let book: WildBook = loadWild(c.profile());
  const save = () => saveWild(c.profile(), book);
  const run = () => book.run!;

  function wildMenu() {
    book = loadWild(c.profile());
    const R = book.run;
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-panel" style="max-width:600px">
          <h2>Wildwood Run</h2>
          <p class="foot" style="margin:-4px 0 12px">A trek through the wild grove. Your balls are your life and carry from stage to stage: reach each stage's score target, pick relics, dodge curses, and topple the boss at the end.</p>
          <div class="daily-stats">
            <div><b>${book.seeds}✦</b><small>Seeds of Light</small></div>
            <div><b>${book.wins} / ${book.runs}</b><small>Wins / runs</small></div>
            <div><b>${book.bestFloor ? `${book.bestFloor}` : '–'}</b><small>Best floor</small></div>
          </div>
          <div class="menu" style="margin:14px auto 0">
            ${R ? `<button class="btn primary" id="b-wcont">Continue · Floor ${Math.max(1, R.floor + 1)} · ${R.balls} balls</button>` : ''}
            <button class="btn ${R ? 'secondary' : 'primary'}" id="b-wnew">${R ? 'Abandon &amp; Start New' : 'New Run'}</button>
            <button class="btn secondary" id="b-wtree">Skill Tree</button>
          </div>
        </div></div>`);
    on('#b-back', c.modes);
    on('#b-wcont', () => resumeRun());
    on('#b-wnew', () => {
      const b = $('#b-wnew');
      if (book.run && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Sure? The run is lost'; return; }
      if (book.run) { endRun(false, true); }
      wildHeroPick();
    });
    on('#b-wtree', () => wildTree());
  }

  function wildHeroPick() {
    const heroes = HEROES.filter((x) => c.heroUnlocked(x.id));
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel stages" style="max-width:900px">
          <h2>Choose your hero</h2>
          <div class="heroes">${heroes.map((hr) => `<div class="hero-card" data-id="${hr.id}"><img src="${heroImg(hr)}" alt=""/><div><b>${esc(hr.name)}</b><small>${esc(hr.title)}</small><span class="pw">${esc(hr.powerName)}</span></div></div>`).join('')}</div>
          <div class="foot">Unlock more heroes in the Adventure.</div>
        </div></div>`);
    on('#b-back', wildMenu);
    c.ui.querySelectorAll<HTMLElement>('.hero-card').forEach((el) => el.addEventListener('click', () => {
      book.run = newRun(book, el.dataset.id!);
      save();
      resumeRun();
    }));
  }

  function resumeRun() {
    const R = run();
    if (R.pending) { rewardScreen(); return; }
    if (R.playing) { const n = R.map[R.floor][R.node]; playNode(n); return; }
    const kind = R.floor >= 0 ? R.map[R.floor][R.node].kind : null;
    if (R.shop && kind === 'shop') { shopScreen(); return; }
    mapScreen();
  }

  const relicChip = (id: string) => { const r = relicById(id); return r ? `<span class="relic r${r.rarity}" title="${esc(`${r.name}: ${r.desc}`)}">${r.glyph}</span>` : ''; };
  const curseChip = (id: string) => { const k = curseById(id); return k ? `<span class="relic curse" title="${esc(`${k.name}: ${k.desc}`)}">${k.glyph}</span>` : ''; };
  const runBar = () => {
    const R = run(), hr = heroById(R.hero);
    return `<div class="run-bar"><img src="${heroImg(hr)}" alt=""/><span class="rb-stat"><b>${R.balls}</b> balls</span><span class="rb-stat"><b>${R.motes}</b> motes</span>
      <span class="rb-relics">${R.relics.map(relicChip).join('')}${R.curses.map(curseChip).join('')}</span></div>`;
  };
  function wireChips() {
    c.ui.querySelectorAll<HTMLElement>('.relic').forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); toast(el.title); }));
  }

  function mapScreen() {
    const R = run(), next = new Set(reachable(R));
    const rows = R.map.map((row, f) => {
      const cells = row.map((n, i) => {
        const here = f === R.floor && i === R.node, can = f === R.floor + 1 && next.has(i), past = f <= R.floor && !here;
        const info = NODE_INFO[n.kind];
        const lv = n.level >= 0 ? levelById(n.level) : null;
        return `<button class="map-node k-${n.kind} ${here ? 'here' : ''} ${can ? 'can' : ''} ${past ? 'past' : ''}" data-f="${f}" data-i="${i}" ${can ? '' : 'disabled'} title="${esc(`${info.name}${lv ? ` · ${lv.name}` : ''}: ${info.desc}`)}">
            <i>${info.glyph}</i><span>${info.name}</span>${n.target ? `<small>${fmt(stageTarget(R, n))}</small>` : lv && n.kind === 'boss' ? `<small>${esc(lv.name)}</small>` : ''}</button>`;
      }).join('');
      return `<div class="map-row"><span class="map-floor">${f === FLOORS - 1 ? 'Boss' : f + 1}</span><div class="map-cells">${cells}</div></div>`;
    }).reverse().join('');
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-map" style="max-width:640px">
          <h2>Wildwood · Floor ${Math.max(1, R.floor + 2 > FLOORS ? FLOORS : R.floor + 2)}</h2>
          ${runBar()}
          ${R.log.length ? `<div class="run-log">${R.log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
          <div class="map">${rows}</div>
          <div class="foot">Choose where to go next (the glowing nodes). Numbers are score targets. Tap a relic for what it does.</div>
        </div></div>`);
    R.log = [];
    save();
    wireChips();
    on('#b-back', wildMenu);
    // the map starts at the bottom: show the floor that is up next
    c.ui.querySelector('.map-node.can')?.scrollIntoView({ block: 'center' });
    c.ui.querySelectorAll<HTMLElement>('.map-node.can').forEach((el) => el.addEventListener('click', () => {
      R.floor = Number(el.dataset.f); R.node = Number(el.dataset.i);
      const n = R.map[R.floor][R.node];
      if (n.kind === 'shop') { R.shop = { relics: relicChoices(R, 3, false, 5), sold: [], balls: 0 }; save(); shopScreen(); }
      else if (n.kind === 'spring') { save(); springScreen(); }
      else if (n.kind === 'shrine') { save(); shrineScreen(); }
      else playNode(n);
    }));
  }

  function playNode(n: MapNode) {
    const R = run(), L = levelById(n.level);
    R.playing = true;
    save();
    const boss = n.kind === 'boss';
    const extra: StageExtras = {
      seed: (R.seed + R.floor * 7919 + R.node * 104729) % 1e9, mods: runMods(R, n), balls: R.balls, carry: true,
      label: boss ? 'Wildwood · Boss' : `Wildwood · Floor ${R.floor + 1}${n.kind === 'elite' ? ' · Elite' : ''}`,
      intro: boss ? [L.name, `Defeat ${L.pegs.find((p) => p.boss)?.boss?.name ?? 'the boss'}!`] : [n.kind === 'elite' ? 'Elite Stage' : `Floor ${R.floor + 1}`, `Reach ${fmt(stageTarget(R, n))} points`],
    };
    extra.link = recorder('wild', L, R.hero, extra, L.name, `Wildwood · Floor ${R.floor + 1}`);
    const rec = extra.link as ReplayRecorder;
    c.startStage(L, R.hero, 'wild', extra, (r) => stageEnd(n, r, finishRecording(rec, r)), { exit: () => { c.leaveStage(); wildMenu(); } });
  }

  function stageEnd(n: MapNode, r: GameResult, idP: Promise<string | null>) {
    const R = run();
    R.playing = false;
    R.score += Math.max(0, r.score);
    R.balls = r.balls;
    R.motes += r.motes ?? 0;
    const boss = n.kind === 'boss', elite = n.kind === 'elite';
    let lines: string[] = [];
    let wind = false;
    if (r.won) {
      R.stages++;
      if (elite) R.elites++;
      const gain = boss ? 0 : 15 + R.floor * 2 + (elite ? 30 : 0);
      R.motes += gain;
      if (gain) lines.push(`+${gain} motes`);
      if (R.relics.includes('acorns')) { R.balls++; lines.push('Acorn Cache: +1 ball'); }
      if ((elite || boss) && R.curses.includes('thin')) { R.balls = Math.max(1, R.balls - 2); lines.push('Thin Pockets: −2 balls'); }
      if (!boss) R.pending = { kind: 'relic', choices: relicChoices(R, 3, elite, 1), rare: elite };
    } else if (R.secondWind && !boss) {
      R.secondWind = false;
      R.balls = 3;
      wind = true;
      lines.push('Second Wind: you carry on with 3 balls');
    }
    save();
    const over = !r.won && !wind;
    const target = r.boss ? '' : `<div class="perfect-line">Target ${fmt(stageTarget(R, n))} · ${r.targetMet || r.won ? 'reached ✦' : 'missed'}</div>`;
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        ${r.won && boss ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(R.hero))}" alt=""/></div>
          <div class="ribbon"><span>${boss ? (r.won ? 'Boss Defeated!' : 'The Boss Prevails') : r.won ? 'Stage Cleared!' : wind ? 'Saved by Second Wind' : 'Out of Balls'}</span></div>
          <div class="stage-name">${esc(levelById(n.level).name)} · Floor ${R.floor + 1}</div>
          <div class="score-label">Stage score</div>
          <div class="big-score done">${fmt(r.score)}</div>
          ${target}
          <div class="daily-stats"><div><b>${R.balls}</b><small>Balls left</small></div><div><b>${R.motes}</b><small>Motes</small></div><div><b>${(r.motes ?? 0)}</b><small>From gold</small></div></div>
          ${lines.length ? `<div class="run-log">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
          ${replayRowHTML()}
          <div class="row"><button class="btn primary" id="b-wnext">${boss && r.won ? 'Finish the Run' : over ? 'End of the Run' : 'Continue'}</button></div>
        </div></div>`);
    wireReplayRow(idP, () => { c.leaveStage(); resumeRun(); });
    on('#b-wnext', () => {
      c.leaveStage();
      if (boss && r.won) endRun(true);
      else if (over) endRun(false);
      else resumeRun();
    });
  }

  function rewardScreen() {
    const R = run(), P = R.pending!;
    const card = (id: string) => { const r = relicById(id); return `<button class="relic-card r${r.rarity}" data-id="${id}"><i>${r.glyph}</i><b>${esc(r.name)}</b><span>${esc(r.desc)}</span><small>${['', 'Common', 'Uncommon', 'Rare'][r.rarity]}</small></button>`; };
    const keepsake = P.kind === 'keepsake';
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:760px">
          <h2>${keepsake ? 'Keepsake' : 'Choose a Relic'}</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">${keepsake ? 'Your Keepsake skill lets you start with one of these.' : P.rare ? 'An elite reward: rarer relics.' : 'Take one with you for the rest of the run.'}</p>
          <div class="relic-cards">${P.choices.map(card).join('')}</div>
          <div class="row" style="margin-top:12px">
            ${R.rerolls > 0 ? `<button class="btn secondary" id="b-reroll">Reroll (${R.rerolls} left)</button>` : ''}
            ${keepsake ? '' : '<button class="btn secondary" id="b-skip">Skip · +15 motes</button>'}
          </div>
        </div></div>`);
    wireChips();
    c.ui.querySelectorAll<HTMLElement>('.relic-card').forEach((el) => el.addEventListener('click', () => {
      R.relics.push(el.dataset.id!);
      R.pending = undefined;
      audio.play('gem', { volume: 0.6, rate: 1.2 });
      save();
      mapScreen();
    }));
    on('#b-reroll', () => { R.rerolls--; P.choices = relicChoices(R, 3, P.kind === 'relic' && P.rare, 2 + R.rerolls * 3); save(); rewardScreen(); });
    on('#b-skip', () => { R.motes += 15; R.pending = undefined; save(); mapScreen(); });
  }

  function shopScreen() {
    const R = run(), S = R.shop!;
    const items = S.relics.map((id) => {
      const r = relicById(id), price = relicPrice(R, book, r), sold = S.sold.includes(id);
      return `<button class="relic-card r${r.rarity} ${sold ? 'sold' : ''}" data-id="${id}" ${sold || R.motes < price ? 'disabled' : ''}><i>${r.glyph}</i><b>${esc(r.name)}</b><span>${esc(r.desc)}</span><small>${sold ? 'Sold' : `${price} motes`}</small></button>`;
    }).join('');
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:760px">
          <h2>${NODE_INFO.shop.glyph} The Wandering Shop</h2>
          ${runBar()}
          <div class="relic-cards">${items}</div>
          <div class="row" style="margin-top:12px">
            <button class="btn secondary" id="b-balls" ${R.motes < BALLS_PRICE ? 'disabled' : ''}>+3 balls · ${BALLS_PRICE} motes</button>
            ${R.curses.length ? `<button class="btn secondary" id="b-cleanse" ${R.motes < CLEANSE_PRICE ? 'disabled' : ''}>Cleanse a curse · ${CLEANSE_PRICE} motes</button>` : ''}
            <button class="btn primary" id="b-leave">Leave</button>
          </div>
        </div></div>`);
    wireChips();
    c.ui.querySelectorAll<HTMLElement>('.relic-card:not([disabled])').forEach((el) => el.addEventListener('click', () => {
      const r = relicById(el.dataset.id!), price = relicPrice(R, book, r);
      if (R.motes < price) return;
      R.motes -= price; R.relics.push(r.id); S.sold.push(r.id);
      audio.play('gem', { volume: 0.6 });
      save(); shopScreen();
    }));
    on('#b-balls', () => { if (R.motes >= BALLS_PRICE) { R.motes -= BALLS_PRICE; R.balls += 3; S.balls++; save(); shopScreen(); } });
    on('#b-cleanse', () => { if (R.motes >= CLEANSE_PRICE && R.curses.length) { R.motes -= CLEANSE_PRICE; const k = R.curses.shift()!; toast(`${curseById(k).name} is gone`); save(); shopScreen(); } });
    on('#b-leave', () => { R.shop = undefined; save(); mapScreen(); });
  }

  function springScreen() {
    const R = run();
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:560px">
          <h2>${NODE_INFO.spring.glyph} A Quiet Spring</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">The water glows softly. Rest a while, or wash something away.</p>
          <div class="menu" style="margin:auto">
            <button class="btn primary" id="b-rest">Rest · +5 balls</button>
            ${R.curses.length ? `<button class="btn secondary" id="b-wash">Wash away ${esc(curseById(R.curses[0]).name)}</button>` : ''}
          </div>
        </div></div>`);
    wireChips();
    on('#b-rest', () => { R.balls += 5; R.log.push('Rested at the spring: +5 balls'); save(); mapScreen(); });
    on('#b-wash', () => { const k = R.curses.shift()!; R.log.push(`${curseById(k).name} washed away`); save(); mapScreen(); });
  }

  function shrineScreen() {
    const R = run();
    const curse = randomCurse(R, 3);
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:600px">
          <h2>${NODE_INFO.shrine.glyph} The Mossy Shrine</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">An old shrine hums with power. It always asks for something in return.</p>
          <div class="menu" style="margin:auto">
            <button class="btn secondary" id="b-blood" ${R.balls <= 4 ? 'disabled' : ''}>Offer 4 balls · gain a rare relic</button>
            ${curse ? `<button class="btn secondary" id="b-pact">Accept ${esc(curseById(curse).name)} (${esc(curseById(curse).desc)}) · gain a rare relic and 30 motes</button>` : ''}
            <button class="btn primary" id="b-pass">Walk on</button>
          </div>
        </div></div>`);
    wireChips();
    on('#b-blood', () => { R.balls -= 4; R.pending = { kind: 'relic', choices: relicChoices(R, 3, true, 9), rare: true }; save(); rewardScreen(); });
    on('#b-pact', () => { if (curse) R.curses.push(curse); R.motes += 30; R.pending = { kind: 'relic', choices: relicChoices(R, 3, true, 11), rare: true }; save(); rewardScreen(); });
    on('#b-pass', () => mapScreen());
  }

  function endRun(won: boolean, abandoned = false) {
    const R = book.run;
    if (!R) return;
    const seeds = seedsFor(R, won);
    book.seeds += seeds;
    book.runs++;
    if (won) book.wins++;
    book.bestFloor = Math.max(book.bestFloor, R.floor + 1);
    book.bestScore = Math.max(book.bestScore, R.score);
    book.run = null;
    save();
    if (abandoned) return;
    h(`<div class="screen results ${won ? 'win' : 'lose'}">
        ${won ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          <div class="medal"><img src="${heroImg(heroById(R.hero))}" alt=""/></div>
          <div class="ribbon"><span>${won ? 'The Grove Is Safe!' : 'The Run Ends'}</span></div>
          <div class="stage-name">Wildwood Run · ${won ? 'Victory' : `Floor ${R.floor + 1}`}</div>
          <div class="score-label">Run score</div>
          <div class="big-score done">${fmt(R.score)}</div>
          <div class="daily-stats"><div><b>${R.stages}</b><small>Stages cleared</small></div><div><b>${R.relics.length}</b><small>Relics</small></div><div><b>+${seeds}✦</b><small>Seeds of Light</small></div></div>
          <div class="run-bar" style="justify-content:center">${R.relics.map(relicChip).join('')}${R.curses.map(curseChip).join('')}</div>
          <div class="row"><button class="btn primary" id="b-wtree2">Skill Tree</button><button class="btn secondary" id="b-wagain">New Run</button><button class="btn secondary" id="b-wmenu">Menu</button></div>
        </div></div>`);
    wireChips();
    if (won) audio.play('win', { volume: 0.4 });
    on('#b-wtree2', wildTree);
    on('#b-wagain', wildHeroPick);
    on('#b-wmenu', wildMenu);
  }

  function wildTree() {
    book = loadWild(c.profile());
    const cols = [0, 1, 2].map((col) => SKILLS.filter((s) => s.col === col).sort((a, b) => a.row - b.row).map((s) => {
      const have = hasSkill(book, s.id), can = canBuySkill(book, s), locked = !!s.needs && !hasSkill(book, s.needs);
      return `<button class="skill ${have ? 'have' : ''} ${can ? 'can' : ''} ${locked ? 'locked' : ''}" data-id="${s.id}" ${have || !can ? 'disabled' : ''}>
          <b>${esc(s.name)}</b><span>${esc(s.desc)}</span><small>${have ? 'Learned ✦' : locked ? `Needs ${esc(SKILLS.find((x) => x.id === s.needs)!.name)}` : `${s.cost} ✦`}</small></button>`;
    }).join('<i class="skill-link"></i>'));
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-panel" style="max-width:820px">
          <h2>Skill Tree</h2>
          <div class="daily-stats"><div><b>${book.seeds}✦</b><small>Seeds of Light</small></div></div>
          <div class="skill-tree">${cols.map((x) => `<div class="skill-col">${x}</div>`).join('')}</div>
          <div class="foot">Seeds of Light come from every Wildwood Run, more the further you get. Skills only work in the Wildwood.</div>
        </div></div>`);
    on('#b-back', wildMenu);
    c.ui.querySelectorAll<HTMLElement>('.skill.can').forEach((el) => el.addEventListener('click', () => {
      const s = SKILLS.find((x) => x.id === el.dataset.id)!;
      if (!canBuySkill(book, s)) return;
      book.seeds -= s.cost; book.tree.push(s.id);
      audio.play('gem', { volume: 0.6, rate: 1.1 });
      save(); wildTree();
    }));
  }

  return { replaysScreen, openReplayLink, recorder, finishRecording, replayRowHTML, wireReplayRow, dailyScreen, wildMenu };
}

const MODE_NAMES: Record<ReplayMode, string> = { adventure: 'Adventure', quick: 'Quick Play', challenge: 'Challenge', endless: 'Endless', daily: 'Daily', wild: 'Wildwood' };
export type Chapter = ReturnType<typeof createChapter>;
export type { Replay, ReplayHeader };
