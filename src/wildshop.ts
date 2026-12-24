// Wildwood Run: the screens of a run's stops besides levels: the relic to choose, the shop, the shrine, and the run's end.
// Made by createWildwoodScreens (wildscreens.ts), which hands over what they share as `w`.

import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import {
  relicChoices, LEGEND_CHANCE, SHRINE_LEGEND_CHANCE, SHRINE_LEGEND_SALT, randomCurse, relicPrice, supplyPrice, seedsFor, relicById, gainRelic, runFx, fxName, noteFound,
  curseById, NODE_INFO, WAYSIDE_INFO, MASTERY_TIERS, BALLS_PRICE, CLEANSE_PRICE, SEED_PRICE, shrineRestBalls, shrineWarms, choiceCount, masteryOpen, coopRunOf,
  hasSkill, type MapNode, type RunState, tierIndex,
} from './wildwood';
import { PEG_ART } from './wildview';
import { BALL_TRAILS, trailsFor } from './balltrails';
import { closeOn, confetti, fmt, heroMedals } from './screenctx';
import type { WildCore } from './wildscreens';
import { revealRelics } from './relicreveal';
import { RARITY, wareInner } from './relicmarkup';
import { glyphHtml } from './viewshared';
import { ballGain, ballOffering, coinFlight } from './spendfx';

/** what these screens use of Wildwood Co-op (made after them, so called through `w`) */
interface CoopLate {
  pn(): string;
  coopNote(title: string, body: string, buttons?: string): void;
  coopLeaveNow(msg?: string): void;
  coopSt(st: string): void;
}

