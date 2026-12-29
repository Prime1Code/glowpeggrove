// The Rival Trail's screens: the eleven stations, a rival's introduction, the player's hero, and what a match brought.
// The match itself is a duel (src/duelscreens.ts). Made by main.ts, which hands over what the screens share as `app`.

import { LEVELS } from './levels';
import { heroById, heroImg } from './heroes';
import { withTrailHint } from './balltrails';
import { MASTERY_NAMES } from './bosses';
import { levelCard, masterySheet, roman } from './levelcard';
import { STATIONS, STAR_FACTOR, matchStars, roundRule, rivalStars, rivalMasteryDone, rivalMasteryOpen, allRivalsBeaten, stationOpen } from './rivaltrail';
import type { App } from './main';
import type { DuelScreens } from './duelscreens';

export function createRivalScreens(app: App & DuelScreens) {
  const { BG, RANDOM, backBtn, closeView, esc, h, heroCards, joinsText, modesScreen, on, persist, profile, renderer, resolveHero, toast, ui, startDuelRound } = app;
  /** the hero last chosen on the trail (while the game is open) */
  let lastPick = '';

  function rivalTrail() {
    app.mode = 'duel';
    const p = profile();
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel levels">
        <h2>Rival Trail</h2>
        <div class="level-grid">${STATIONS.map((s, i) => {
          const n = rivalStars(p, s.hero);
          const card = levelCard({
            i, num: i + 1, hero: s.hero, bg: `${BG}${LEVELS[s.level].theme.bg}_thumb.webp`, name: heroById(s.hero).name, sub: esc(s.rule.short), locked: !stationOpen(p, i),
            note: n ? 'Beaten' : 'New!', stars: n, starsTitle: starGoals(s.hero, 0).join(' / '), mastery: { open: rivalMasteryOpen(p, s.hero), done: rivalMasteryDone(p, s.hero) },
          });
          return i === STATIONS.length - 1 ? withTrailHint(card, p, 'rivals') : card;
        }).join('')}</div>
        <div class="foot">Beat a hero to unlock the next rival. Clear a level with a high score to earn up to 3 stars.</div>
      </div></div>`);
    on('#b-back', modesScreen);
    ui.querySelectorAll<HTMLElement>('.level-card').forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.i);
      if (el.dataset.locked) { toast(`Beat ${heroById(STATIONS[i - 1].hero).name} first!`); return; }
      challenge(i);
    }));
  }
  /** what each star of a match asks for */
  const starGoals = (hero: string, tier: number) => ['Win the match', 'Win both rounds', tier ? `Both rounds and ${STAR_FACTOR[tier]} times the points of ${heroById(hero).name}` : `Twice as many points as ${heroById(hero).name}`];
  /** The mastery tier first (once one is open), then the rival. */
  function challenge(i: number) {
    const p = profile(), hero = STATIONS[i].hero;
    masterySheet({ ui, toast, name: heroById(hero).name, open: rivalMasteryOpen(p, hero), done: rivalMasteryDone(p, hero), go: (m) => rivalIntro(i, m),
      line: (m) => m ? `Weighs ${['', 'twice', 'four times', 'eight times'][m]} as many shots · third star at ${STAR_FACTOR[m]} times the points` : 'The rival as it is · third star at twice the points' });
  }

  /** Before a match: who it is, the house rule and what the stars ask for. */
  function rivalIntro(i: number, tier: number) {
    const s = STATIONS[i], hr = heroById(s.hero), L = LEVELS[s.level];
    renderer.setTheme(L);
    h(`<div class="screen">
      <div class="panel">
        <h2>${i + 1}. ${esc(hr.name)}</h2>
        <p class="foot" style="margin:-8px 0 16px"><b>${MASTERY_NAMES[tier]}</b> · ${esc(L.name)} · two rounds</p>
        <div class="intro-hero">
          <img src="${heroImg(hr)}" alt=""/>
          <div>
            <h3>${esc(hr.name)}, ${esc(app.rivalTitle(s.hero))}</h3>
            <p><i>“${esc(s.quote)}”</i></p>
            <p>House rule for both of you: <b style="color:var(--orange)">${esc(s.rule.short)}</b>. ${esc(s.rule.text)}</p>
            <p class="star-goals">${starGoals(s.hero, tier).map((t, k) => `<span>${'<i class="star on"></i>'.repeat(k + 1)} ${t}</span>`).join('')}</p>
          </div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn secondary" id="b-back">Back</button>
          <button class="btn primary" id="b-go">Choose your Hero</button>
        </div>
      </div></div>`);
    on('#b-back', rivalTrail);
    on('#b-go', () => rivalHero(i, tier));
  }

  function rivalHero(i: number, tier: number) {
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
    on('#b-back', () => rivalIntro(i, tier));
    const cards = ui.querySelectorAll<HTMLElement>('.hero-card');
    cards.forEach((el) => el.addEventListener('click', () => {
      if (el.dataset.locked === 'true') { toast(`${joinsText(el.dataset.id!)} of the Hero Trail.`); return; }
      sel = el.dataset.id!;
      cards.forEach((c) => c.classList.toggle('sel', c === el));
    }));
    on('#b-go', () => { lastPick = sel; startMatch(i, sel, tier); });
  }
  function startMatch(i: number, pick: string, tier: number) {
    const s = STATIONS[i];
    app.duelRun = { level: s.level, levelPick: s.level, picks: [pick, s.hero], heroes: [resolveHero(pick), s.hero], names: ['You', heroById(s.hero).name], round: 1, rounds: [], masteryTier: tier, station: i, rule: roundRule(s) };
    startDuelRound();
  }

  /** A match is over: its stars go into the profile. Returns what the results card shows for it. */
  function matchOver(i: number, tier: number, rounds: [number, number][]) {
    const p = profile(), s = STATIONS[i], name = esc(heroById(s.hero).name), stars = matchStars(rounds, tier), had = rivalStars(p, s.hero), hadAll = allRivalsBeaten(p);
    const openBefore = rivalMasteryOpen(p, s.hero);
    if (p && stars) {
      if (stars > had) p.rivals.stars[s.hero] = stars;
      if (stars === 3) p.rivals.mastery[s.hero] = Math.max(rivalMasteryDone(p, s.hero), tier);
      persist();
    }
    const opened = rivalMasteryOpen(p, s.hero) > openBefore ? rivalMasteryOpen(p, s.hero) : 0;
    const rival = rounds.reduce((a, r) => a + r[1], 0), me = rounds.reduce((a, r) => a + r[0], 0);
    const complete = !hadAll && allRivalsBeaten(p), next = stars > 0 && i + 1 < STATIONS.length ? heroById(STATIONS[i + 1].hero) : null;
    return {
      heading: complete ? 'Rival Trail Complete!' : stars ? `${name} is Beaten!` : me === rival ? "It's a Draw!" : `${name} Wins!`,
      stars: `<div class="stars-row">${['Match', 'Both rounds', tier ? `${STAR_FACTOR[tier]} × points` : 'Twice the points'].map((t, k) => `<div class="star-slot"><i class="star ${k < stars ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${t}</small></div>`).join('')}</div>${stars > had && had ? '<div class="newbest">New Stars!</div>' : ''}`,
      lines: `${complete ? `<p class="all-done">All ${STATIONS.length} rivals beaten.</p>` : ''}${!stars ? '<p class="foot">Losing costs nothing: try as often as you like.</p>' : stars < 3 ? `<p class="foot">Third star: ${tier ? `win both rounds and score ${STAR_FACTOR[tier]} times` : 'score twice'} as much as ${name} (${Math.ceil(STAR_FACTOR[tier] * rival).toLocaleString()} in this match).</p>` : ''}${opened ? `<div class="unlock"><span class="mchip done big">${roman(opened)}</span><span><b>${MASTERY_NAMES[opened]}</b> is open against ${name}!</span></div>` : ''}${next && !had ? `<div class="unlock"><img src="${heroImg(next)}" alt=""/><span>Next rival: <b>${esc(next.name)}</b>!</span></div>` : ''}`,
      buttons: `${next ? `<button class="btn primary" id="b-rnext">Next: ${esc(next.name)}</button>` : ''}<button class="btn ${next ? 'secondary' : 'primary'}" id="b-ragain">${stars ? 'Play Again' : 'Try Again'}</button><button class="btn secondary" id="b-rtrail">Rival Trail</button>`,
      wire: () => {
        const leave = () => { closeView(true); };
        on('#b-rnext', () => { leave(); app.duelRun = null; rivalTrail(); challenge(i + 1); });
        on('#b-ragain', () => { const pick = app.duelRun!.picks[0]; closeView(); startMatch(i, pick, tier); });
        on('#b-rtrail', () => { leave(); app.duelRun = null; rivalTrail(); });
      },
    };
  }

  return { rivalTrail, matchOver };
}
export type RivalScreens = ReturnType<typeof createRivalScreens>;
