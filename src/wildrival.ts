// Wildwood Run: a rival on the way (a hero played by the computer). One stands beside a trail in each season (a Wayside
// Rival), and now and then one steps onto the trail (an ambush). The player may walk on; who takes the challenge puts
// up 3 to 5 balls (by the rival's strength) and plays one round of 3 balls each. The run's state is saved before every screen, so closing the game
// never loses a stake twice and never skips a relic owed. Made by createWildwoodScreens (wildscreens.ts), `w`.

import type { GameResult, LevelExtras } from './GameView';
import type { DuelSide } from './game/rules';
import { heroById, heroImg } from './heroes';
import { levelById } from './bosses';
import { audio } from './audio';
import { addFieldPart, type Mods } from './game/mods';
import { RIVAL_STYLES, STRENGTHS } from './rivals';
import { STATIONS } from './rivaltrail';
import { confetti, fmt, heroMedal } from './screenctx';
import { DUEL_COLORS } from './viewshared';
import { wareInner } from './relicmarkup';
import {
  RIVAL_BALLS, RIVAL_LEGEND_SALT, RIVAL_SALT, choiceCount, count, curseField, fieldSources, relicById, relicChoices, rivalBalls, rivalLegend, rivalStake, rivalStrength, storeStrength, readStrength, runMods, runSeed,
  type RunState,
} from './wildwood';
import type { WildCore } from './wildscreens';
import type { WildShop } from './wildshop';

/** what a rival says: beside the trail, stepping onto it, and as they take their relic */
const WORDS: Record<string, [string, string, string]> = {
  thistle: ['Three balls each, under the open sky?', 'The stars said you would come this way.', 'The stars had already told me.'],
  lumi: ['Dance with me. Three balls each.', 'You walk so heavily. Let us float a little!', 'A fine dance. One relic, for the music.'],
  ember: ['Three balls each. Now!', 'Stop! I am bored, and you have balls.', 'Too slow! One relic, hurry up.'],
  grumble: ['Three balls each. Something will break.', 'This is my trail. Play for it.', 'Boom. One relic for me.'],
  bog: ['Sit down a while. Three balls each.', 'Hush, you scare the fish. Well, now you must play.', 'A good catch today. One relic, please.'],
  mossbeard: ['Three balls each, no hurry.', 'The roots told me someone was coming.', 'What falls here feeds the forest. One relic.'],
  starmane: ['Something in your bag glitters. Three balls each?', 'What glitters there in your bag?', 'Beautiful. One of them comes with me.'],
  fennick: ['I need three balls. How many do you need?', 'I had you in my sights for a while.', 'Right on target. One relic, as agreed.'],
  nyx: ['Three balls each. What are you afraid of?', 'You did not hear me coming, did you?', 'A deal is a deal. One relic, you choose which.'],
  brine: ['Three balls each, and no whining!', 'Ahoy! Toll to pay on this trail!', 'My share of the treasure. One relic!'],
  roxy: ['Three balls each. Feeling lucky?', 'Heads or tails? No, better: you or me.', 'Luck was mine today. One relic, you choose.'],
};

