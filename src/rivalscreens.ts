// The Rival Trail's screens: the eleven stations, a rival's introduction, the player's hero, and what a match brought.
// The match itself is a duel (src/duelscreens.ts). Made by main.ts, which hands over what the screens share as `app`.

import { LEVELS } from './levels';
import { heroById, heroImg } from './heroes';
import { withTrailHint } from './balltrails';
import { levelCard, choiceSheet, roman } from './levelcard';
import { STATIONS, HARD, TRAIL_LEVELS, tierOf, trailShots, matchStars, roundRule, rivalStars, rivalMasteryDone, rivalMasteryOpen, allRivalsBeaten, stationOpen } from './rivaltrail';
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
  const starGoals = (hero: string, level: number) => {
    const { star } = TRAIL_LEVELS[level], name = heroById(hero).name;
    return ['Win the match', 'Win both rounds', star < 2 ? `Both rounds and ${star} times the points of ${name}` : `Twice as many points as ${name}`];
  };
  /** The level of difficulty first, then the rival. */
  function challenge(i: number) {
    const p = profile(), hero = STATIONS[i].hero, open = rivalMasteryOpen(p, hero), done = rivalMasteryDone(p, hero);
    choiceSheet({ ui, toast, name: heroById(hero).name, go: (level) => rivalIntro(i, level), rows: TRAIL_LEVELS.map((l, k) => {
      const tier = tierOf(k);
      return { chip: roman(tier) || l.name[0], name: l.name, mastery: tier > 0, done: tier > 0 ? tier <= done : k === HARD && done >= 0, needs: tier > open ? TRAIL_LEVELS[k - 1].name : '',
        line: `Weighs ${trailShots(STATIONS[i], k)} shots${l.extra ? ` · +${l.extra} ball` : ''} · ★★★ at ${l.star}× the points` };
    }) });
  }

  /** Before a match: who it is, the house rule and what the stars ask for. */
  function rivalIntro(i: number, level: number) {
    const s = STATIONS[i], hr = heroById(s.hero), L = LEVELS[s.level];
    renderer.setTheme(L);
    h(`<div class="screen">
      <div class="panel">
        <h2>${i + 1}. ${esc(hr.name)}</h2>
        <p class="foot" style="margin:-8px 0 16px"><b>${TRAIL_LEVELS[level].name}</b> · ${esc(L.name)} · two rounds${TRAIL_LEVELS[level].extra ? ` · ${esc(hr.name)} has ${TRAIL_LEVELS[level].extra} ball more in each` : ''}</p>
        <div class="intro-hero">
          <img src="${heroImg(hr)}" alt=""/>
          <div>
            <h3>${esc(hr.name)}, ${esc(app.rivalTitle(s.hero))}</h3>
            <p><i>“${esc(s.quote)}”</i></p>
            <p>House rule for both of you: <b style="color:var(--orange)">${esc(s.rule.short)}</b>. ${esc(s.rule.text)}</p>
            <p class="star-goals">${starGoals(s.hero, level).map((t, k) => `<span>${'<i class="star on"></i>'.repeat(k + 1)} ${t}</span>`).join('')}</p>
          </div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn secondary" id="b-back">Back</button>
          <button class="btn primary" id="b-go">Choose your Hero</button>
        </div>
      </div></div>`);
    on('#b-back', rivalTrail);
    on('#b-go', () => rivalHero(i, level));
  }

  function rivalHero(i: number, level: number) {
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
    on('#b-back', () => rivalIntro(i, level));
    const cards = ui.querySelectorAll<HTMLElement>('.hero-card');
    cards.forEach((el) => el.addEventListener('click', () => {
      if (el.dataset.locked === 'true') { toast(`${joinsText(el.dataset.id!)} of the Hero Trail.`); return; }
      sel = el.dataset.id!;
      cards.forEach((c) => c.classList.toggle('sel', c === el));
    }));
    on('#b-go', () => { lastPick = sel; startMatch(i, sel, level); });
  }
  function startMatch(i: number, pick: string, level: number) {
    const s = STATIONS[i];
    app.duelRun = { level: s.level, levelPick: s.level, picks: [pick, s.hero], heroes: [resolveHero(pick), s.hero], names: ['You', heroById(s.hero).name], round: 1, rounds: [], masteryTier: tierOf(level), trailLevel: level, station: i, rule: roundRule(s) };
    startDuelRound();
  }

  /** A match is over: its stars go into the profile. Returns what the results card shows for it. */
  function matchOver(i: number, level: number, rounds: [number, number][]) {
    const p = profile(), s = STATIONS[i], name = esc(heroById(s.hero).name), stars = matchStars(rounds, level), had = rivalStars(p, s.hero), hadAll = allRivalsBeaten(p);
    const { star } = TRAIL_LEVELS[level], openBefore = rivalMasteryOpen(p, s.hero);
    if (p && stars) {
      if (stars > had) p.rivals.stars[s.hero] = stars;
      if (stars === 3 && level >= HARD) p.rivals.mastery[s.hero] = Math.max(rivalMasteryDone(p, s.hero), tierOf(level));
      persist();
    }
    const opened = rivalMasteryOpen(p, s.hero) > openBefore ? rivalMasteryOpen(p, s.hero) : 0;
    const rival = rounds.reduce((a, r) => a + r[1], 0), me = rounds.reduce((a, r) => a + r[0], 0);
    const complete = !hadAll && allRivalsBeaten(p), next = stars > 0 && i + 1 < STATIONS.length ? heroById(STATIONS[i + 1].hero) : null;
    return {
      heading: complete ? 'Rival Trail Complete!' : stars ? `${name} is Beaten!` : me === rival ? "It's a Draw!" : `${name} Wins!`,
      stars: `<div class="stars-row">${['Match', 'Both rounds', star < 2 ? `${star} × points` : 'Twice the points'].map((t, k) => `<div class="star-slot"><i class="star ${k < stars ? 'on' : ''}" style="animation-delay:${0.5 + k * 0.28}s"></i><small>${t}</small></div>`).join('')}</div>${stars > had && had ? '<div class="newbest">New Stars!</div>' : ''}`,
      lines: `${complete ? `<p class="all-done">All ${STATIONS.length} rivals beaten.</p>` : ''}${!stars ? '<p class="foot">Losing costs nothing: try as often as you like.</p>' : stars < 3 ? `<p class="foot">Third star: ${star < 2 ? `win both rounds and score ${star} times` : 'score twice'} as much as ${name} (${Math.ceil(star * rival).toLocaleString()} in this match).</p>` : ''}${opened ? `<div class="unlock"><span class="mchip done big">${roman(opened)}</span><span><b>${TRAIL_LEVELS[HARD + opened].name}</b> is open against ${name}!</span></div>` : ''}${next && !had ? `<div class="unlock"><img src="${heroImg(next)}" alt=""/><span>Next rival: <b>${esc(next.name)}</b>!</span></div>` : ''}`,
      buttons: `${next ? `<button class="btn primary" id="b-rnext">Next: ${esc(next.name)}</button>` : ''}<button class="btn ${next ? 'secondary' : 'primary'}" id="b-ragain">${stars ? 'Play Again' : 'Try Again'}</button><button class="btn secondary" id="b-rtrail">Rival Trail</button>`,
      wire: () => {
        const leave = () => { closeView(true); };
        on('#b-rnext', () => { leave(); app.duelRun = null; rivalTrail(); challenge(i + 1); });
        on('#b-ragain', () => { const pick = app.duelRun!.picks[0]; closeView(); startMatch(i, pick, level); });
        on('#b-rtrail', () => { leave(); app.duelRun = null; rivalTrail(); });
      },
    };
  }

  return { rivalTrail, matchOver };
}
export type RivalScreens = ReturnType<typeof createRivalScreens>;