export function createWildShop(w: WildCore & CoopLate) {
  const { $, c, curseChip, esc, h, mapScreen, on, relicChip, resumeRun, run, runBar, save, startRun, toast, wildMenu, wireChips } = w;
  // made after these screens, so called through `w`
  const pn = () => w.pn();
  const coopNote = (title: string, body: string, buttons?: string) => w.coopNote(title, body, buttons);
  const coopLeaveNow = (msg?: string) => w.coopLeaveNow(msg);
  const coopSt = (st: string) => w.coopSt(st);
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
    closeOn(box, close);
  }
  /** nothing is bought or taken on the first tap: the picked card is shown again, and only its button does it */
  function confirmPick(el: HTMLElement, ok: string, act: () => void) {
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    // the card shown again, without the bursts of its reveal
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.rv-fx, .rv-back').forEach((e) => e.remove());
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><div class="${el.className} still">${copy.innerHTML}</div>
      <div class="row"><button class="btn primary wc-ok">${esc(ok)}</button><button class="btn secondary wc-no">Cancel</button></div></div>`;
    c.ui.appendChild(box);
    const close = () => box.remove();
    closeOn(box, close);
    box.querySelector<HTMLElement>('.wc-ok')!.addEventListener('click', () => { close(); act(); });
    box.querySelector<HTMLElement>('.wc-ok')!.focus();
  }

  /** the relics of the choice on screen already face up (where, and which), so drawing the same choice again (the
   *  second of two picks, Ball Bag, a co-op message, the shop after a purchase) does not turn them face down again.
   *  `rerolled`: the next choice drawn is a reroll's, all face down again. */
  let revealed = { at: '', ids: new Set<string>() };
  let rerolled = false;

  function rewardScreen() {
    const R = run(), P = R.pending!;
    if (w.co) {
      coopSt('reward');
      // co-op: the friend's relics come first, so the two choices differ
      if (P.kind === 'relic' && P.hold) {
        const C = w.co;
        coopNote('Choose a Relic', `<p class="foot" style="text-align:center">Waiting for ${pn()}'s relics, so the two of you get different ones to choose from…</p>`);
        C.onP = null;
        return;
      }
    }
    const picks = P.picks ?? 1;
    const card = (id: string) => `<button class="ware r${relicById(id)?.rarity ?? 1}" data-id="${id}">${wareInner(id)}</button>`;
    const keepsake = P.kind === 'keepsake';
    const rare = P.kind === 'relic' && P.rare;
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:820px">
          <h2>${keepsake ? 'Keepsake' : picks > 1 ? `Choose ${picks} Relics` : 'Choose a Relic'}</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">${!keepsake && P.choices.some((id) => relicById(id)?.rarity === 5) ? '<b class="legend-note">A Legendary relic glows among them!</b> ' : ''}${keepsake ? 'Your Keepsake skill lets you start with one of these.' : picks > 1 ? `Take ${picks} with you for the rest of the run.` : rare ? 'An elite reward: rarer relics.' : 'Take one with you for the rest of the run.'}</p>
          <div class="shop-wares">${P.choices.map(card).join('')}</div>
          <div class="row" style="margin-top:12px">
            <button class="btn primary" id="b-reveal">Reveal all</button>
            ${R.rerolls > 0 ? `<button class="btn secondary" id="b-reroll">Reroll (${R.rerolls} left)</button>` : ''}
            ${!keepsake && runFx(R).n('ballBag') > 0 ? `<button class="btn secondary" id="b-bag">${esc(fxName(R, 'ballBag', 'Ball Bag'))} · +${runFx(R).n('ballBag')} balls</button>` : ''}
            ${keepsake ? '' : '<button class="btn secondary" id="b-skip">Skip · +15 coins</button>'}
          </div>
        </div></div>`);
    wireChips();
    {
      // everywhere the cards wait face down for the player: a tap turns one, Reveal all the rest (src/relicreveal.ts).
      // Cards already turned in this choice stay face up when it is drawn again.
      // keyed by where the choice comes from too: a Wayside Shrine stands on the trail after a level, at the same
      // Progress step and stop, and its relics must all lie face down even if one was turned in that level's choice
      const from = P.kind === 'keepsake' ? 'keepsake' : P.picks === undefined ? `shrine:${R.stop ?? ''}` : 'level';
      const at = `${R.seed}:${R.progress}:${R.node}:${from}`;
      if (revealed.at !== at || rerolled) revealed = { at, ids: new Set<string>() };
      rerolled = false;
      const screen = c.ui.querySelector<HTMLElement>('.screen'), wares = c.ui.querySelector<HTMLElement>('.shop-wares');
      if (screen && wares) revealRelics(screen, wares, { shown: revealed.ids, button: c.ui.querySelector<HTMLElement>('#b-reveal'), note: c.ui.querySelector<HTMLElement>('.legend-note') });
    }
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
      const other = w.co?.p?.ch && w.co.p.ch.f === R.progress && w.book.coopRun?.ch?.f === R.progress ? w.co.p.ch.choices : [];
      // the Legendary roll of where the choice comes from: a level (it has picks), the shrine, or none for the Keepsake
      const shrine = !keepsake && P.picks === undefined;
      P.choices = relicChoices(R, P.choices.length, rare, 2 + R.rerolls * 3, keepsake ? 0 : shrine ? SHRINE_LEGEND_CHANCE : LEGEND_CHANCE, other, shrine ? SHRINE_LEGEND_SALT : 0);
      if (w.co && w.book.coopRun?.ch?.f === R.progress) w.book.coopRun.ch = { f: R.progress, choices: [...P.choices] };
      rerolled = true;
      save(); rewardScreen();
    });
    on('#b-bag', () => { const k = runFx(R).n('ballBag'); R.balls += k; R.log.push(`${fxName(R, 'ballBag', 'Ball Bag')}: +${k} balls instead of a relic`); if (picks > 1) { P.picks = picks - 1; save(); rewardScreen(); } else done(); });
    on('#b-skip', () => { R.coins += 15; done(); });
  }

  /** The curses cleansed in the shop being visited (shown as sold; kept for this visit only, not in the save). */
  let cleansed: { at: string; ids: string[] } | null = null;

  function shopScreen() {
    // the shop's own key: its Wayside Stop, or (maps until build 222) its stop on the map
    const R = run(), S = R.shop!, at = R.stop ?? `${R.progress}:${R.node}`;
    if (cleansed?.at !== at) cleansed = { at, ids: [] };
    const here = cleansed;
    if (w.co) coopSt('shop');
    // every ware at the run's shop price (Merchant's Coin): the relics and the supplies alike
    const pBalls = supplyPrice(R, BALLS_PRICE), pSeed = supplyPrice(R, SEED_PRICE), pCleanse = supplyPrice(R, CLEANSE_PRICE);
    // (an id no longer in the relic data is left out of the shop, the Pawnbroker and trades, but stays in the save)
    const known = (id: string) => !!relicById(id);
    const items = S.relics.filter(known).map((id) => {
      const r = relicById(id)!, p = relicPrice(R, w.book, r), sold = S.sold.includes(id);
      return `<button class="ware r${r.rarity} ${sold ? 'sold' : ''}" data-id="${id}" ${sold || R.coins < p ? 'disabled' : ''}>
        ${wareInner(id)}
        ${sold ? '<span class="ware-sold">Sold</span>' : price(p, R.coins >= p)}</button>`;
    }).join('');
    const mine = R.relics.filter(known);
    const pawn = runFx(R).n('pawn') > 0 && mine.length;
    const sellPrice = (id: string) => Math.round(relicPrice(R, w.book, relicById(id)!) * runFx(R).n('pawn') / 100);
    const curse = R.curses.length ? curseById(R.curses[0]) : null;
    h(`<div class="screen wild-screen">
        <div class="panel wild-panel shop-panel">
          <h2>The Wandering Shop</h2>
          ${runBar()}
          <p class="shop-intro">A lantern-lit cart between the roots. Coins only count in this run, so spend them.</p>
          <h3 class="shop-h"><span>Relics</span></h3>
          <div class="shop-wares">${items}</div>
          <div class="row" style="margin-top:12px"><button class="btn primary" id="b-reveal">Reveal all</button></div>
          <h3 class="shop-h"><span>Supplies</span></h3>
          <div class="shop-svcs">
            <button class="svc" id="b-balls" ${R.coins < pBalls ? 'disabled' : ''}><span class="svc-ico"><i class="ico-ball"></i><i class="ico-ball"></i><i class="ico-ball"></i></span><span class="svc-t"><b>+3 balls</b><small>${S.balls ? `Bought ${S.balls}× here` : 'As often as you like'}</small></span>${price(pBalls, R.coins >= pBalls)}</button>
            <button class="svc" id="b-seed" ${S.seed || R.coins < pSeed ? 'disabled' : ''}><span class="svc-ico seed"><img src="${PEG_ART.orange}" alt=""/><svg viewBox="-12 -12 24 24"><path d="M0-11C1.2-3 3-1.2 11 0 3 1.2 1.2 3 0 11-1.2 3-3 1.2-11 0-3-1.2-1.2-3 0-11Z"/></svg></span><span class="svc-t"><b>Seed of Light</b><small>${S.seed ? 'Bought here · it waits in your Skill Tree' : '+1 ✦, one per shop'}</small></span>${S.seed ? '<span class="price plus">✓</span>' : price(pSeed, R.coins >= pSeed)}</button>
            ${here.ids.map((k) => `<button class="svc sold" disabled><span class="svc-ico curse">${curseById(k).glyph}</span><span class="svc-t"><b>Cleanse a curse</b><small>${esc(curseById(k).name)} is lifted</small></span><span class="ware-sold">Sold</span></button>`).join('')}
            ${curse ? `<button class="svc" id="b-cleanse" ${R.coins < pCleanse ? 'disabled' : ''}><span class="svc-ico curse">${curse.glyph}</span><span class="svc-t"><b>Cleanse a curse</b><small>${esc(curse.name)} is lifted</small></span>${price(pCleanse, R.coins >= pCleanse)}</button>` : ''}
          </div>
          ${pawn ? `<h3 class="shop-h"><span>Pawnbroker</span></h3><div class="shop-svcs">${mine.map((id) => `<button class="svc sell" data-sell="${id}"><span class="svc-ico">${glyphHtml(relicById(id)!.glyph)}</span><span class="svc-t"><b>${esc(relicById(id)!.name)}</b><small>Sell for half its price</small></span><span class="price plus"><img src="${PEG_ART.gold}" alt=""/>+${sellPrice(id)}</span></button>`).join('')}</div>` : ''}
          <div class="shop-foot"><button class="btn primary" id="b-leave">Leave the shop</button></div>
        </div></div>`);
    wireChips();
    {
      // the relics wait face down as in every choice (a tap turns one, Reveal all the rest); once turned they stay up
      // for this shop, also after a purchase draws it again
      const key = `${R.seed}:shop:${at}`;
      if (revealed.at !== key) revealed = { at: key, ids: new Set<string>() };
      const screen = c.ui.querySelector<HTMLElement>('.screen'), wares = c.ui.querySelector<HTMLElement>('.shop-wares');
      if (screen && wares) revealRelics(screen, wares, { shown: revealed.ids, button: c.ui.querySelector<HTMLElement>('#b-reveal') });
    }
    c.ui.querySelectorAll<HTMLElement>('.ware:not([disabled])').forEach((el) => el.addEventListener('click', () => confirmPick(el, 'Buy', () => {
      const r = relicById(el.dataset.id!);
      if (!r) return;
      const price = relicPrice(R, w.book, r);
      if (R.coins < price || S.sold.includes(r.id)) return;
      R.coins -= price; gainRelic(R, r.id); S.sold.push(r.id);
      audio.play('gem', { volume: 0.6 });
      save(); shopScreen(); spent(price, `.ware[data-id="${r.id}"]`);
    })));
    c.ui.querySelectorAll<HTMLElement>('[data-sell]').forEach((el) => el.addEventListener('click', () => confirmPick(el, 'Sell', () => {
      const id = el.dataset.sell!;
      if (!R.relics.includes(id) || !known(id)) return;
      R.coins += sellPrice(id); R.relics = R.relics.filter((x) => x !== id);
      toast(`${relicById(id)!.name} sold`);
      save(); shopScreen();
    })));
    // coins spent fly from the coin counter to what was bought (on the shop drawn anew, the counter showing what is left)
    const spent = (cost: number, to: string | (() => Element | null), then?: (cut: boolean) => void) =>
      coinFlight(c.ui.querySelector<HTMLElement>('#rb-coins'), typeof to === 'string' ? c.ui.querySelector(to) : to(), cost, run().coins + cost, PEG_ART.gold, then);
    const buy = (sel: string, act: () => void) => on(sel, () => confirmPick($(sel), 'Buy', act));
    buy('#b-balls', () => {
      if (R.coins < pBalls) return;
      R.coins -= pBalls; R.balls += 3; S.balls++; save(); shopScreen();
      // the coins fly to the balls first, then the 3 balls fly from there to the ball counter (it shows the old number
      // until they come; a tap shows the new one at once)
      const balls = c.ui.querySelector<HTMLElement>('#rb-balls'), num = balls?.querySelector('b');
      if (num) num.textContent = String(R.balls - 3);
      spent(pBalls, '#b-balls .svc-ico', (cut) => {
        if (cut) { if (num) num.textContent = String(run().balls); return; }
        ballGain(balls, c.ui.querySelector('#b-balls .svc-ico'), 3, run().balls - 3);
      });
    });
    buy('#b-seed', () => { if (!S.seed && R.coins >= pSeed) { R.coins -= pSeed; S.seed = true; w.book.seeds++; R.found = (R.found ?? 0) + 1; audio.play('gem', { volume: 0.6, rate: 0.9 }); toast('+1 Seed of Light'); save(); shopScreen(); spent(pSeed, '#b-seed .svc-ico'); } });
    buy('#b-cleanse', () => { if (R.coins >= pCleanse && R.curses.length) { R.coins -= pCleanse; const k = R.curses.shift()!; here.ids.push(k); noteCurse(k, 'cleansed in the shop'); toast(`${curseById(k).name} is gone`); save(); shopScreen(); spent(pCleanse, () => [...c.ui.querySelectorAll('.shop-svcs .svc.sold .svc-ico')].pop() ?? null); } });
    on('#b-leave', () => { R.shop = undefined; save(); mapScreen(); });
  }

  /** The map info: what each peg on the map stands for, in a dialog of its own (the info button on the map). */
  function mapInfo(art: (k: MapNode['kind']) => string) {
    const row = (k: MapNode['kind'], name: string, desc: string) => `<div class="info-row"><img src="${art(k)}" alt=""/><div><b>${name}</b><small>${esc(desc)}</small></div></div>`;
    const rows = (['stage', 'elite', 'shop', 'shrine', 'boss'] as const).map((k) => (k === 'shop' || k === 'shrine' ? row(k, WAYSIDE_INFO[k].name, WAYSIDE_INFO[k].desc) : row(k, NODE_INFO[k].name, NODE_INFO[k].desc))).join('');
    infoDialog('Map Info', `<div class="info-rows">${rows}</div>`);
  }

  /** What happened to the run's curses, in order (the end screen lists it). Kept in memory only, not in the save: it
   *  starts anew when the page is reloaded, and a new run (another seed) starts a new one. */
  let curseLog: { seed: number; lines: string[]; ids: string[] } = { seed: -1, lines: [], ids: [] };
  function noteCurse(id: string, what: string) {
    const R = run();
    if (curseLog.seed !== R.seed) curseLog = { seed: R.seed, lines: [], ids: [] };
    const where = R.stop ? `on the way to Progress ${R.progress + 2}` : `at Progress ${R.progress + 1}`;
    curseLog.ids.push(id);
    curseLog.lines.push(`${curseById(id)?.name ?? id} ${what} (${where})`);
  }
  /** the end screen's list; a curse the run carries without a line here came before a reload */
  function curseLines(R: RunState) {
    const own = curseLog.seed === R.seed ? curseLog : { lines: [] as string[], ids: [] as string[] };
    return [...R.curses.filter((id) => !own.ids.includes(id)).map((id) => `${curseById(id)?.name ?? id}: not recorded (taken before the game was reloaded?)`), ...own.lines];
  }
  /** the shrine visit whose pact was made (one per visit, whatever sets it off): that shrine offers no second one */
  let pactAt = '';
  const visitKey = (R: RunState) => `${R.seed}:${R.progress}:${R.node}:${R.stop ?? ''}`;

  /** a new curse, unless Ash Charm burns the first one (then the run's log says so and true comes back, so the caller
   *  can show it once the next screen is up: a toast made before that screen would vanish with the old one) */
  function addCurse(id: string) {
    const R = run();
    if (R.ash) { R.ash = false; R.log.push(`Ash Charm: ${curseById(id).name} fizzled`); noteCurse(id, 'accepted, Ash Charm made it fizzle'); return true; }
    R.curses.push(id);
    R.log.push(`${curseById(id).name} accepted: this curse stays`);
    noteCurse(id, 'accepted, it stays');
    return false;
  }

  /** The shrine: one thing per visit, rest, wash away a curse, offer balls
   *  or make a pact. Shrine Rite (lift a curse) and Kindred (swap the hero) come on top and do not use up the visit.
   *  With Shrine Rite unused, washing away the curse is the rite itself: free, and the shrine stays open (not a second
   *  button for the same curse that ends the visit). */
  function shrineScreen(riteDone = false) {
    const R = run(), n = shrineRestBalls(R);
    if (w.co) coopSt('shop');
    const curse = pactAt === visitKey(R) ? null : randomCurse(R, 3);
    const fx = runFx(R), warm = shrineWarms(R), kindred = fx.has('heroSwap');
    // the first curse fizzles with Ash Charm; once it has (or the skill was lit during this run), the next one stays: said
    // here, or the player takes a second curse for harmless too
    const charm = R.ash ? '<b>Ash Charm: this curse fizzles, it never takes hold</b> · '
      : fx.has('ashCharm') ? '<b>Ash Charm is used up: this curse stays</b> · '
        : hasSkill(w.book, 'ashcharm') ? '<b>Ash Charm works from your next run on: this curse stays</b> · ' : '';
    const rite = !riteDone && fx.has('shrineCleanse') && R.curses.length;
    const balls = '<span class="svc-ico"><i class="ico-ball"></i><i class="ico-ball"></i><i class="ico-ball"></i></span>';
    h(`<div class="screen">
        <div class="panel wild-panel" style="max-width:640px">
          <h2>The Mossy Shrine</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">Clear water and old stones. Choose one thing, then walk on.</p>
          <div class="shop-svcs shrine-opts">
            <button class="svc" id="b-rest">${balls}<span class="svc-t"><b>Rest · +${n} balls</b><small>${warm ? `${esc(warm)}: your next level starts powered up` : 'Drink and catch your breath'}</small></span></button>
            ${R.curses.length ? `<button class="svc" id="b-wash"><span class="svc-ico curse">${curseById(R.curses[0]).glyph}</span><span class="svc-t"><b>Wash away ${esc(curseById(R.curses[0]).name)}${rite ? ' · free' : ''}</b><small>${esc(curseById(R.curses[0]).desc)}${rite ? ' · Shrine Rite: does not use up your visit' : ''}</small></span></button>` : ''}
            <button class="svc" id="b-blood" ${R.balls <= 4 ? 'disabled' : ''}>${balls}<span class="svc-t"><b>Offer 4 balls</b><small>Gain a rare, epic or legendary relic · <span class="legend-note">${SHRINE_LEGEND_CHANCE * 100}% Legendary chance</span></small></span></button>
            ${curse ? `<button class="svc" id="b-pact"><span class="svc-ico curse">${curseById(curse).glyph}</span><span class="svc-t"><b>Accept ${esc(curseById(curse).name)}</b><small>${charm}${esc(curseById(curse).desc)} · gain a rare, epic or legendary relic and 30 coins · <span class="legend-note">${SHRINE_LEGEND_CHANCE * 100}% Legendary chance</span></small></span></button>` : ''}
          </div>
          ${kindred ? `<h3 class="shop-h"><span>Kindred · swap your hero</span></h3><div class="heroes swap">${HEROES.map((hr) => {
            // every hero is shown, the locked ones as ??? with the Hero Trail level they join in (the run's own heroes never count as locked)
            const locked = !w.heroOpen(hr.id) && hr.id !== R.hero && hr.id !== R.hero2;
            return `<div class="hero-card ${hr.id === R.hero ? 'picked' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}"><img src="${heroImg(hr)}" alt=""/><div><b>${locked ? '???' : esc(hr.name)}</b>${locked ? `<small>${c.joinsText(hr.id)}</small>` : ''}<span class="pw">${locked ? '???' : esc(hr.powerName)}</span></div></div>`;
          }).join('')}</div>` : ''}
          <div class="shop-foot"><button class="btn secondary" id="b-pass">Walk on</button></div>
        </div></div>`);
    wireChips();
    // the relic choice is saved at once; `show` then leads to it (the offering first lets its balls sink)
    const relic = (salt: number, show = rewardScreen) => { R.pending = { kind: 'relic', choices: relicChoices(R, choiceCount(R, 'shrine', salt), true, salt, SHRINE_LEGEND_CHANCE, [], SHRINE_LEGEND_SALT), rare: true }; save(); show(); };
    // like the shop: nothing happens on the first tap, the picked option is shown again and only its button does it
    const pick = (sel: string, ok: string, act: () => void) => on(sel, () => confirmPick($(sel), ok, act));
    pick('#b-rest', 'Rest', () => {
      const before = R.balls;
      R.balls += n; if (warm) R.warm = true; R.log.push(`Rested at the shrine: +${n} balls${warm ? ', your next level starts powered up' : ''}`); save();
      // saved; the balls float from the shrine to the ball counter, then the map
      ballGain(c.ui.querySelector<HTMLElement>('#rb-balls'), c.ui.querySelector('#b-rest .svc-ico'), n, before, mapScreen, true);
    });
    pick('#b-wash', 'Wash away', () => {
      if (!R.curses.length) return;
      const k = R.curses.shift()!;
      noteCurse(k, rite ? 'washed away by Shrine Rite' : 'washed away');
      // Shrine Rite: free, the shrine stays open for one more thing (the next curse is then washed away the usual way)
      if (rite) { R.log.push(`Shrine Rite: ${curseById(k).name} washed away`); save(); shrineScreen(true); toast(`${curseById(k).name} washed away · the shrine is still yours`); return; }
      R.log.push(`${curseById(k).name} washed away`); save(); mapScreen(); toast(`${curseById(k).name} washed away`);
    });
    pick('#b-blood', 'Offer', () => {
      if (R.balls <= 4) return;
      const before = R.balls;
      R.balls -= 4;
      relic(9, () => ballOffering(c.ui.querySelector<HTMLElement>('#rb-balls'), c.ui.querySelector<HTMLElement>('#b-blood .svc-ico'), 4, before, rewardScreen));
    });
    pick('#b-pact', 'Accept', () => {
      if (pactAt === visitKey(R) || R.pending) { console.warn('a second pact at the same shrine, not counted'); resumeRun(); return; }
      pactAt = visitKey(R);
      const fizzled = !!curse && addCurse(curse); R.coins += 30; relic(11); if (fizzled) toast(`Ash Charm: ${curseById(curse!).name} fizzles`);
    });
    on('#b-pass', () => mapScreen());
    c.ui.querySelectorAll<HTMLElement>('.heroes.swap .hero-card').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.id!;
      if (el.dataset.locked === 'true') { toast(`${c.joinsText(id)} of the Hero Trail.`); return; }
      if (id === R.hero) return;
      confirmPick(el, 'Swap', () => {
        if (id === R.hero) return;
        if (id === R.hero2) R.hero2 = R.hero;
        R.hero = id; save(); toast(`${heroById(id).name} joins the trek`); shrineScreen(riteDone);
      });
    }));
  }


  /** `why`: the run ends because a co-op player has no balls left for a level (shown in a dialog); `out`: it was this player */
  function endRun(won: boolean, abandoned = false, why = '', out = false) {
    // co-op: the co-op run (its last state keeps going to the friend, so they can settle the step too)
    const coop = !!w.co, R = coop ? coopRunOf(w.book) : w.book.run;
    if (!R) return;
    if (coop && w.co && !abandoned && w.co.id && w.book.coopRun?.id === w.co.id) { w.co.final = { f: R.progress, i: R.node, ok: [...w.book.coopRun.ok], out: out || undefined }; w.co.st = 'over'; w.co.onP = null; }
    const seeds = seedsFor(R, won), masteryTier = tierIndex(R.mastery);
    const nextMasteryTier = masteryTier + 1, wasOpen = nextMasteryTier > 4 || masteryOpen(w.book, nextMasteryTier);
    w.book.seeds += seeds;
    w.book.runs++;
    if (won) w.book.wins++;
    const trailsBefore = trailsFor(w.book.masteryWon);
    // masteryWon and the run's tier are both the tier's number (1 = Mastery I)
    if (won && masteryTier >= 0) w.book.masteryWon = Math.max(w.book.masteryWon ?? 0, masteryTier + 1);
    w.book.bestProgress = Math.max(w.book.bestProgress, R.progress + 1);
    w.book.bestScore = Math.max(w.book.bestScore, R.score);
    noteFound(w.book);
    if (coop) w.book.coopRun = undefined;
    else w.book.run = null;
    save();
    if (abandoned) return;
    const opened = !wasOpen && masteryOpen(w.book, nextMasteryTier);
    // a Mastery tier won for the first time unlocks its ball trail: said here, chosen in the settings
    const curses = curseLines(R);
    const newTrails = BALL_TRAILS.slice(trailsBefore, trailsFor(w.book.masteryWon));
    h(`<div class="screen results ${won ? 'win' : 'lose'}">
        ${won ? `<div class="rays"></div><div class="confetti">${confetti()}</div>` : ''}
        <div class="res-card">
          ${heroMedals(heroById(R.hero), R.hero2 ? heroById(R.hero2) : undefined)}
          <div class="ribbon"><span>${won ? 'The Grove Is Safe!' : 'The Run Ends'}</span></div>
          <div class="level-name">Wildwood Run · ${won ? 'Victory' : `Progress ${R.progress + 1}/${R.map.length}`}${masteryTier >= 0 ? ` · ${MASTERY_TIERS[masteryTier].name}` : ''}</div>
          <div class="score-label">Run score</div>
          <div class="big-score done">${fmt(R.score)}</div>
          <div class="daily-stats"><div><b>${R.stages}</b><small>Levels cleared</small></div><div><b>${R.relics.filter((x) => relicById(x)).length}</b><small>Relics</small></div><div><b>+${seeds}✦</b><small>Seeds of Light${masteryTier >= 0 ? ` (+${Math.round(MASTERY_TIERS[masteryTier].bonus * 100)}%)` : ''}</small></div>${R.found ? `<div><b>+${R.found}✦</b><small>Found on the way</small></div>` : ''}</div>
          ${newTrails.map((t) => `<div class="run-log trail-new"><span class="tn-glyph">${t.glyph}</span> New ball trail cosmetic unlocked: <b>${esc(t.name)}</b>. Choose it in your Settings.</div>`).join('')}
          ${opened ? `<div class="run-log">${MASTERY_TIERS[nextMasteryTier].name} · ${MASTERY_TIERS[nextMasteryTier].title} is open in the Mastery row of your Skill Tree: a harder run, more Seeds</div>` : ''}
          <div class="run-bar" style="justify-content:center">${R.relics.map(relicChip).join('')}${R.curses.map(curseChip).join('')}</div>
          ${curses.length ? `<div class="run-log">${curses.map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}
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

  return { RARITY, wareInner, price, infoBtn, infoDialog, rewardScreen, shopScreen, mapInfo, shrineScreen, endRun };
}
export type WildShop = ReturnType<typeof createWildShop>;
