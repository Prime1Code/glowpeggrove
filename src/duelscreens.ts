// The Duel on one device: both players pick a hero, then the rounds and their results. Made by main.ts, which hands
// over what the screens share as `app`.

import { type GameResult } from './GameView';
import { DUEL_COLORS } from './viewshared';
import { levelById, MASTERY_NAMES } from './bosses';
import type { DuelSide } from './game/rules';
import { LEVELS } from './levels';
import { heroById, heroImg } from './heroes';
import { heroMedal } from './screenctx';
import { audio } from './audio';
import { RIVAL_STYLES, STRENGTHS, seatOf } from './rivals';
import { STATIONS, roundRule } from './rivaltrail';
import { newTrailsHTML, trailsOf } from './balltrails';
import type { RivalScreens } from './rivalscreens';
import type { App } from './main';

export function createDuelScreens(app: App & { coopSelect(): void; randomBoss(): { level: number; masteryTier: number }; matchOver(...a: Parameters<RivalScreens['matchOver']>): ReturnType<RivalScreens['matchOver']>; localCoopEnd(r: GameResult, idP: Promise<string | null>): void }) {
  const { $, RANDOM, RANDOM_LEVEL, backBtn, closeView, endRecording, esc, fireworks, h, heroCards, heroUnlocked, joinsText, levelSelect, on, persist, profile, renderer, replays, resolveHero, resolveLevel, revealPicks, startLevel, title, toast, track, ui } = app;
  // made after these screens, so called through `app`
  const coopSelect = () => app.coopSelect();
  const localCoopEnd = (r: GameResult, idP: Promise<string | null>) => app.localCoopEnd(r, idP);
  /** the seat of Player 2 as it was last chosen: the computer's strength (index of STRENGTHS), or null for a second person */
  let lastCpu: number | null = null, lastStrength = 1;
  // ---------------- duel ----------------
  /** Both players pick a hero (the same one is allowed). */
  function duelHeroes(levelIdx: number, coop = false, masteryTier = 0) {
    const p = profile();
    const prev = app.duelRun?.levelPick === levelIdx && !!app.duelRun.coop === coop ? app.duelRun.picks : null;
    // (a co-op map's hero may still be locked: then the pick starts on Random)
    const def = levelIdx === RANDOM_LEVEL || !heroUnlocked(p, levelById(levelIdx).heroId) ? RANDOM : levelById(levelIdx).heroId;
    const pick: [string, string] = prev ? [...prev] : [def, def];
    let cpu = lastCpu;
    const names: [string, string] = ['Player 1', cpu === null ? 'Player 2' : 'Computer'];
    let slot = 0;
    // Player 1 picks first; "Next: Player 2" hands over, after that the button starts the duel
    let p2Seen = !!prev;
    const goLabel = () => (slot === 0 && !p2Seen ? `Next: ${names[1]}` : coop ? 'Start the Fight' : 'Start Duel');
    const slotInner = (k: number) => {
      if (pick[k] === RANDOM) return `<div class="rnd-face">?</div><span><b>${names[k]}</b><small>Random hero</small></span>`;
      const hr = heroById(pick[k]);
      return `<img src="${heroImg(hr)}" alt=""/><span><b>${names[k]}</b><small>${esc(hr.name)} · ${esc(hr.powerName)}</small></span>`;
    };
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>${coop ? 'Local Co-op' : 'Local Duel'} · Choose Heroes</h2>
        <p class="foot" style="margin:-8px 0 12px">${levelIdx === RANDOM_LEVEL ? (coop ? 'Random boss, on the highest mastery open to you' : 'Random level') : esc(levelById(levelIdx).name)}${coop && masteryTier ? ` · <b>${MASTERY_NAMES[masteryTier]}</b>` : ''} · tap a player above to switch between them. Both may pick the same hero.</p>
        <div class="duel-slots">${[0, 1].map((k) => `<button class="duel-slot${k === slot ? ' sel' : ''}" data-k="${k}" style="--pc:${DUEL_COLORS[k]}">${slotInner(k)}</button>`).join(`<span class="vs">${coop ? '&amp;' : 'VS'}</span>`)}</div>
        <div class="tabs" id="d-seat"><button class="tab" data-cpu="0">Human</button><button class="tab" data-cpu="1">Computer</button></div>
        <div id="d-strength"><div class="tabs" style="flex-wrap:wrap">${STRENGTHS.map((t, i) => `<button class="tab" data-s="${i}">${t.name}</button>`).join('')}</div><p class="foot" style="margin:-4px 0 12px" id="d-stext"></p></div>
        <div class="heroes">${heroCards(p, pick[slot])}</div>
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
      const boss = coop && levelIdx === RANDOM_LEVEL ? app.randomBoss() : { level: levelIdx, masteryTier };
      app.duelRun = { level: coop ? boss.level : resolveLevel(levelIdx), levelPick: levelIdx, picks: [...pick], heroes: [resolveHero(pick[0]), resolveHero(pick[1])], names, round: 1, rounds: [], coop, masteryTier: coop ? boss.masteryTier : 0, cpu: cpu ?? undefined };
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
      ui.querySelectorAll<HTMLElement>('#d-seat .tab').forEach((t) => t.classList.toggle('on', (t.dataset.cpu === '1') === (cpu !== null)));
      ui.querySelectorAll<HTMLElement>('#d-strength .tab').forEach((t) => t.classList.toggle('on', Number(t.dataset.s) === cpu));
      $('#d-strength').hidden = cpu === null;
      if (cpu !== null) $('#d-stext').textContent = seatOf(cpu, coop).text;
    };
    /** Player 2's seat: a second person (null) or the computer with a strength */
    const seat = (v: number | null) => {
      cpu = lastCpu = v;
      if (v !== null) lastStrength = v;
      names[1] = v === null ? 'Player 2' : 'Computer';
      slots[1].innerHTML = slotInner(1);
      refresh();
    };
    ui.querySelectorAll<HTMLElement>('#d-seat .tab').forEach((t) => t.addEventListener('click', () => seat(t.dataset.cpu === '1' ? cpu ?? lastStrength : null)));
    ui.querySelectorAll<HTMLElement>('#d-strength .tab').forEach((t) => t.addEventListener('click', () => seat(Number(t.dataset.s))));
    refresh();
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
    if (!app.duelRun) return;
    const first = app.duelRun.round === 1 ? 0 : 1;
    startLevel(app.duelRun.level, app.duelRun.heroes[first], 'duel');
    if (app.duelRun.round === 1) revealPicks(app.duelRun.picks, app.duelRun.heroes, app.duelRun.names, app.duelRun.station !== undefined && STATIONS[app.duelRun.station].rule.wheel ? 3400 : 0);
  }

  /** A duel round ended: show the score so far, then round 2 or the final result. */
  function duelRoundEnd(r: GameResult) {
    const d = app.duelRun;
    if (!d || !r.duel) return;
    const idP = endRecording(r, d.names);
    if (d.coop) { localCoopEnd(r, idP); return; }
    d.rounds.push(r.duel);
    // Duel keeps its own best scores: the best single round on this level, by either player
    // (a computer's points are nobody's record)
    const p = profile();
    if (p && d.station === undefined) {
      const hs = p.duel.best;
      const top = d.cpu === undefined ? Math.max(r.duel[0].score, r.duel[1].score) : r.duel[0].score;
      if ((hs[d.level] ?? 0) < top) { hs[d.level] = top; persist(); }
    }
    const total = (k: number) => d.rounds.reduce((a, rd) => a + rd[k].score, 0);
    const final = d.round >= 2;
    const t0 = total(0), t1 = total(1);
    const winner = !final ? -1 : t0 === t1 ? 2 : t0 > t1 ? 0 : 1;
    // this device's profile is player 1's: each round's shots count, the duel once it is decided
    const trailsBefore = trailsOf(p);
    const M = final && d.station !== undefined ? app.matchOver(d.station, d.masteryTier ?? 0, d.rounds.map((rd) => [rd[0].score, rd[1].score])) : null;
    track(d.station === undefined ? 'duel' : 'rivals', d.heroes[0], winner === 0, r.duel[0].stats, final);
    const heading = M ? M.heading : !final ? `Round ${d.round} Complete` : winner === 2 ? "It's a Draw!" : winner === 0 && d.cpu !== undefined ? 'You Win the Duel!' : `${d.names[winner as 0 | 1]} Wins!`;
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
    const happy = final && (M ? winner === 0 : winner !== 2);
    h(`<div class="screen results ${final && (!M || happy) ? 'win' : 'lose'}">
      ${happy ? '<div class="rays"></div>' : ''}
      <div class="res-card duel-card">
        ${heroMedal(heroById(d.heroes[winner === 1 ? 1 : 0]))}
        <div class="ribbon"><span>${M ? heading : esc(heading)}</span></div>
        <div class="level-name">${esc(LEVELS[d.level].name)}${d.station !== undefined && d.masteryTier ? ` · ${MASTERY_NAMES[d.masteryTier]}` : ''}${r.won ? ' · cleared' : ''}</div>
        ${M?.stars ?? ''}
        <table class="duel-table">
          <thead><tr><th></th><th>Round 1</th><th>Round 2</th><th>Total</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${M ? `${M.lines}${newTrailsHTML(trailsBefore, p)}` : d.cpu === undefined || d.station !== undefined ? '' : `<p class="foot">Computer · ${STRENGTHS[d.cpu].name}. Only your own points count for your best score.</p>`}
        ${replays.replayRowHTML(final)}
        <div class="row">
          ${M ? M.buttons : final ? `<button class="btn primary" id="b-again">Rematch</button>${d.cpu !== undefined && d.cpu + 1 < STRENGTHS.length ? `<button class="btn secondary" id="b-harder">Harder: ${STRENGTHS[d.cpu + 1].name}</button>` : ''}<button class="btn secondary" id="b-setup">New Duel</button>`
              : `<button class="btn primary" id="b-next">Round 2 · ${esc(d.names[1])} starts</button>`}
          ${M ? '' : '<button class="btn secondary" id="b-menu">Menu</button>'}
        </div>
      </div></div>`);
    if (happy) {
      audio.play('win', { volume: 0.4 });
      fireworks('.results.win');
    }
    const leave = () => closeView();
    M?.wire();
    replays.wireReplayRow(idP, () => { app.duelRun = null; replays.replaysScreen('recent'); });
    on('#b-next', () => { leave(); d.round = 2; if (d.station !== undefined) d.rule = roundRule(STATIONS[d.station], d.rule); startDuelRound(); });
    const again = () => { leave(); d.round = 1; d.rounds = []; d.heroes = [resolveHero(d.picks[0]), resolveHero(d.picks[1])]; d.level = resolveLevel(d.levelPick); startDuelRound(); };
    on('#b-again', again);
    on('#b-harder', () => { lastCpu = lastStrength = d.cpu = d.cpu! + 1; again(); });
    on('#b-setup', () => { leave(); renderer.showMenu(); duelHeroes(d.level); });
    on('#b-menu', () => { leave(); app.duelRun = null; renderer.showMenu(); title(); });
  }

  return { rivalTitle: (hero: string) => RIVAL_STYLES[hero]?.title ?? heroById(hero).title, duelHeroes, startDuelRound, duelRoundEnd };
}
export type DuelScreens = ReturnType<typeof createDuelScreens>;
