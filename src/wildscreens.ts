// The Wildwood Run screens: menu, map, levels, shop, shrine, relics, the Skill Tree, and Wildwood Co-op (a run
// played by two friends in an online room, each on their own device).

import type { TrailId } from './render/trailfx';
import type { GameResult, LevelExtras } from './GameView';
import type { OnlineDuel } from './net/online';
import type { NetMsg } from './net/room';
import { levelById } from './bosses';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import {
  loadWild, saveWild, newRun, runMods, levelTarget, relicChoices, LEGEND_CHANCE, SHRINE_LEGEND_CHANCE, canBuySkill, relicById, runFx, bookFx, fxName, runRewards, sourceName, levelStartBalls, wonRewards, gain, count,
  levelPicks, foundRelics, RELICS, type Relic, curseById, NODE_INFO, SKILLS, MASTERY_TIERS, PROGRESS_STEPS, shrineRestBalls, choiceCount,
  type WildBook, type MapNode, type LevelRecord, type RunState, type Wayside,
  runSeed, tierIndex, WAYSIDE_INFO, waysOn, wayKey, trailKey, ambushOn, rivalReady, rivalNeeds, rivalStrength, supplyPrice, BALLS_PRICE,
} from './wildwood';
import { WildMap, SEASONS, seasonOf, NODE_ART, PEG_ART, type MapPick } from './wildview';
import { closeOn, confetti, fmt, heroMedal, type Ctx } from './screenctx';
import { chipTip, glyphArt, glyphHtml } from './viewshared';
import type { ReplayScreens } from './replayscreens';
import type { SaveSlot } from './storage';
import { createWildShop, type WildShop } from './wildshop';
import { createWildCoop, type WildCoop, type CoopState } from './wildcoop';
import { createWildTree, type WildTree } from './wildtree';
import { createWildRival } from './wildrival';

/** Wildwood co-op: the room with the friend, as main.ts hands it over. */
export interface CoopLink {
  host: boolean;
  /** host: the friend may pick the heroes this player has unlocked (ticked before the room was opened) */
  share: boolean;
  /** the friend's name */
  partner: string;
  send(m: NetMsg): void;
  /** the game link of a level played together */
  duel(rid: string): OnlineDuel;
  /** the ball trail the friend wears (worn on their balls in a level played together) */
  partnerTrail(): TrailId;
  /** the friend's connection is gone for now */
  away(): boolean;
  /** leave the room (back to the Multiplayer menu) */
  leave(msg?: string): void;
  /** the room is still the one this link was made for */
  live(): boolean;
}

/** What createWildwoodScreens shares with the files of its shop and shrine, co-op and Skill Tree screens (`Wild`):
 *  its own part, and what those files make. */
export interface WildCore {
  c: Ctx;
  h: Ctx['h'];
  on: Ctx['on'];
  toast: Ctx['toast'];
  esc: Ctx['esc'];
  $: <T extends HTMLElement = HTMLElement>(sel: string) => T;
  book: WildBook;
  co: CoopState | null;
  again: string | null;
  helpedOut: string | null;
  treeFrom: 'start' | 'run' | 'coop';
  wmap: WildMap | null;
  me(): SaveSlot;
  run(): RunState;
  save(): void;
  wildMenu(): void;
  /** the book's numbers (Seeds of Light, wins, best progress) as the Wildwood menu shows them */
  bookStats(mastery?: boolean): string;
  /** the Relic Collection; `back` leads back to where it was opened */
  relicCollection(back?: () => void): void;
  startRun(): void;
  leaveTree(): void;
  wildHeroPick(first?: string): void;
  /** a hero this player may pick: unlocked on their own Hero Trail, or (co-op guest) shared by the host */
  heroOpen(id: string): boolean;
  resumeRun(): void;
  relicChip(id: string): string;
  curseChip(id: string): string;
  relicChips(R: RunState): string | undefined;
  runBar(map?: boolean): string;
  wireChips(): void;
  nodeName(n: MapNode): string;
  bossName(n: MapNode): string;
  mapScreen(sel?: { f: number; i: number } | null): void;
  playNode(n: MapNode): void;
  levelEnd(n: MapNode, r: GameResult, idP: Promise<string | null>, joint?: { target: number; team: number }): void;
}
export type Wild = WildCore & WildShop & WildCoop & WildTree;

