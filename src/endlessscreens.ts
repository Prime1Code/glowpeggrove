// Endless (hidden, its records are kept): waves of levels drawn from those the profile has unlocked, until one is
// lost. Made by main.ts, which hands over what the screens share as `app`.

import { type GameResult } from './GameView';
import { LEVELS } from './levels';
import { heroById, heroImg } from './heroes';
import { audio } from './audio';
import { recordRun, type Achievement } from './progress';
import type { App } from './main';
import type { MenuScreens } from './menuscreens';

export function createEndlessScreens(app: App & MenuScreens) {
  const { ENDLESS_BALLS, ENDLESS_REFILL, endRecording, esc, h, heroPick, on, persist, profile, renderer, replays, startLevel, title } = app;
  const { achBadge } = app;
  function endlessScreen() {
    heroPick(0, true);
  }

  /** Levels an Endless run can draw from: everything this profile has unlocked. */
  const endlessPool = () => {
    const n = Math.min(LEVELS.length, (profile()?.herotrail.unlocked ?? 0) + 1);
    return Array.from({ length: n }, (_, k) => k);
  };

  function nextWave() {
    if (!app.run) return;
    const pool = endlessPool();
    const pickFrom = pool.length > 1 ? pool.filter((k) => k !== app.run!.last) : pool;
    const i = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    app.run.last = i;
    startLevel(i, app.run.heroId, 'endless');
  }

  /** One wave of an Endless run ended: carry on after a win, otherwise close the run. */
  function endlessWave(r: GameResult) {
    if (!app.run) return;
    const idP = endRecording(r);
    const p = profile();
    const waveScore = r.score - app.run.score;
    const cleared = r.won ? app.run.wave : app.run.wave - 1;
    let fresh: Achievement[] = [];
    if (p) {
      fresh = recordRun(p, { level: app.currentLevel, hero: app.currentHero, won: r.won, score: waveScore, aced: r.aced, stats: r.stats,
        endless: { waves: cleared, score: r.score }, mode: 'endless' });
      persist();
    }
    const achHtml = fresh.length ? `<div class="ach-new"><div class="ach-new-title">Achievement${fresh.length > 1 ? 's' : ''} unlocked!</div>${fresh.map((a, k) => achBadge(a, true, undefined, k)).join('')}</div>` : '';
    const hero = heroById(app.currentHero);
    const tile = (cls: string, label: string, value: string) => `<div class="tile ${cls}"><b>${value}</b><span>${label}</span></div>`;
    if (r.won) {
      const balls = r.balls + ENDLESS_REFILL;
      h(`<div class="screen results win">
        <div class="rays"></div>
        <div class="res-card">
          <div class="medal"><img src="${heroImg(hero)}" alt=""/></div>
          <div class="ribbon"><span>Wave ${app.run.wave} Cleared!</span></div>
          <div class="level-name">${esc(LEVELS[app.currentLevel].name)}</div>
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
            <button class="btn primary" id="b-next">Wave ${app.run.wave + 1} · ${balls} balls</button>
            <button class="btn secondary" id="b-menu">End Run</button>
          </div>
        </div></div>`);
      if (fresh.length) setTimeout(() => audio.play('gem', { volume: 0.6, rate: 1.2 }), 900);
      const end = () => { app.view?.destroy(); app.view = null; audio.playMenu(); };
      replays.wireReplayRow(idP, () => {});
      on('#b-next', () => { end(); app.run = { ...app.run!, wave: app.run!.wave + 1, score: r.score, balls }; nextWave(); });
      on('#b-menu', () => { end(); endlessOver(r.score, app.run!.wave, []); });
      return;
    }
    endlessOver(r.score, cleared, fresh);
  }

  function endlessOver(score: number, waves: number, fresh: Achievement[]) {
    const p = profile();
    const best = p?.endless?.best ?? score;
    const hero = heroById(app.run?.heroId ?? app.currentHero);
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
    const hid = app.run?.heroId ?? app.currentHero;
    app.run = null;
    const end = () => { app.view?.destroy(); app.view = null; audio.playMenu(); };
    replays.wireReplayRow(app.lastReplay, () => {});
    on('#b-retry', () => { end(); app.run = { wave: 1, score: 0, balls: ENDLESS_BALLS, heroId: hid, last: -1 }; nextWave(); });
    on('#b-menu', () => { end(); renderer.showMenu(); title(); });
  }

  return { endlessScreen, nextWave, endlessWave };
}
export type EndlessScreens = ReturnType<typeof createEndlessScreens>;
