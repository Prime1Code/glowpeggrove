// The Daily Challenge screens (the mode is hidden for now, see HIDDEN_MODES in main.ts; its records stay in the save).

import type { GameResult, LevelExtras } from './GameView';
import { levelById } from './bosses';
import { heroById, heroImg } from './heroes';
import { saveReplay, deleteReplay, getReplay, dailyBestReplay } from './replay';
import { dailyFor, dailyRecord, dailyStreak, recordDaily, dayLabel, todayUTC } from './daily';
import { confetti, fmt, type Ctx } from './screenctx';
import type { ReplayScreens } from './replayscreens';

export function createDailyScreen(c: Ctx, rp: ReplayScreens) {
  const { h, on, toast, esc } = c;
  /** the active profile (the menus are only reached with one) */
  const me = () => c.profile()!;
  const { recorder, finishRecording, replayRowHTML, wireReplayRow, share, shareBox } = rp;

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

  return { dailyScreen };
}