export function createWildwoodScreens(c: Ctx, rp: ReplayScreens) {
  const { h, on, toast, esc } = c;
  const { $ } = c;
  /** the active profile (the menus are only reached with one) */
  const me = () => c.profile()!;
  const { recorder, finishRecording, replayRowHTML, wireReplayRow } = rp;

  // ======================= Wildwood Run =======================
  // (loaded whenever its menu or tree opens)
  let book!: WildBook;
  const save = () => { saveWild(me(), book); if (co?.id) coopSend(); };
  /** the run being played: the co-op run while a friend's room is open, else the book's own */
  const run = () => (co ? book.coopRun!.run : book.run!);
  /** Wildwood co-op (null: playing alone) */
  let co: CoopState | null = null;

  /** The book's numbers at the top of the Wildwood menu (alone and in co-op): Seeds of Light, wins, best progress. */
  function bookStats(mastery = true) {
    // steps cleared: the save keeps the step a run reached (the boss counts as reached even when it won), so a won run
    // stands for all of them and otherwise the step the best run ended on was not cleared
    const bestDone = book.wins > 0 ? PROGRESS_STEPS : Math.max(0, Math.min(PROGRESS_STEPS - 1, book.bestProgress - 1));
    return `<div class="daily-stats">
            <div><b>${book.seeds}✦</b><small>Seeds of Light</small></div>
            <div><b>${book.wins} / ${book.runs}</b><small>Wins / runs</small></div>
            <div><b>${bestDone ? `${bestDone}/${PROGRESS_STEPS}` : '–'}</b><small>Best progress</small></div>
            ${mastery && tierIndex(book.mastery) >= 0 ? `<div><b>${MASTERY_TIERS[tierIndex(book.mastery)].name}</b><small>${MASTERY_TIERS[tierIndex(book.mastery)].title} · new runs</small></div>` : ''}
          </div>`;
  }

  function wildMenu() {
    book = loadWild(me());
    const R = book.run;
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-panel" style="max-width:600px">
          <h2>Wildwood Run</h2>
          ${bookStats()}
          <div class="menu" style="margin:14px auto 0">
            ${R ? `<button class="btn primary" id="b-wcont">Continue</button><small class="mode-desc">Progress ${Math.max(1, R.progress + 1)}/${R.map.length} · ${R.balls} balls</small>` : ''}
            <button class="btn ${R ? 'secondary' : 'primary'}" id="b-wnew">${R ? 'Abandon &amp; Start New' : 'New Run'}</button>
            <button class="btn secondary" id="b-wcoll">Relic Collection</button>
          </div>
        </div></div>`);
    on('#b-back', c.modes);
    on('#b-wcont', () => resumeRun());
    on('#b-wcoll', () => relicCollection());
    on('#b-wnew', () => {
      const b = $('#b-wnew');
      if (book.run && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Sure? The run is lost'; return; }
      if (book.run) { endRun(false, true); }
      startRun();
    });
  }

  /** Every relic owned so far: the tiers of one relic share a row (tiers not found yet stay dim), single relics get a row each. */
  function relicCollection(back: () => void = wildMenu) {
    const found = new Set(foundRelics(book));
    const known = RELICS;
    const rows: Relic[][] = [];
    for (const r of known) {
      if (r.family) {
        if (rows.some((row) => row[0].family === r.family)) continue;
        const fam = known.filter((o) => o.family === r.family).sort((a, b) => (a.tier ?? 1) - (b.tier ?? 1));
        if (fam.some((o) => found.has(o.id))) rows.push(fam);
      } else if (found.has(r.id)) rows.push([r]);
    }
    rows.sort((a, b) => a[0].rarity - b[0].rarity || a[0].name.localeCompare(b[0].name));
    const total = RELICS.length, have = RELICS.filter((r) => found.has(r.id)).length;
    const card = (r: Relic) => `<div class="ware r${r.rarity} ${found.has(r.id) ? '' : 'unfound'}" ${found.has(r.id) ? '' : 'title="Not found yet"'}>${wareInner(r.id)}</div>`;
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel wild-panel" style="max-width:900px">
          <h2>Relic Collection</h2>
          <p class="foot" style="text-align:center;margin:-4px 0 12px">${have} of ${total} relics found. A relic counts once you have carried it on a run.</p>
          ${rows.length ? `<div class="coll-rows">${rows.map((row) => `<div class="coll-row${row.length > 1 ? ' fam' : ''}">${row.map(card).join('')}</div>`).join('')}</div>`
            : '<p class="foot" style="text-align:center">No relics yet. Pick one on a run and it shows up here.</p>'}
        </div></div>`);
    on('#b-back', back);
  }

  /** A new run starts in the Skill Tree: skills (and the mastery tier) are chosen before the hero sets out. */
  function startRun() {
    treeFrom = 'start';
    wildTree();
  }
  const heroOpen = (id: string) => c.heroUnlocked(id) || !!co?.hs.includes(id);
  /** Back from the Skill Tree opened on the map. */
  const leaveTree = () => resumeRun();

  function wildHeroPick(first?: string) {
    const twin = bookFx(book).has('twinSouls');
    // every hero is shown, the locked ones as ??? with the Hero Trail level they join in (as in the other hero picks)
    const heroes = HEROES.filter((x) => x.id !== first);
    const open = heroes.filter((x) => heroOpen(x.id));
    h(`<div class="screen">
        ${c.backBtn()}
        <div class="panel levels" style="max-width:900px">
          <h2>${first ? 'Your second soul' : 'Choose your hero'}</h2>
          ${twin ? `<p class="foot" style="margin:-4px 0 10px">Twin Souls: ${first ? `${esc(heroById(first).name)} travels with a second hero. Switch between them on the map.` : 'pick two heroes for this run.'}</p>` : ''}
          <div class="heroes">${open.length ? c.randomCard(false) : ''}${heroes.map((hr) => {
            const locked = !heroOpen(hr.id);
            return `<div class="hero-card ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}"><img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : esc(hr.name)}</b><small>${locked ? c.joinsText(hr.id) : esc(hr.title)}</small><span class="pw">${locked ? '???' : esc(hr.powerName)}</span></div></div>`;
          }).join('')}</div>
          ${co?.hs.some((id) => !c.heroUnlocked(id)) ? `<div class="foot">${esc(co.link.partner || 'Your friend')} shares their heroes with you for this run.</div>` : ''}
          ${open.length < heroes.length ? '<div class="foot">Unlock more heroes on the Hero Trail.</div>' : ''}
        </div></div>`);
    on('#b-back', first ? () => wildHeroPick() : co ? () => wildTree() : startRun);
    c.ui.querySelectorAll<HTMLElement>('.hero-card').forEach((el) => el.addEventListener('click', () => {
      let id = el.dataset.id!;
      if (el.dataset.locked === 'true') { c.toast(`${c.joinsText(id)} of the Hero Trail.`); return; }
      // Random (as in the other hero picks): drawn from the unlocked heroes (not the first soul) and named at once
      if (id === 'random') {
        if (!open.length) return;
        id = open[Math.floor(Math.random() * open.length)].id;
        const hr = heroById(id);
        setTimeout(() => c.toast(`Random hero: ${hr.name} · ${hr.powerName}`), 300);
      }
      if (twin && !first && open.length > 1) { wildHeroPick(id); return; }
      if (co) {
        // a co-op run: the room's seed (the friend's map is the same) and the mastery tier the host chose
        if (!co.nr || !co.id || co.gone) return;
        const keep = book.mastery;
        book.mastery = co.nr.mastery + 1; // the room's tier is an index (-1 off), the book keeps the tier's number
        const R = newRun(book, first ?? id, first ? id : undefined, co.nr.seed, false);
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
    // a match against a rival under way, or lost and the relic still owed
    if (R.match && !co) { rivalResume(); return; }
    if (R.playing) {
      const n = R.map[R.progress][R.node];
      // co-op: back at the stop, together or alone as the friend now stands
      if (co) { coopEnter(n); return; }
      playNode(n);
      return;
    }
    // at a Wayside Stop: its shop, or its shrine (not used yet); then the walk goes on from the map
    if (R.stop) { if (R.shop) shopScreen(); else shrineScreen(); return; }
    const kind = R.progress >= 0 ? R.map[R.progress][R.node].kind : null;
    if (R.shop && kind === 'shop') { shopScreen(); return; }
    mapScreen();
  }

  // a relic's or curse's name and text show in a tooltip over the chip: on a tap, and with a mouse on hover
  const relicChip = (id: string) => { const r = relicById(id); return r ? `<button class="relic r${r.rarity}" aria-label="${esc(`${r.name}: ${r.desc}`)}" data-tip="r${r.rarity}" data-name="${esc(r.name)}" data-label="${RARITY[r.rarity]}" data-desc="${esc(r.desc)}"${glyphArt(r.glyph) ? ` data-img="${esc(glyphArt(r.glyph)!)}"` : ''}>${glyphHtml(r.glyph)}</button>` : ''; };
  const curseChip = (id: string) => { const k = curseById(id); return k ? `<button class="relic curse" aria-label="${esc(`${k.name}: ${k.desc}`)}" data-tip="curse" data-name="${esc(k.name)}" data-label="Curse" data-desc="${esc(k.desc)}">${k.glyph}</button>` : ''; };
  const relicChips = (R: RunState) => R.relics.map(relicChip).join('') + R.curses.map(curseChip).join('') || undefined;
  const COINS_HELP = 'Coins are the run\'s money. Every cleared level pays 15 plus 2 for each step of Progress (elites 30 more), gold pegs pay too, and skipping a relic gives 15. Spend them in shops on relics, balls or a cleansing. They are gone when the run ends: Seeds of Light are what you keep.';
  const runBar = (map = false) => {
    const R = run(), hr = heroById(R.hero), h2 = R.hero2 ? heroById(R.hero2) : null;
    const N = R.map.length, masteryTier = tierIndex(R.mastery), step = Math.max(1, Math.min(N, R.progress + 1));
    const pips = Array.from({ length: N }, (_, k) => `<i class="${k < step ? 'on' : ''}${k === N - 1 ? ' boss' : ''}"></i>`).join('');
    return `<div class="run-bar">
      <span class="rb-heroes"><img src="${heroImg(hr)}" alt="" title="${esc(hr.name)}"/>${h2 ? `<button class="rb-swap" id="b-swap" ${map ? '' : 'disabled'} title="Twin Souls: switch to ${esc(h2.name)}"><img src="${heroImg(h2)}" alt=""/></button>` : ''}</span>
      <span class="rb-pill" id="rb-balls" title="Balls"><i class="ico-ball"></i><b>${R.balls}</b><small>balls</small></span>
      <span class="rb-pill gold" id="rb-coins" data-tip="coins" data-wide data-name="Coins" data-img="${PEG_ART.gold}" data-desc="${esc(COINS_HELP)}"><img class="ico-peg" src="${PEG_ART.gold}" alt=""/><b>${R.coins}</b><small>coins</small><button class="qm" id="b-coins" aria-label="What are coins?">?</button></span>
      ${masteryTier >= 0 ? `<span class="rb-mastery" tabindex="0" role="button" aria-label="${esc(`${MASTERY_TIERS[masteryTier].name}: ${MASTERY_TIERS.slice(0, masteryTier + 1).map((t) => `${t.title}: ${t.desc}`).join(' ')}`)}"
        data-tip="mastery" data-wide data-name="${esc(MASTERY_TIERS[masteryTier].name)}" data-label="This run" data-img="${PEG_ART.red}"
        data-desc="${esc(MASTERY_TIERS.slice(0, masteryTier + 1).map((t, k) => `${['I', 'II', 'III', 'IV', 'V'][k] ?? k + 1} · ${t.title}:|${t.desc}`).join('\n'))}"><img src="${PEG_ART.red}" alt=""/>${MASTERY_TIERS[masteryTier].name}</span>` : ''}
      ${R.shards ? `<span class="rb-pill" title="${esc(fxName(R, 'purplePrize', 'Purple Prize'))}: ${runFx(R).n('purplePrize') || 3} shards make a relic"><img class="ico-peg" src="${PEG_ART.purple}" alt=""/><b>${R.shards}</b><small>/${runFx(R).n('purplePrize') || 3} shards</small></span>` : ''}
      <span class="rb-progress" title="Progress ${step} of ${N}"><span><small class="rb-pw">Progress</small> <b>${step}</b><small>/${N}</small></span><span class="pips">${pips}</span></span>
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
    tip = chipTip(el, c.ui); tipFor = el;
  };
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  document.addEventListener('pointerdown', (e) => { if (tip && !(e.target as HTMLElement).closest?.('[data-tip]')) hideTip(); }, true);
  addEventListener('resize', hideTip);
  document.addEventListener('scroll', hideTip, true);
  function wireChips() {
    tip = tipFor = null; // a new screen: the old tooltip went with the old one
    // relic and curse chips, and in the run bar the coins and the mastery tier: a tooltip on hover, tap or keyboard focus
    c.ui.querySelectorAll<HTMLElement>('.relic[data-tip], .run-bar [data-tip]').forEach((el) => {
      el.addEventListener('click', (e) => { e.stopPropagation(); if (tipFor === el && !hover.matches) hideTip(); else showTip(el); });
      el.addEventListener('mouseenter', () => { if (hover.matches) showTip(el); });
      el.addEventListener('mouseleave', () => { if (hover.matches && tipFor === el) hideTip(); });
      // focusin/focusout: also when the focus is on a button inside (the coins' ?)
      el.addEventListener('focusin', (e) => { if ((e.target as HTMLElement).matches(':focus-visible')) showTip(el); });
      el.addEventListener('focusout', () => { if (tipFor === el) hideTip(); });
    });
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
    const extra: [string, number][] = [['Finale bowl', v('bowl')], ['Ball bonus', v('ballBonus')], ['Aced', v('perfect')], ['Sharpshooter', v('sharpshooter')],
      ['Shields broken', v('shields')], ['Gold pegs', v('gold')], ['Bombs', v('bombs')], ['Boss damage', v('boss')], ['Orange rushes', v('rushes')], ['Whirlwinds', v('whirls')]];
    for (const [k, x] of extra) if (x) rows.push([k, fmt(x)]);
    return `<h4 class="wm-sh">Level stats</h4><div class="wm-stats">${rows.map(([k, x]) => `<div><span>${k}</span><b>${x}</b></div>`).join('')}</div>`;
  }

  function mapScreen(sel: MapPick | null = null) {
    if (c.levelOn()) { console.warn('the map was about to cover the running level, not shown'); return; }
    const R = run();
    // back from a Wayside Stop (its shop left, its shrine used or walked past): the player is on the trail again
    if (R.stop && !R.shop && !R.pending) R.stop = undefined;
    // a trail that does not lead on from here (never in play): forgotten, the player stands at their stop
    if (R.trail && (R.trail.f !== R.progress + 1 || !(R.progress < 0 ? R.map[0].map((_, k) => k) : R.map[R.progress][R.node].next).includes(R.trail.i))) R.trail = undefined;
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
    const art = (k: MapNode['kind'] | 'rival') => PEG_ART[NODE_ART[k as MapNode['kind']].peg];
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
    const M = new WildMap(R, { sel, bossName: bossName(boss), target: (n) => levelTarget(R, n), result: (f, i) => resultAt(f, i)?.score ?? null, onSelect: (p) => info(p, true), onWay: (f, i, w) => wayInfo(f, i, w) }, heroImg(heroById(R.hero)));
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
      const reward = shrine ? `+${shrineRestBalls(R)} balls, −1 curse, or a rare, epic or legendary relic (with a curse +30 coins)` : T.reward;
      let hh = `<div class="wm-head">${known ? `<img src="${art(n.kind)}" alt=""/>` : '<span class="wm-unknown">?</span>'}<div><div class="kick">${season.name} · ${n.kind === 'boss' ? 'Boss' : `Progress ${f + 1}/${R.map.length}`} · ${where}</div><h3>${known ? esc(nodeName(n)) : 'Hidden in the mist'}</h3></div></div>`;
      if (!known) hh += '<p>This season is still covered in mist. Reach it and you see what waits here.</p>';
      else {
        hh += `<p>${esc(NODE_INFO[n.kind].desc)}</p><div class="wm-rows">`;
        if (S && n.kind !== 'boss') hh += `<div><span>Map</span><span>${esc(S.name)}</span></div>`;
        if (rec) hh += `<div><span>Your score</span><b>${fmt(rec.score)}</b></div>`;
        if (rec && rec.target) hh += `<div><span>Score target then</span><span>${fmt(rec.target)} · ${rec.won ? 'reached ✦' : 'missed'}</span></div>`;
        else if (n.target && !rec) hh += `<div><span>Score target</span><b>${fmt(levelTarget(R, n))}</b></div>`;
        { const b = levelStartBalls(R, n); if (b.n) hh += `<div><span>${esc(sourceName(b, 'Relics'))}</span><span>${gain(b.n, 'ball')}</span></div>`; }
        hh += `<div><span>Reward</span><span>${reward}</span></div>${shrine ? legendRow() : ''}<div><span>Danger</span><span class="wm-risk">${shrine ? 'Only what you pay: 4 balls or a curse' : '☠'.repeat(T.risk) || '–'}</span></div>`;
        if (can) { const on = waysOn(R, R.progress, R.node, i); if (on.length) hh += `<div><span>On the way</span><span>${on.map((w) => WAYSIDE_INFO[w.kind].name).join(on.some((w) => w.or) ? ' or ' : ', ')}</span></div>`; }
        hh += '</div>';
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
      closeOn(box, close);
      box.querySelector<HTMLElement>('.wc-ok')?.addEventListener('click', () => { box.remove(); act!.act(); });
      box.querySelector<HTMLElement>('.wc-ok, .wc-no')!.focus();
    };
    /** A Wayside Stop's info (tapped on the map): what it offers and whether the player met it. */
    const wayInfo = (f: number, i: number, w: Wayside) => {
      const key = wayKey(f, i, w), met = R.ways?.[key], last = R.map.length - 1;
      M.select({ f, i, way: key });
      $('#wm-quick').hidden = true;
      const known = seasonOf(f + 1) <= seasonOf(R.progress) || f === R.progress || f === last - 1 || met !== undefined;
      const onNext = f === R.progress && i === R.node && met === undefined;
      const where = met === 1 ? (w.kind === 'rival' ? 'You took the challenge' : 'You stopped here') : met === 0 ? 'Walked past' : onNext ? 'On a trail you can take now' : f < R.progress ? 'Passed by' : 'Further up';
      const to = R.map[f + 1]?.[w.to];
      let hh = `<div class="wm-head">${!known ? '<span class="wm-unknown">?</span>' : w.kind === 'rival' ? rivalFace(w.hero!) : `<img src="${art(w.kind)}" alt=""/>`}<div><div class="kick">${SEASONS[seasonOf(f + 1)].name} · Beside a trail · ${where}</div><h3>${known ? WAYSIDE_INFO[w.kind].name : 'Hidden in the mist'}</h3></div></div>`;
      if (!known) hh += '<p>This season is still covered in mist. Reach it and you see what waits here.</p>';
      else {
        hh += `<p>${esc(WAYSIDE_INFO[w.kind].desc)}</p><div class="wm-rows">`;
        if (to) hh += `<div><span>On the trail to</span><span>${esc(nodeName(to))}</span></div>`;
        if (w.or) hh += `<div><span>Before the boss</span><span>Stop at the ${WAYSIDE_INFO.shrine.name} or the ${WAYSIDE_INFO.shop.name}, not both</span></div>`;
        if (w.kind !== 'rival') hh += `<div><span>Reward</span><span>${w.kind === 'shop' ? NODE_TEXT.shop.reward : `+${shrineRestBalls(R)} balls, −1 curse, or a rare, epic or legendary relic (with a curse +30 coins)`}</span></div>`;
        // a shrine's relic choice may hold a Legendary relic: said in gold, so it stands out on the map
        if (w.kind === 'shrine') hh += legendRow();
        hh += '</div>';
        if (w.kind === 'rival' && met === undefined) hh += rivalRows(w.hero!, f + 1);
      }
      if (onNext && w.kind === 'rival' && !rivalReady(R, f + 1)) hh += `<p class="wm-hint">You need ${rivalNeeds(rivalStrength(f + 1))} balls and a relic for the challenge. Without them you just walk past.</p>`;
      else if (onNext) hh += '<p class="wm-hint">Take its trail: on the way you choose to stop here or walk on.</p>';
      nodeDialog(hh, null);
    };
    /** At the stop the trail leads to: the step is taken. */
    const arrive = (f: number, i: number) => {
      // the map is gone (co-op: the friend's invitation was taken on the way; or the player left the map): no step
      if (!M.svg.isConnected || c.levelOn()) return;
      const season0 = seasonOf(R.progress);
      R.progress = f; R.node = i; R.trail = undefined;
      R.path = [...(R.path ?? []).slice(0, f), i];
      const n = R.map[f][i];
      const level = n.kind === 'stage' || n.kind === 'elite' || n.kind === 'boss';
      const enter = () => {
        // something else came up while the new season was announced: a level begun with the friend, or another screen
        // (the level is marked as entered, so the run goes on with it)
        if (c.levelOn() || (level && (co ? co.st !== 'trail' : !c.ui.querySelector('.wild-map2')))) return;
        if (n.kind === 'shop') { R.shop = { relics: relicChoices(R, choiceCount(R, 'shop', 5), false, 5), sold: [], balls: 0 }; save(); shopScreen(); }
        else if (n.kind === 'shrine') { save(); shrineScreen(); }
        else if (co) coopEnter(n);
        else playNode(n);
      };
      // co-op: a shop or shrine stop (maps until build 222) counts as won at once
      if (co && n.kind !== 'stage' && n.kind !== 'elite' && n.kind !== 'boss') markStep(true);
      if (seasonOf(f) !== season0) {
        // reached, not played yet: leaving the map or closing the game now comes back to this level, never past it
        if (level) R.playing = true;
        save(); M.render();
        const t = $('#wm-toast');
        t.innerHTML = `<small>SEASON ${['I', 'II', 'III', 'IV'][seasonOf(f)]}</small>${SEASONS[seasonOf(f)].name}`;
        t.classList.add('show');
        audio.play('gem', { volume: 0.5, rate: 0.8 });
        setTimeout(enter, 1500);
      } else enter();
    };
    /** On along the trail being walked (`R.trail`): to the next Wayside Stop not met yet, else to its end. */
    const walk = () => {
      const T = R.trail;
      if (!T) return;
      // co-op: on the way the friend's invitations wait until the level is reached (the friend sees this player on
      // the way); the friend's token keeps moving on the map
      if (co) { co.st = 'trail'; coopSend(); }
      const all = waysOn(R, R.progress, R.node, T.i), key = (w: Wayside) => wayKey(R.progress, R.node, w);
      const met = all.filter((w) => R.ways?.[key(w)] !== undefined), ahead = all.filter((w) => R.ways?.[key(w)] === undefined);
      const trail = trailKey(R.progress, R.node, T.i);
      const from = met.length ? { x: met[met.length - 1].ax, y: met[met.length - 1].ay } : R.ambush === trail ? M.mid(T.i) : undefined;
      // once in a run, on a trail without a Wayside Stop: a rival steps out
      const foe = co ? null : ambushOn(R, T.i);
      if (foe) {
        M.travel(T.f, T.i, box, () => {
          if (!M.svg.isConnected || c.levelOn()) return;
          rivalAsk(foe, T.f, true, () => { R.ambush = trail; rivalTake(foe, T.f); }, () => { R.ambush = trail; save(); walk(); });
        }, { to: M.mid(T.i) });
        return;
      }
      if (!ahead.length) { M.travel(T.f, T.i, box, () => arrive(T.f, T.i), { from }); return; }
      // the two before the boss stand side by side: one question for both
      const group = ahead[0].or ? ahead.filter((w) => w.or) : [ahead[0]], rival = ahead[0].kind === 'rival' ? ahead[0] : null;
      if (rival) {
        const mark = (v: 0 | 1) => { R.ways = { ...R.ways, [key(rival)]: v }; };
        const on = () => { mark(0); save(); M.render(); walk(); };
        // too few balls or no relic: nothing to play for, the walk goes on
        M.travel(T.f, T.i, box, () => {
          if (!M.svg.isConnected || c.levelOn()) return;
          if (!rivalReady(R, T.f)) { toast(`${heroById(rival.hero!).name} lets you pass: a challenge takes ${rivalNeeds(rivalStrength(T.f))} balls and a relic`); on(); return; }
          rivalAsk(rival.hero!, T.f, false, () => { mark(1); rivalTake(rival.hero!, T.f); }, on);
        }, { from, to: { x: rival.ax, y: rival.ay } });
        return;
      }
      M.travel(T.f, T.i, box, () => wayAsk(group), { from, to: { x: group[0].ax, y: group[0].ay } });
    };
    /** At a Wayside Stop on the way: stop here, or walk on (before the boss: the shrine, the shop or neither). */
    const wayAsk = (group: Wayside[]) => {
      if (!M.svg.isConnected || c.levelOn()) return;
      const key = (w: Wayside) => wayKey(R.progress, R.node, w);
      const pair = group.length > 1, w0 = group[0];
      const title = pair ? `${WAYSIDE_INFO.shrine.name} or ${WAYSIDE_INFO.shop.name}` : WAYSIDE_INFO[w0.kind].name;
      const body = pair ? 'Before the boss: stop at one of them, or walk on to the fight.' : WAYSIDE_INFO[w0.kind].desc;
      const btns = pair
        ? group.map((w, k) => `<button class="btn ${k ? 'secondary' : 'primary'}" data-way="${k}">Visit the ${w.kind === 'shop' ? 'Shop' : 'Shrine'}</button>`).join('')
        : '<button class="btn primary" data-way="0">Stop here</button>';
      const box2 = document.createElement('div');
      box2.className = 'screen wconfirm wm-dlg';
      box2.innerHTML = `<div class="panel wild-panel wconfirm-box infobox"><div class="wm-head"><img src="${art(w0.kind)}" alt=""/><div><div class="kick">${SEASONS[seasonOf(R.progress + 1)].name} · On the way</div><h3>${title}</h3></div></div><p>${esc(body)}</p><div class="row">${btns}<button class="btn secondary wc-walk">Walk on</button></div></div>`;
      c.ui.querySelector('.wconfirm.wm-dlg')?.remove();
      c.ui.appendChild(box2);
      box2.querySelector<HTMLElement>('[data-way]')?.focus();
      const mark = (pick: Wayside | null) => { R.ways = { ...R.ways }; for (const w of group) R.ways[key(w)] = w === pick ? 1 : 0; };
      box2.querySelectorAll<HTMLElement>('[data-way]').forEach((b) => b.addEventListener('click', () => {
        const w = group[Number(b.dataset.way)];
        box2.remove();
        mark(w);
        R.stop = key(w);
        if (w.kind === 'shop') R.shop = { relics: relicChoices(R, choiceCount(R, 'shop', 5), false, 5), sold: [], balls: 0 };
        save(); M.render();
        M.visit(w, () => (w.kind === 'shop' ? shopScreen() : shrineScreen()));
      }));
      box2.querySelector<HTMLElement>('.wc-walk')!.addEventListener('click', () => { box2.remove(); mark(null); save(); M.render(); walk(); });
    };
    const go = (f: number, i: number) => {
      const block = coopBlock();
      if (block) { toast(block); return; }
      // co-op: under way, the friend's invitations wait until the level is reached (see walk)
      if (co) { co.st = 'trail'; coopSend(); }
      if (!waysOn(R, R.progress, R.node, i).length && (co || !ambushOn(R, i))) { M.travel(f, i, box, () => arrive(f, i)); return; }
      R.trail = { f, i };
      save();
      walk();
    };
    info(sel);
    requestAnimationFrame(() => M.scrollTo(box));
    // back on the map halfway along a trail (after a Wayside Stop, or a run resumed there): the walk goes on
    if (R.trail) requestAnimationFrame(() => { if (wmap === M && !c.ui.querySelector('.wconfirm')) walk(); });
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
      // the friend's status comes every two seconds: only what changed is touched (redrawing the whole map each
      // time made it flicker)
      const seen = () => `${C.p?.f}:${C.p?.i}|${coopBlock() ?? ''}`;
      let was = seen();
      C.onP = () => {
        if (co !== C || (C.st !== 'map' && C.st !== 'trail') || wmap !== M) return;
        mate();
        const line = c.ui.querySelector('#wc-line'), text = partnerLine();
        if (line && line.innerHTML !== text) line.innerHTML = text;
        const now = seen();
        if (now === was) return;
        was = now;
        if (!c.ui.querySelector('.wm-dlg')) info(cur);
      };
    }
  }

  /** Solo: no ball to start this level with (a level won with the last ball): 3 balls bought, or a relic traded for
   *  them, or the run ends. Without this the level would start with no ball to shoot and the run could not go on. */
  /** The map dialog's row for a shrine: its relic choice may hold a Legendary relic (in gold). */
  const legendRow = () => `<div class="wm-legend"><span>Legendary</span><span>✦ ${SHRINE_LEGEND_CHANCE * 100}% chance of a Legendary relic in its relic choice</span></div>`;

  function soloOutOfBalls(n: MapNode) {
    const R = run(), cost = supplyPrice(R, BALLS_PRICE) * 2, buy = R.coins >= cost, trade = R.relics.some((x) => relicById(x));
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><h2>Out of Balls</h2>
      <p class="foot" style="text-align:center">You have no ball left to start this level with.</p>
      <div class="row ob-row">${buy ? `<button class="btn primary" id="b-obbuy">+3 balls · ${cost} coins</button>` : ''}
      ${trade ? `<button class="btn ${buy ? 'secondary' : 'primary'}" id="b-obtrade">+3 balls for a random relic</button>` : ''}
      <button class="btn ${buy || trade ? 'secondary' : 'primary'}" id="b-obend">End the Run</button></div></div>`;
    c.ui.appendChild(box);
    const done = (msg: string) => { R.balls += 3; save(); box.remove(); toast(msg); playNode(n); };
    on('#b-obbuy', () => { if (R.coins < cost) return; R.coins -= cost; done('+3 balls'); });
    on('#b-obtrade', () => {
      // only a relic still in the data can be traded (an unknown id stays in the save)
      const mine = R.relics.filter((x) => relicById(x));
      if (!mine.length) return;
      const id = mine[Math.floor(Math.random() * mine.length)];
      R.relics = R.relics.filter((x) => x !== id);
      done(`${relicById(id)!.name} traded for 3 balls`);
    });
    on('#b-obend', () => { box.remove(); R.playing = false; endRun(false); });
  }

  function playNode(n: MapNode) {
    const R = run(), L = levelById(n.stage);
    if (!co) {
      const start = R.balls + (again !== `${R.progress}:${R.node}` ? levelStartBalls(R, n).n : 0);
      if (start < 1) { soloOutOfBalls(n); return; }
    }
    if (co) { co.ready = null; coopSt('play'); }
    R.playing = true;
    save();
    const boss = n.kind === 'boss';
    const bark = again !== `${R.progress}:${R.node}` ? levelStartBalls(R, n).n : 0;
    const extra: LevelExtras = {
      // every start of a level (a try again too) lays out its pegs anew: orange, green and the other colours at random
      seed: runSeed(), mods: runMods(R, n), balls: bark < 0 ? Math.max(1, R.balls + bark) : R.balls + bark, carry: !boss, relics: relicChips(R),
      label: boss ? 'Wildwood · Boss' : `Wildwood · ${R.progress + 1}/${R.map.length}${n.kind === 'elite' ? ' · Elite' : ''}`,
      intro: boss ? [L.name, `Defeat ${bossName(n)}!`] : [n.kind === 'elite' ? 'Elite Level' : `Progress ${R.progress + 1}/${R.map.length}`, `Reach ${fmt(levelTarget(R, n))} points`],
    };
    const rec = extra.record = recorder('wild', L, extra, L.name, { sub: `Wildwood · Progress ${R.progress + 1}/${R.map.length}` });
    c.startExtraLevel(L, R.hero, 'wild', extra, (r) => { c.record('wild', R.hero, r); levelEnd(n, r, finishRecording(rec, r)); }, { run: R.seed, exit: () => { if (co) { coopLeaveNow(); return; } c.leaveLevel(); wildMenu(); } });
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
      lines.push(...wonRewards(R, n.kind, r.rewards));
      // the boss ends the run: its balls left are cashed in as a bonus, as in every other mode
      if (boss && r.stats.ballBonus > 0) lines.push(`Ball bonus: +${fmt(r.stats.ballBonus)} points`);
      if (elite || boss) { book.seeds++; R.found = (R.found ?? 0) + 1; lines.push('A Seed of Light: +1 ✦'); }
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
        R.pending = { kind: 'relic', choices: relicChoices(R, choiceCount(R, 'level', 1) + picks - 1, elite, 1, LEGEND_CHANCE), rare: elite, picks };
        if (co && joint) book.coopRun!.ch = { f: R.progress, choices: [...R.pending.choices] };
      }
    } else if (retry) {
      lines.push(`Target missed: try again with your ${R.balls} balls`);
    } else if (R.secondWind && !boss) {
      R.secondWind = false;
      const w2 = runRewards(R).balls('levelLost');
      R.balls = Math.max(1, w2.n);
      wind = true;
      lines.push(`${sourceName(w2, 'Second Wind')}: you carry on with ${count(R.balls, 'ball')}`);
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
          ${heroMedal(heroById(R.hero))}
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

  /** the co-op run in which this player helped the friend to a won level and has no ball left (this session) */
  let helpedOut: string | null = null;
  /** where the Skill Tree was opened: before a new run ('start'), on the map during one ('run'), or before a co-op run */
  let treeFrom: 'start' | 'run' | 'coop' = 'start';

  // The shop and shrine, Wildwood Co-op and the Skill Tree are made in files of their own. They get what they share
  // with these screens as `w`: the state through getters and setters, the rest as it is.
  const w = {
    $, bossName, c, curseChip, esc, h, leaveTree, levelEnd, mapScreen, me, nodeName, on, playNode, relicChip, relicChips, resumeRun, run, runBar, save, startRun, toast, wildHeroPick, heroOpen, wildMenu, wireChips, bookStats, relicCollection,
    get book() { return book; }, set book(v: WildBook) { book = v; },
    get co() { return co; }, set co(v: CoopState | null) { co = v; },
    get again() { return again; }, set again(v: string | null) { again = v; },
    get helpedOut() { return helpedOut; }, set helpedOut(v: string | null) { helpedOut = v; },
    get treeFrom() { return treeFrom; }, set treeFrom(v: 'start' | 'run' | 'coop') { treeFrom = v; },
    get wmap() { return wmap; }, set wmap(v: WildMap | null) { wmap = v; },
  } satisfies WildCore as Wild;
  const { RARITY, wareInner, infoBtn, rewardScreen, shopScreen, mapInfo, shrineScreen, endRun } = Object.assign(w, createWildShop(w));
  const { rivalRows, rivalAsk, rivalTake, rivalResume, rivalFace } = createWildRival(w);
  const { pn, coopStart, coopEnd, coopLeaveAsk, coopLeaveNow, coopSend, coopSt, coopMsg, coopResolve, outOfBalls, friendOut, markStep, coopBlock, partnerLine, coopEnter, coopGone } = Object.assign(w, createWildCoop(w));
  const { wildTree } = Object.assign(w, createWildTree(w));

  return { wildMenu, coopStart, coopMsg, coopGone, coopEnd };
}