export function createWildRival(w: WildCore & WildShop) {
  const { c, confirmPick, esc, h, mapScreen, on, relicChips, resumeRun, run, runBar, save, wildMenu, wireChips } = w;
  const name = (id: string) => esc(heroById(id).name);
  const face = (id: string) => `<img src="${heroImg(heroById(id))}" alt="" class="round"/>`;
  const known = (R: RunState) => R.relics.filter((id) => relicById(id));

  const ballsText = (R: RunState) => (rivalBalls(R) > RIVAL_BALLS ? `${RIVAL_BALLS} balls for you, ${rivalBalls(R)} for the rival` : `${RIVAL_BALLS} balls each`);

  /** What a match is about, as rows (the map's dialog and the challenge itself). `f`: the step the trail leads to. */
  function rivalRows(hero: string, f: number) {
    const R = run(), style = RIVAL_STYLES[hero], s = rivalStrength(f), stake = rivalStake(s);
    return `<div class="wm-rows">
      <div><span>Rival</span><span>${name(hero)}, ${esc(style?.title ?? heroById(hero).title)}</span></div>
      <div><span>Strength</span><b>${STRENGTHS[s].name}</b></div>
      <div><span>Match</span><span>One round, ${ballsText(R)}. Your relics and skills count.</span></div>
      <div><span>Your stake</span><span>${count(stake, 'ball')}${R.balls > stake ? `: ${R.balls} → ${R.balls - stake}` : ''}</span></div>
      <div><span>Win</span><span>Your ${stake} balls come back. Choose a relic, Rare or better</span></div>
      <div class="wm-legend"><span>Legendary</span><span>✦ ${Math.round(rivalLegend(s) * 100)}% chance of a Legendary relic among them</span></div>
      <div><span>Lose</span><span>You give up one relic of your choice and get 1 ball back</span></div></div>`;
  }
  /** The challenge on the way: `ambush` if the rival stepped onto the trail. `walk`: the player walks on. */
  function rivalAsk(hero: string, f: number, ambush: boolean, take: () => void, walk: () => void) {
    const said = WORDS[hero]?.[ambush ? 1 : 0], words = rivalBalls(run()) > RIVAL_BALLS ? said?.replace('Three balls each', 'Three balls for you, four for me') : said;
    const box = document.createElement('div');
    box.className = 'screen wconfirm wm-dlg';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box infobox"><div class="wm-head">${face(hero)}<div><div class="kick">${ambush ? `${name(hero)} steps onto the trail` : 'A rival at the wayside'}</div><h3>${ambush ? 'Ambush!' : name(hero)}</h3></div></div>
      ${words ? `<p><i>“${esc(words)}”</i></p>` : ''}${rivalRows(hero, f)}
      <div class="row"><button class="btn primary wc-take">Take the Challenge</button><button class="btn secondary wc-walk">Walk on</button></div></div>`;
    c.ui.querySelector('.wconfirm.wm-dlg')?.remove();
    c.ui.appendChild(box);
    if (ambush) audio.play('gem', { volume: 0.5, rate: 0.6 });
    box.querySelector<HTMLElement>('.wc-take')!.addEventListener('click', () => { box.remove(); take(); });
    box.querySelector<HTMLElement>('.wc-walk')!.addEventListener('click', () => { box.remove(); walk(); });
    box.querySelector<HTMLElement>('.wc-take')!.focus();
  }

  /** The challenge is taken: the stake is paid and the match belongs to the run until it is settled. */
  function rivalTake(hero: string, f: number) {
    const R = run();
    // one of the rival's own levels, always the same one at this place
    const own = STATIONS.find((s) => s.hero === hero)?.level ?? 0;
    const s = rivalStrength(f);
    R.balls -= rivalStake(s);
    R.match = { hero, strength: storeStrength(s), level: own };
    save();
    rivalPlay();
  }
  function rivalPlay() {
    const R = run(), M = R.match!, L = levelById(M.level), seed = runSeed();
    // the pegs and the bucket are the same for both: what the run's relics and skills put on the field is there for
    // the rival too; everything else counts for its owner alone. A shrine's rest still waits for the next level.
    const calm: RunState = { ...R, warm: false }, field: Partial<Mods> = {};
    for (const s of fieldSources(calm)) addFieldPart(field, s.part);
    const extra: LevelExtras = {
      seed, mods: field, carry: true, relics: relicChips(R), label: 'Wildwood · Rival',
      intro: [heroById(M.hero).name, `One round, ${ballsText(R)}`],
    };
    c.startExtraLevel(L, R.hero, 'wild', extra, rivalEnd, {
      run: R.seed, exit: () => { c.leaveLevel(); wildMenu(); },
      duel: {
        heroes: [R.hero, M.hero], names: ['You', heroById(M.hero).name], first: 0, round: 1, rival: { side: 1, shots: STRENGTHS[readStrength(M.strength)].shots },
        own: { balls: [RIVAL_BALLS, rivalBalls(R)], mods: [runMods(calm), {}], curses: [curseField(R), {}] },
      },
    });
  }

  function rivalEnd(r: GameResult) {
    const R = run(), M = R.match!, strength = readStrength(M.strength), me = r.duel?.[0], they = r.duel?.[1], a = me?.score ?? 0, b = they?.score ?? 0;
    const won = a > b, tie = a === b, lines: string[] = [], coins = me?.coins ?? 0;
    if (coins) { R.coins += coins; lines.push(`+${count(coins, 'coin')} from gold pegs`); }
    if (won || tie) {
      R.balls += rivalStake(strength);
      R.match = undefined;
      lines.push(`Your stake is back: ${count(R.balls, 'ball')}`);
      if (won) R.pending = { kind: 'relic', choices: relicChoices(R, choiceCount(R, 'level', RIVAL_SALT), true, RIVAL_SALT, rivalLegend(strength), [], RIVAL_LEGEND_SALT), rare: true, rival: true };
    } else {
      R.balls += 1;
      lines.push(`You get 1 ball back: ${count(R.balls, 'ball')}`);
      // (relics this build does not know cannot be given up: they stay in the save)
      if (known(R).length) M.lost = true; else R.match = undefined;
    }
    save();
    if (me) c.record('rivals', R.hero, { ...r, won, stats: me.stats });
    const row = (i: 0 | 1, id: string, who: string, d: DuelSide | undefined) => `<tr class="${(i === 0 ? won : !won && !tie) ? 'win' : ''}" style="--pc:${DUEL_COLORS[i]}">
      <th><img src="${heroImg(heroById(id))}" alt=""/><span><b>${who}</b><small>${name(id)}</small></span></th><td class="tot">${fmt(d?.score ?? 0)}</td></tr>
      <tr class="sub"><td colspan="2"><b class="or">Orange ${d?.stats.orange ?? 0}</b> · Pegs ${d?.stats.pegsHit ?? 0} · Best shot ${fmt(d?.stats.biggestShot ?? 0)} · Free balls ${d?.stats.freeBalls ?? 0}</td></tr>`;
    h(`<div class="screen results ${won ? 'win' : 'lose'}">
        ${won ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          ${heroMedal(heroById(won || tie ? R.hero : M.hero))}
          <div class="ribbon"><span>${won ? `${name(M.hero)} is Beaten!` : tie ? "It's a Draw!" : `${name(M.hero)} Wins!`}</span></div>
          <div class="level-name">${esc(levelById(M.level).name)}</div>
          <table class="duel-table"><tbody>${row(0, R.hero, 'You', me)}${row(1, M.hero, name(M.hero), they)}</tbody></table>
          <div class="run-log">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
          <div class="row"><button class="btn primary" id="b-wnext">${won ? 'Choose a Relic' : M.lost ? 'Give up a Relic' : 'Walk on'}</button></div>
        </div></div>`);
    if (won) audio.play('win', { volume: 0.4 });
    on('#b-wnext', () => { c.leaveLevel(); resumeRun(); });
  }

  /** A match lost: the rival takes one relic, the player chooses which. */
  function rivalGive() {
    const R = run(), M = R.match!, mine = known(R);
    if (!mine.length) { R.match = undefined; save(); mapScreen(); return; }
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:820px">
          <h2>Give up a Relic</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">${WORDS[M.hero] ? `<i>“${esc(WORDS[M.hero][2])}”</i><br/>` : ''}${name(M.hero)} takes the relic you choose. It is gone for the rest of this run.</p>
          <div class="shop-wares">${mine.map((id) => `<button class="ware r${relicById(id)!.rarity}" data-id="${id}">${wareInner(id)}</button>`).join('')}</div>
        </div></div>`);
    wireChips();
    c.ui.querySelectorAll<HTMLElement>('.ware').forEach((el) => el.addEventListener('click', () => confirmPick(el, 'Give it up', () => {
      const id = el.dataset.id!;
      if (R.match !== M || !R.relics.includes(id)) return;
      R.relics = R.relics.filter((x) => x !== id);
      R.match = undefined;
      R.log.push(`${heroById(M.hero).name} took ${relicById(id)!.name}`);
      save(); mapScreen();
    })));
  }
  /** A match not settled yet: played again from its start, or the relic owed. */
  const rivalResume = () => (run().match!.lost ? rivalGive() : rivalPlay());

  return { rivalRows, rivalAsk, rivalTake, rivalResume, rivalFace: face };
}
