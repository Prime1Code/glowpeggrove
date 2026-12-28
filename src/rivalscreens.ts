// The Rival Trail's screens: the eleven stations, a rival's introduction, the player's hero, and what a match brought.
// The match itself is a duel (src/duelscreens.ts). Made by main.ts, which hands over what the screens share as `app`.

import { LEVELS } from './levels';
import { heroById, heroImg } from './heroes';
import { withTrailHint } from './balltrails';
import { STRENGTHS } from './rivals';
import { STATIONS, matchStars, roundRule, rivalStars, rivalsBeaten, allRivalsBeaten, stationOpen } from './rivaltrail';
import type { App } from './main';
import type { DuelScreens } from './duelscreens';

const starsHTML = (n: number) => [0, 1, 2].map((k) => `<i class="star ${k < n ? 'on' : ''}"></i>`).join('');

export function createRivalScreens(app: App & DuelScreens) {
  const { RANDOM, backBtn, closeView, esc, h, heroCards, joinsText, modesScreen, on, persist, profile, renderer, resolveHero, toast, ui, startDuelRound } = app;
  /** the hero last chosen on the trail (while the game is open) */
  let lastPick = '';

  function rivalTrail() {
    app.mode = 'duel';
    const p = profile(), total = STATIONS.reduce((a, s) => a + rivalStars(p, s.hero), 0);
    const next = STATIONS.findIndex((s, i) => stationOpen(p, i) && !rivalStars(p, s.hero));
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel levels">
        <h2>Rival Trail</h2>
        <p class="foot" style="margin:-8px 0 12px">${rivalsBeaten(p)} of ${STATIONS.length} rivals beaten · <i class="star on" style="width:18px;height:18px;vertical-align:-3px"></i> ${total} / ${STATIONS.length * 3}</p>
        <div class="heroes">${STATIONS.map((s, i) => {
          const hr = heroById(s.hero), open = stationOpen(p, i), n = rivalStars(p, s.hero);
          const card = `<div class="hero-card ${i === next ? 'sel' : ''} ${open ? '' : 'locked'}" data-i="${i}"><img src="${heroImg(hr)}" alt=""/><div><b>${i + 1}. ${esc(hr.name)}</b><small>${esc(s.rule.short)}</small><span class="pw">${n ? `${starsHTML(n)} ` : ''}${STRENGTHS[s.strength].name}</span></div></div>`;
          return i === STATIONS.length - 1 ? withTrailHint(card, p, 'rivals') : card;
        }).join('')}</div>
        <div class="foot">Beat a rival to open the next. Losing costs nothing: try as often as you like.</div>
      </div></div>`);
    on('#b-back', modesScreen);
    ui.querySelectorAll<HTMLElement>('.hero-card[data-i]').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.i);
      if (!stationOpen(profile(), i)) { toast(`Beat ${heroById(STATIONS[i - 1].hero).name} first!`); return; }
      rivalIntro(i);
    }));
  }

  /** Before a match: who it is, the house rule and what the stars ask for. */
  function rivalIntro(i: number) {
    const s = STATIONS[i], hr = heroById(s.hero), L = LEVELS[s.level];
    renderer.setTheme(L);
    h(`<div class="screen">
      <div class="panel">
        <h2>${i + 1}. ${esc(hr.name)}</h2>
        <p class="foot" style="margin:-8px 0 16px">Strength: <b>${STRENGTHS[s.strength].name}</b> · ${esc(L.name)} · two rounds</p>
        <div class="intro-hero">
          <img src="${heroImg(hr)}" alt=""/>
          <div>
            <h3>${esc(hr.name)}, ${esc(app.rivalTitle(s.hero))}</h3>
            <p><i>“${esc(s.quote)}”</i></p>
            <p>House rule for both of you: <b style="color:var(--orange)">${esc(s.rule.short)}</b>. ${esc(s.rule.text)}</p>
            <p class="star-goals">${['Win the match', 'Win both rounds', `Twice as many points as ${esc(hr.name)}`].map((t, k) => `<span>${'<i class="star on"></i>'.repeat(k + 1)} ${t}</span>`).join('')}</p>
          </div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn secondary" id="b-back">Back</button>
          <button class="btn primary" id="b-go">Choose your Hero</button>
        </div>
      </div></div>`);
    on('#b-back', rivalTrail);
    on('#b-go', () => rivalHero(i));
  }

  function rivalHero(i: number) {
    const p = profile(), rival = heroById(STATIONS[i].hero);
    let sel = lastPick || RANDOM;
    if (sel !== RANDOM && !app.heroUnlocked(p, sel)) sel = RANDOM; // (another profile's choice)
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Choose your Hero</h2>
        <p class="foot" style="margin:-8px 0 14px">Against ${esc(rival.name)} · ${esc(STATIONS[i].rule.short)}</p>
        <div class="heroes">${heroCards(p, sel)}</div>
        <div class="row" style="margin-top:18px"><button class="btn primary" id="b-go">Start the Match</button></div>
      </div></div>`);
    on('#b-back', () => rivalIntro(i));
    const cards = ui.querySelectorAll<HTMLElement>('.hero-card');
    cards.forEach((el) => el.addEventListener('click', () => {
      if (el.dataset.locked === 'true') { toast(`${joinsText(el.dataset.id!)} of the Hero Trail.`); return; }
      sel = el.dataset.id!;
      cards.forEach((c) => c.classList.toggle('sel', c === el));
    }));
    on('#b-go', () => { lastPick = sel; startMatch(i, sel); });
  }
  function startMatch(i: number, pick: string) {
    const s = STATIONS[i];
    app.duelRun = { level: s.level, levelPick: s.level, picks: [pick, s.hero], heroes: [resolveHero(pick), s.hero], names: ['You', heroById(s.hero).name], round: 1, rounds: [], cpu: s.strength, station: i, rule: roundRule(s) };
    startDuelRound();
  }

  /** A match is over: its stars go into the profile. Returns what the results card shows for it. */
  function matchOver(i: number, rounds: [number, number][]) {
    const p = profile(), s = STATIONS[i], name = esc(heroById(s.hero).name), stars = matchStars(rounds), had = rivalStars(p, s.hero), hadAll = allRivalsBeaten(p);
    if (p && stars > had) { p.rivals.stars[s.hero] = stars; persist(); }
    const rival = rounds.reduce((a, r) => a + r[1], 0), me = rounds.reduce((a, r) => a + r[0], 0);
    const complete = !hadAll && allRivalsBeaten(p), next = stars > 0 && i + 1 < STATIONS.length ? heroById(STATIONS[i + 1].hero) : null;
    return {
      heading: complete ? 'Rival Trail Complete!' : stars ? `${name} is Beaten!` : me === rival ? "It's a Draw!" : `${name} Wins!`,
      stars: `<div class="stars-row">${['Match', 'Both rounds', 'Twice the points'].map((t, k) => `<div class="star-slot"><i class="star ${k < stars ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${t}</small></div>`).join('')}</div>${stars > had && had ? '<div class="newbest">New Stars!</div>' : ''}`,
      lines: `${complete ? `<p class="all-done">All ${STATIONS.length} rivals beaten.</p>` : ''}${!stars ? '<p class="foot">Losing costs nothing: try as often as you like.</p>' : stars < 3 ? `<p class="foot">Third star: score twice as much as ${name} (${(2 * rival).toLocaleString()} in this match).</p>` : ''}${next && !had ? `<div class="unlock"><img src="${heroImg(next)}" alt=""/><span>Next rival: <b>${esc(next.name)}</b>!</span></div>` : ''}`,
      buttons: `${next ? `<button class="btn primary" id="b-rnext">Next: ${esc(next.name)}</button>` : ''}<button class="btn ${next ? 'secondary' : 'primary'}" id="b-ragain">${stars ? 'Play Again' : 'Try Again'}</button><button class="btn secondary" id="b-rtrail">Rival Trail</button>`,
      wire: () => {
        const leave = () => { closeView(true); };
        on('#b-rnext', () => { leave(); rivalIntro(i + 1); });
        on('#b-ragain', () => { const pick = app.duelRun!.picks[0]; closeView(); startMatch(i, pick); });
        on('#b-rtrail', () => { leave(); app.duelRun = null; rivalTrail(); });
      },
    };
  }

  return { rivalTrail, rivalIntro, matchOver };
}
export type RivalScreens = ReturnType<typeof createRivalScreens>;
