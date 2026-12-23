// Wildwood Co-op: a run played by two friends in an online room, each on their own device: what the two devices
// tell each other, and the screens of playing together. Made by createWildwoodScreens (wildscreens.ts), which hands
// over what they share as `w`.

import type { GameResult, LevelExtras } from './GameView';
import type { NetMsg } from './net/room';
import { addFieldPart, type Mods } from './game/mods';
import type { SideCurse } from './game/rules';
import { levelById } from './bosses';
import { HEROES, heroById } from './heroes';
import {
  loadWild, runMods, levelTarget, relicChoices, LEGEND_CHANCE, supplyPrice, relicById, levelStartBalls, MASTERY_TIERS, BALLS_PRICE, choiceCount, masteryOpen,
  coopRunOf, runSeed, fieldSources, mergeFieldSources, curseField, type FieldSource, type MapNode, type RunState,
} from './wildwood';
import { fmt, heroMedal } from './screenctx';

import type { CoopLink, WildCore } from './wildscreens';
import type { WildShop } from './wildshop';

// Wildwood co-op: what the two devices tell each other
/** waiting at a stop to play it together: `inv` names the invitation (a friend who declined it answers with that
 *  name), `help`: this player is already through the step and only lends the friend a hand */
/** `rs`: this player's build lays out a level played together from the seed the host sends with it (CoopGo.seed),
 *  so a try again gets new colours; a build without it works the seed out from the run and the stop. */
interface CoopReady { f: number; i: number; hero: string; balls: number; mods: Partial<Mods>; target: number; inv?: string; help?: boolean; rs?: 1; field?: FieldSource[]; cu?: SideCurse }
/** `seed`: the level's seed, drawn anew by the host for every start; only sent when both players' builds read it
 *  (both ready messages carry `rs`), otherwise both work it out from the run and the stop, as before. */
interface CoopGo { rid: string; f: number; i: number; heroes: [string, string]; balls: [number, number]; mods: [Partial<Mods>, Partial<Mods>]; field: Partial<Mods>; target: number; seed?: number; cu?: [SideCurse, SideCurse] }
/** `pv`: the stop they came from on the step before (-1: none, at the camp or on the first step) */
interface CoopPartner { f: number; i: number; pv: number; ok: boolean[]; done: number; st: string; hero?: string; balls: number; ready: CoopReady | null; ch: { f: number; choices: string[] } | null; dec: string | null; out: boolean }
export interface CoopState {
  link: CoopLink;
  /** the run's id (null until the host has said which run is played) */
  id: string | null;
  /** the friend's hello: their saved co-op run's id and their highest open mastery tier */
  hi: { has: string | null; mo: number } | null;
  /** host: the run message sent (sent again when the friend says hello again) */
  wrun: NetMsg | null;
  /** the run is being decided on (a screen for it is up) */
  setup: boolean;
  /** the friend's last state */
  p: CoopPartner | null;
  /** where this player is: hi, setup, map, choose, wait, play, joint, shop, reward, over */
  st: string;
  ready: CoopReady | null;
  /** a new run being set up: its seed and mastery tier */
  nr: { seed: number; mastery: number } | null;
  joint: CoopGo | null;
  gone: boolean;
  timer: ReturnType<typeof setInterval>;
  /** the screen to update when the friend's state changes */
  onP: (() => void) | null;
  /** the run has ended here: its last state keeps going to the friend */
  final: { f: number; i: number; ok: boolean[]; out?: boolean } | null;
  /** the friend's invitations this player declined (the last one goes to the friend) */
  dec: string[];
  /** guest: the heroes the host shares (unlocked on the host's Hero Trail; empty when the host does not share them) */
  hs: string[];
}

export function createWildCoop(w: WildCore & WildShop & { wildTree(sel?: string, lit?: string | null): void }) {
  const { $, bossName, c, esc, h, levelEnd, mapScreen, me, nodeName, on, playNode, relicChips, resumeRun, run, save, toast, wireChips, bookStats, relicCollection } = w;
  const { price, rewardScreen, endRun } = w;
  // made after these screens, so called through `w`
  const wildTree = (sel?: string, lit?: string | null) => w.wildTree(sel, lit);
  // Two players, each with their own run on one map (the same seed). A Progress step goes on once both have finished
  // it (a shop or shrine counts as won). Lost by both, the run ends for both; so it does when a player has no ball
  // left to start a level. A level both choose (elites and the boss always) is played together: turns on one field, the team's
  // score against a higher target, each with their own balls, and their own relics and skills on their own shots only.

  const masteryTop = () => { let m = -1; for (let i = 0; i < MASTERY_TIERS.length; i++) if (masteryOpen(w.book, i)) m = i; return m; };
  const pn = () => esc(w.co?.link.partner || 'Your friend');
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const objOrNull = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
  /** the co-op run of the room's run id (null while it is being set up) */
  const coopHere = () => (w.co?.id && w.book.coopRun?.id === w.co.id ? coopRunOf(w.book) : null);

  /** The room with the friend is open: say hello and find out whether a saved run goes on. */
  function coopStart(link: CoopLink) {
    coopEnd();
    w.book = loadWild(me());
    const timer = setInterval(() => { if (w.co && w.co.timer === timer) coopSend(); }, 2000);
    w.co = { link, id: null, hi: null, wrun: null, p: null, st: 'hi', ready: null, nr: null, joint: null, gone: false, timer, onP: null, final: null, setup: false, dec: [], hs: [] };
    // a saved co-op run this version cannot read (from a newer one) is never replaced: no co-op until the game is updated
    if (w.book.coopRun !== undefined && w.book.coopRun !== null && !coopRunOf(w.book)) {
      clearInterval(timer);
      w.co.st = 'over';
      coopNote('Wildwood Co-op', '<p class="foot" style="text-align:center">Your saved co-op run comes from a newer version of the game. Reload the game to update it, then open the room again. Your run stays as it is.</p>');
      return;
    }
    coopSend();
    coopNote('Wildwood Co-op', `<p class="lobby-wait">Meeting ${pn()}…</p>`);
  }
  /** The room is closed (onlinescreens.ts leaves it). */
  function coopEnd() {
    if (!w.co) return;
    clearInterval(w.co.timer);
    w.co = null;
    w.wmap?.dispose();
  }
  /** A plain screen of the co-op (waiting, a note), with Leave Room under it. */
  function coopNote(title: string, body: string, buttons = '') {
    h(`<div class="screen"><div class="panel wild-panel coop-note" style="max-width:560px">
        <h2>${title}</h2>${body}
        <div class="row" style="margin-top:14px">${buttons}<button class="btn secondary" id="b-wcleave">Leave Room</button></div>
      </div></div>`);
    wireChips();
    on('#b-wcleave', coopLeaveAsk);
  }
  function coopLeaveAsk() {
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><h2>Leave the room?</h2><p class="foot" style="text-align:center">${coopHere() ? 'Co-op runs cannot be continued: leaving ends this run. Its Seeds of Light are counted, your Skill Tree stays.' : 'The co-op run has not started yet.'}</p>
      <div class="row"><button class="btn primary wc-ok">Leave Room</button><button class="btn secondary wc-no">Stay</button></div></div>`;
    c.ui.appendChild(box);
    box.querySelector<HTMLElement>('.wc-no')!.addEventListener('click', () => box.remove());
    box.querySelector<HTMLElement>('.wc-ok')!.addEventListener('click', () => { box.remove(); coopLeaveNow(); });
  }
  function coopLeaveNow(msg?: string) {
    const C = w.co;
    if (!C) return;
    // co-op runs cannot be continued: leaving ends this player's run, its Seeds of Light are counted now (as when a
    // run is abandoned; the Skill Tree and the seeds already found stay)
    if (coopHere()) endRun(false, true);
    C.link.leave(msg);
  }

  /** This player's state for the friend (sent on every change and every two seconds). */
  function coopSend() {
    const C = w.co;
    if (!C) return;
    // a co-op run always starts anew (it cannot be made sure the same friend comes back): no saved run is offered, so a
    // host with an older build does not carry one on either
    // the host's hello also carries the heroes they share with the friend (if they ticked it before the invite)
    if (!C.id) { C.link.send({ t: 'whi', has: null, mo: masteryTop(), hs: C.link.share ? HEROES.filter((x) => c.heroUnlocked(x.id)).map((x) => x.id) : [] }); return; }
    if (C.final) { C.link.send({ t: 'wst', id: C.id, ...C.final, st: 'over', ok: C.final.ok }); return; }
    const R = coopHere(), K = R ? w.book.coopRun! : null;
    C.link.send({ t: 'wst', id: C.id, f: R ? R.progress : -2, i: R ? R.node : -1, pv: R ? prevStop(R) : -1, ok: K?.ok ?? [], st: C.st, hero: R?.hero, balls: R?.balls, ready: C.ready, ch: K?.ch ?? null, dec: C.dec[C.dec.length - 1] ?? null });
  }
  const coopSt = (st: string) => { if (w.co) { w.co.st = st; w.co.onP = null; coopSend(); } };

  function coopMsg(m: NetMsg) {
    const C = w.co;
    if (!C || (C.st === 'over' && !C.id)) return;
    if (m.t === 'whi') {
      const first = !C.hi;
      C.hi = { has: typeof m.has === 'string' ? m.has : null, mo: num(m.mo, -1) };
      // guest: the host's shared heroes (only known ones; the host's later hellos replace the list)
      if (!C.link.host) C.hs = strs(m.hs).filter((id) => HEROES.some((x) => x.id === id));
      if (C.link.host) { if (C.wrun) C.link.send(C.wrun); else if (!C.setup) coopMenu(-1); }
      else if (first && !C.setup && C.st === 'hi') coopMenu(-1);
    } else if (m.t === 'wrun') { if (!C.link.host) guestRun(m); }
    else if (m.t === 'wst') coopStatus(m);
    else if (m.t === 'wgo') { if (!C.link.host) jointGo(m as unknown as CoopGo); }
    else if (m.t === 'wno') jointAbort(String(m.rid));
  }

  /** The co-op menu, once both players are in the room: like the Wildwood menu alone (this player's Seeds of Light,
   *  wins and best progress, the Relic Collection), but a co-op run always starts anew. The host chooses the mastery
   *  tier (one both have opened) and starts the run; the guest waits for it. Skills come from each player's own Skill
   *  Tree, the same as alone: it opens when the run starts, and on the map during it. */
  function coopMenu(masteryTier: number) {
    const C = w.co!, host = C.link.host, top = Math.min(masteryTop(), C.hi?.mo ?? -1), old = coopRunOf(w.book);
    const masteryTiers = [-1, ...MASTERY_TIERS.map((_, i) => i).filter((i) => i <= top)];
    coopNote('Wildwood Co-op', `${bookStats(false)}
      ${!host ? `<p class="lobby-wait">Waiting for ${pn()} to start a new run…</p>`
        : masteryTiers.length > 1 ? `<h3 class="shop-h"><span>Mastery</span></h3><div class="row coop-mastery">${masteryTiers.map((i) => `<button class="btn small ${i === masteryTier ? 'primary' : 'secondary'}" data-m="${i}">${i < 0 ? 'Off' : `${MASTERY_TIERS[i].name} · ${esc(MASTERY_TIERS[i].title)}`}</button>`).join('')}</div>` : ''}
      ${old ? `<div class="run-log">Your unfinished co-op run${w.book.coopRun!.partner ? ` with ${esc(w.book.coopRun!.partner)}` : ''} (Progress ${Math.max(1, old.progress + 1)}) ends when the new one starts. Co-op runs cannot be continued.</div>` : ''}`,
      `${host ? '<button class="btn primary" id="b-wcgo">New Run</button>' : ''}<button class="btn secondary" id="b-wccoll">Relic Collection</button>`);
    c.ui.querySelectorAll<HTMLElement>('.coop-mastery .btn').forEach((b) => b.addEventListener('click', () => coopMenu(+b.dataset.m!)));
    // back from the collection: to this menu, unless the run has started meanwhile (the guest is then in it already)
    on('#b-wccoll', () => relicCollection(() => { if (w.co === C && !C.id && !C.setup) coopMenu(masteryTier); }));
    if (!host) return;
    on('#b-wcgo', () => {
      const b = $('#b-wcgo');
      if (old && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Sure? Your old co-op run ends'; return; }
      if (!w.co || w.co.gone || C.setup) return;
      C.setup = true;
      const m = { t: 'wrun', id: Math.random().toString(36).slice(2, 12), cont: false, seed: runSeed(), mastery: masteryTier };
      w.co.wrun = m;
      w.co.link.send(m);
      enterRun(m);
    });
  }
  /** Guest: the host's run (a saved one going on, or a new one). */
  function guestRun(m: NetMsg) {
    const C = w.co!, id = String(m.id);
    if (C.id === id || C.setup) return;
    // a host with an older build carrying on a saved run: co-op runs always start anew now
    if (m.cont) {
      coopNote('Wildwood Co-op', `<p class="foot" style="text-align:center">${pn()} wants to carry on an old co-op run. Co-op runs always start anew now: ${pn()} needs to update the game (reload it), then open a room again.</p>`);
      return;
    }
    C.setup = true;
    const old = coopRunOf(w.book);
    if (!old) { enterRun(m); return; }
    coopNote('Wildwood Co-op', `<p class="foot" style="text-align:center">${pn()} starts a new co-op run.</p>
      <div class="run-log">Your saved co-op run${w.book.coopRun!.partner ? ` with ${esc(w.book.coopRun!.partner)}` : ''} (Progress ${Math.max(1, old.progress + 1)}) ends if you join.</div>`,
      '<button class="btn primary" id="b-wcjoin">Join the new run</button>');
    on('#b-wcjoin', () => { if (w.co === C && !C.gone) enterRun(m); });
  }
  /** Both: into a new run (Skill Tree, then the hero). */
  function enterRun(m: NetMsg) {
    const C = w.co!, id = String(m.id);
    // another saved co-op run ends first (its Seeds of Light are counted, nothing else is lost)
    if (coopRunOf(w.book) && w.book.coopRun!.id !== id) endRun(false, true);
    C.id = id;
    C.nr = { seed: Math.abs(Math.floor(num(m.seed, 1))) % 1e9, mastery: Math.max(-1, Math.min(num(m.mastery, -1), masteryTop())) };
    coopSt('setup');
    w.treeFrom = 'coop';
    wildTree();
  }

  /** The friend's field parts as sent: anything not of the right shape is left out (addFieldPart checks the values). */
  function fieldList(v: unknown): FieldSource[] {
    if (!Array.isArray(v)) return [];
    return v.slice(0, 64).flatMap((x) => {
      const o = objOrNull(x), part = objOrNull(o?.part);
      return o && typeof o.id === 'string' && typeof o.tier === 'number' && Number.isFinite(o.tier) && part ? [{ id: o.id.slice(0, 64), tier: o.tier, part }] : [];
    });
  }
  /** A player's curses on the field as sent (Game.startDuel checks the ranges). */
  function curseOf(v: unknown): SideCurse {
    const o = objOrNull(v), n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
    return o ? { bucketSpeed: n(o.bucketSpeed), shieldExtra: n(o.shieldExtra) } : {};
  }
  /** The friend's state: their step, their results so far, and whether they wait at a level to play it together. */
  function coopStatus(m: NetMsg) {
    const C = w.co!;
    if (!C.id || m.id !== C.id) return;
    const ok = Array.isArray(m.ok) ? m.ok.map((x) => x === true) : [];
    const rd = objOrNull(m.ready), ch = objOrNull(m.ch);
    C.p = {
      f: num(m.f, -2), i: num(m.i, -1), pv: num(m.pv, -1), ok, done: ok.length - 1, st: String(m.st ?? ''),
      hero: typeof m.hero === 'string' && HEROES.some((x) => x.id === m.hero) ? m.hero : undefined, balls: num(m.balls, 0),
      ready: rd && typeof rd.hero === 'string' && HEROES.some((x) => x.id === rd.hero) ? { f: num(rd.f, -9), i: num(rd.i, -9), hero: rd.hero, balls: Math.max(1, num(rd.balls, 1)), mods: objOrNull(rd.mods) ?? {}, target: num(rd.target, 0), inv: typeof rd.inv === 'string' ? rd.inv.slice(0, 16) : undefined, help: rd.help === true, rs: rd.rs === 1 ? 1 : undefined, field: fieldList(rd.field), cu: curseOf(rd.cu) } : null,
      ch: ch ? { f: num(ch.f, -9), choices: strs(ch.choices) } : null, dec: typeof m.dec === 'string' ? m.dec.slice(0, 16) : null, out: m.out === true,
    };
    coopTick();
  }
  function coopTick() {
    const C = w.co, R = coopHere();
    if (!C || !C.p || !R) return;
    // the friend's relics after a level played together are known: this player's choice is drawn without them
    const P = R.pending;
    if (P?.kind === 'relic' && P.hold && C.p.ch && C.p.ch.f === R.progress) {
      P.choices = relicChoices(R, choiceCount(R, 'level', 1) + (P.picks ?? 1) - 1, P.rare, 1, LEGEND_CHANCE, C.p.ch.choices);
      P.hold = false;
      w.book.coopRun!.ch = { f: R.progress, choices: [...P.choices] };
      save();
      if (C.st === 'reward') { rewardScreen(); return; }
    }
    // the friend had no balls left for a level: the run is over for both (in a level, shop or shrine: once back on the map)
    if (C.p.out && ['map', 'trail', 'choose', 'invited', 'wait', 'balls'].includes(C.st)) { document.querySelector('.wconfirm')?.remove(); friendOut(); return; }
    if (C.st === 'map' && coopResolve()) return;
    hostJoint();
    // the friend invites this player to their stop (only on the map, or while choosing how to play a stop)
    const inv = C.p.st === 'wait' ? C.p.ready : null;
    if (inv?.inv && !inv.help && (C.st === 'map' || C.st === 'choose') && !C.dec.includes(inv.inv) && joinable(mine(), inv.f, inv.i)) { invited(inv); return; }
    C.onP?.();
  }
  /** A Progress step both have finished: lost by both ends the run (so does the friend having no balls left for a
   *  level). True: the run ended. */
  function coopResolve() {
    const C = w.co!, R = run(), ok = w.book.coopRun!.ok, f = R.progress;
    if (C.p?.out) { friendOut(); return true; }
    if (f < 0 || ok.length - 1 < f || !C.p || C.p.done < f) return false;
    if (!ok[f] && !C.p.ok[f]) { endRun(false); return true; }
    return false;
  }
  /** Co-op, through a step without a ball left: 3 balls for twice the shop's price, or for a random relic of this
   *  player's; with neither, the run ends for both. */
  function outOfBalls() {
    const C = w.co!, R = run(), cost = supplyPrice(R, BALLS_PRICE) * 2, buy = R.coins >= cost, trade = R.relics.some((x) => relicById(x));
    C.st = 'balls';
    coopSend();
    const box = document.createElement('div');
    box.className = 'screen wconfirm';
    box.innerHTML = `<div class="panel wild-panel wconfirm-box"><h2>Out of Balls</h2>
      <div class="row ob-row">${buy ? `<button class="btn primary" id="b-obbuy">+3 balls ${price(cost)}</button>` : ''}
      ${trade ? `<button class="btn ${buy ? 'secondary' : 'primary'}" id="b-obtrade">+3 balls for a random relic</button>` : ''}
      ${buy || trade ? '' : '<button class="btn primary" id="b-obend">End the Run</button>'}</div></div>`;
    c.ui.appendChild(box);
    const done = (msg: string) => { R.balls += 3; w.helpedOut = null; save(); box.remove(); toast(msg); mapScreen(); };
    on('#b-obbuy', () => { if (w.co !== C || R.coins < cost) return; R.coins -= cost; done('+3 balls'); });
    on('#b-obtrade', () => {
      // only a relic still in the data can be traded (an unknown id stays in the save)
      const mine = R.relics.filter((x) => relicById(x));
      if (w.co !== C || !mine.length) return;
      const id = mine[Math.floor(Math.random() * mine.length)];
      R.relics = R.relics.filter((x) => x !== id);
      done(`${relicById(id)!.name} traded for 3 balls`);
    });
    on('#b-obend', () => { box.remove(); endRun(false, false, '', true); });
  }
  /** Every player needs at least 1 ball to start a level: without one, the co-op run ends for both. */
  const meOut = () => endRun(false, false, `You have no balls left for this level. The run ends for you and ${pn()}.`, true);
  const friendOut = () => endRun(false, false, `${pn()} has no balls left for their next level. The run ends for both of you.`);
  /** This player's outcome of the Progress step they are on. */
  function markStep(won: boolean) {
    const R = run(), ok = w.book.coopRun!.ok;
    while (ok.length < R.progress) ok.push(true);
    ok[R.progress] = won;
    ok.length = R.progress + 1;
  }
  /** On the map: why the next step cannot be taken yet (null: it can). */
  const coopBlock = (): string | null => {
    const C = w.co;
    if (!C) return null;
    if (C.gone) return `${pn()} has left the room. Your co-op run is saved.`;
    if (!C.p) return `Waiting for ${pn()}…`;
    if (C.p.done < run().progress) return `Waiting for ${pn()} to finish Progress ${run().progress + 1}.`;
    return null;
  };
  const COOP_ST: Record<string, string> = { map: 'on the map', wait: 'waiting to play together', play: 'playing a level', joint: 'playing with you', shop: 'at a shop or shrine', trail: 'on the way to a level', reward: 'choosing a relic', over: 'the run is over', setup: 'choosing skills and a hero', result: 'looking at the results', choose: 'choosing how to play a level', invited: 'answering your invitation', balls: 'out of balls' };
  /** One line on where the friend is. */
  const partnerLine = () => {
    const C = w.co!, p = C.p, R = run();
    if (C.gone) return `${pn()} has left the room.`;
    if (!p || p.f < -1) return `${pn()} is ${p?.st === 'setup' || C.st === 'setup' ? 'choosing skills and a hero' : 'getting ready'}…`;
    const node = p.f >= 0 ? R.map[p.f]?.[p.i] : null;
    const where = node ? nodeName(node) : 'the camp';
    return `${pn()}${p.hero ? ` · ${esc(heroById(p.hero).name)}` : ''} · Progress ${Math.max(1, p.f + 1)} · ${esc(where)} · ${COOP_ST[p.st] ?? 'on the way'} · ${p.balls} balls${C.link.away() ? ' · connection dropped' : ''}`;
  };

  /** The stop this player came from on the step before (-1: none). */
  function prevStop(R: RunState) { return R.progress > 0 ? (R.path ?? [])[R.progress - 1] ?? -1 : -1; }
  /** Where a player stands in the run, for who can play a stop together. */
  interface Spot { f: number; i: number; pv: number; done: number; balls: number }
  const mine = (): Spot => { const R = run(); return { f: R.progress, i: R.node, pv: prevStop(R), done: w.book.coopRun!.ok.length - 1, balls: R.balls }; };
  const theirs = (): Spot | null => { const p = w.co?.p; return p && p.f >= -1 ? { f: p.f, i: p.i, pv: p.pv, done: p.done, balls: p.balls } : null; };
  /** Can this player play stop (f, i) of the shared map? 'join': it is their stop too (they stand on it, or their
   *  trail leads there on this step, or they stand on another stop of this step not played yet that the same stop
   *  before leads to as well: they go over to it); 'help': they are through this step already and lend a hand with
   *  their balls; null: not now. */
  function joinable(a: Spot | null, f: number, i: number): 'join' | 'help' | null {
    if (!a || a.balls < 1) return null;
    if (a.done >= f) return 'help';
    if (a.f === f) {
      if (a.i === i) return 'join';
      // another stop of this step, not played yet: the stop they came from leads here too
      if (a.done < f - 1) return null;
      const from = f === 0 ? run().map[0].map((_, k) => k) : a.pv >= 0 ? run().map[f - 1]?.[a.pv]?.next ?? [] : [];
      return from.includes(i) ? 'join' : null;
    }
    if (a.f !== f - 1 || a.done < f - 1) return null;
    const next = f === 0 ? run().map[0].map((_, k) => k) : run().map[f - 1]?.[a.i]?.next ?? [];
    return next.includes(i) ? 'join' : null;
  }
  /** the friend is free to answer an invitation: on the map (or on a trail), or choosing how to play a stop, not in a
   *  level, shop or shrine */
  const partnerFree = () => !!w.co && !w.co.gone && !!w.co.p && ['map', 'trail', 'choose', 'invited'].includes(w.co.p.st);
  const sameStop = (rd: CoopReady | null | undefined, f: number, i: number) => !!rd && rd.f === f && rd.i === i;

  /** A level reached on the map (or tried again): alone, or with the friend after an invitation. Elites and the boss
   *  are played together whenever the friend can. `note`: a line shown above the choice (the friend declined this
   *  player's invitation); it stays until this player chooses. */
  function coopEnter(n: MapNode, note = '') {
    // never over a level being played (the friend's state stays 'joint' or 'play' too)
    if (c.levelOn()) { console.warn('the choice of how to play a level was about to cover the running level, not shown'); return; }
    const C = w.co!, R = run(), f = R.progress, i = R.node;
    if (R.balls < 1) { meOut(); return; }
    R.playing = true;
    save();
    const must = n.kind === 'elite' || n.kind === 'boss';
    if (C.gone) { if (must) jointWait(n); else playNode(n); return; }
    coopSt('choose');
    let shown = '';
    // the friend waits here already (they invited this player, or they try this stop again too): never pulled in
    // on its own, this player chooses (Join, or Play alone, which declines the friend's invitation)
    const waiting = () => (C.p?.st === 'wait' && sameStop(C.p.ready, f, i) && !C.p.ready!.help ? C.p.ready! : null);
    const draw = () => {
      if (w.co !== C || C.st !== 'choose') return;
      const wt = waiting();
      const can = joinable(theirs(), f, i), free = !!can && partnerFree();
      const html = `<div class="run-log coop-line">${partnerLine()}</div>${note && !wt ? `<div class="run-log">${note}</div>` : ''}${wt ? `<div class="run-log">${pn()} is waiting to play ${n.kind === 'boss' ? 'this fight' : 'this level'} with you</div>` : ''}`;
      const first = wt ? `<button class="btn primary" id="b-wcwith">Join ${pn()}</button>` : `<button class="btn primary" id="b-wcinv" ${free ? '' : 'disabled'}>Invite ${pn()}</button>`;
      const btns = `${first}${must ? '' : '<button class="btn secondary" id="b-wcalone">Play alone</button>'}`;
      if (html + btns === shown && c.ui.querySelector('.coop-note')) return;
      shown = html + btns;
      coopNote(n.kind === 'boss' ? esc(bossName(n)) : esc(levelById(n.stage).name), html, btns);
      on('#b-wcinv', () => jointWait(n, true));
      // the friend may have stopped waiting meanwhile: then this player waits for them (they see the invitation)
      on('#b-wcwith', () => { if (waiting()) jointWait(n); else jointWait(n, true); });
      on('#b-wcalone', () => { const inv = waiting()?.inv; if (inv) C.dec = [...C.dec.slice(-9), inv]; playNode(n); });
    };
    draw();
    C.onP = draw;
  }
  /** Waiting at a level to play it together (the host starts it once both wait there). `invite`: this player
   *  invited the friend; a decline brings back the choice. `help`: this player answered the friend's invitation
   *  to a step they are through already. */
  function jointWait(n: MapNode, invite = false, help?: CoopReady) {
    const C = w.co!, R = run(), bark = w.again !== `${R.progress}:${R.node}` ? levelStartBalls(R, n).n : 0;
    const f = help ? help.f : R.progress, i = help ? help.i : R.node;
    const inv = invite ? Math.random().toString(36).slice(2, 10) : undefined;
    C.ready = { f, i, hero: R.hero, balls: Math.max(1, R.balls + (help ? 0 : bark)), mods: runMods(R, n), target: n.target ? levelTarget(R, n) : 0, inv, help: help ? true : undefined, rs: 1, field: fieldSources(R, n), cu: curseField(R) };
    coopSt('wait');
    let shown = '';
    const back = (note = '') => { if (w.co !== C) return; C.ready = null; if (help) mapScreen(); else coopEnter(n, note); };
    const draw = () => {
      if (w.co !== C || C.st !== 'wait') return;
      const p = C.p;
      // the decline stays written on the choice: a toast alone went with the screen drawn anew right after it
      if (inv && p?.dec === inv) { back(`${pn()} declined your invitation`); return; }
      // the invitation is answered by coming here; the friend went off to something else (or invites to another
      // stop themselves: the host's invitation stands, the guest's gives way)
      const away = p && !C.gone && !['map', 'trail', 'choose', 'invited', 'wait'].includes(p.st);
      const other = p?.st === 'wait' && !sameStop(p.ready, f, i) && !C.link.host;
      if (!help && (away || other)) { back(); return; }
      if (help && (!p || p.st !== 'wait' || !sameStop(p.ready, f, i))) { back(); return; }
      const html = `<div class="run-log coop-line">${partnerLine()}</div>`;
      if (html === shown && c.ui.querySelector('.coop-note')) return;
      shown = html;
      const title = n.kind === 'boss' ? esc(bossName(n)) : esc(levelById(n.stage).name);
      coopNote(title, html, C.gone ? '' : `<button class="btn secondary" id="b-wccancel">${help ? 'Back' : 'Cancel'}</button>`);
      on('#b-wccancel', () => back());
    };
    draw();
    C.onP = draw;
    hostJoint();
  }
  /** The friend invites this player to their stop: join (going there, or lending a hand on a step already
   *  done) or decline. */
  function invited(inv: CoopReady) {
    const C = w.co!, R = run(), n = R.map[inv.f]?.[inv.i], how = joinable(mine(), inv.f, inv.i);
    if (!n || !how || !inv.inv) return;
    const was = C.st === 'choose' && R.progress >= 0 ? R.map[R.progress][R.node] : null;
    // already choosing how to play this very stop: that menu offers Join (never straight in)
    if (was && how === 'join' && R.progress === inv.f && R.node === inv.i) { C.onP?.(); return; }
    coopSt('invited');
    const back = () => { if (w.co !== C) return; if (was) coopEnter(was); else mapScreen(); };
    coopNote(n.kind === 'boss' ? esc(bossName(n)) : esc(levelById(n.stage).name), `<div class="run-log">${esc(C.link.partner || 'Your friend')} invites you · Progress ${inv.f + 1}</div>`,
      '<button class="btn primary" id="b-wcyes">Join</button><button class="btn secondary" id="b-wcdec">Decline</button>');
    on('#b-wcyes', () => {
      if (w.co !== C || !C.p || C.p.st !== 'wait' || C.p.ready?.inv !== inv.inv) { back(); return; }
      if (how === 'help') { jointWait(n, false, inv); return; }
      if (R.balls < 1) { meOut(); return; }
      if (R.progress !== inv.f || R.node !== inv.i) { R.progress = inv.f; R.node = inv.i; R.path = [...(R.path ?? []).slice(0, inv.f), inv.i]; }
      R.trail = undefined;
      R.playing = true;
      save();
      jointWait(n);
    });
    on('#b-wcdec', () => { C.dec = [...C.dec.slice(-9), inv.inv!]; back(); });
    // the invitation is taken back: back to where this player was
    C.onP = () => { if (w.co === C && C.st === 'invited' && !(C.p?.st === 'wait' && C.p.ready?.inv === inv.inv)) back(); };
  }
  /** Host: both wait at the same level, so it begins: one field (the level as it is, the run's mastery tier), each
   *  player's own balls and shot rules, and a target 10% above their average (their own targets differ only through
   *  relics and curses that change score targets). */
  function hostJoint() {
    const C = w.co;
    if (!C || !C.link.host || C.st !== 'wait' || !C.ready || !C.p?.ready || C.p.st !== 'wait' || C.gone) return;
    const a = C.ready, b = C.p.ready;
    if (a.f !== b.f || a.i !== b.i) return;
    const R = run(), n = R.map[a.f]?.[a.i];
    if (!n) return;
    const bare: RunState = { ...R, relics: [], curses: [], skills: [], warm: false, hero2: undefined };
    const field = runMods(bare, n);
    // what both players' relics and skills put on the field counts for both (the same relic family or skill once, the higher tier)
    for (const s of mergeFieldSources(a.field ?? [], b.field ?? [])) addFieldPart(field, s.part);
    const target = a.target || b.target ? Math.round(((a.target + b.target) / 2 * 1.1) / 500) * 500 : 0;
    field.target = target;
    const g: CoopGo = { rid: Math.random().toString(36).slice(2, 10), f: a.f, i: a.i, heroes: [a.hero, b.hero], balls: [a.balls, b.balls], mods: [a.mods, b.mods], field, target, cu: [a.cu ?? {}, b.cu ?? {}] };
    // every start of the level (a try again too) gets new colours, if the friend's build reads the seed sent with it
    if (a.rs === 1 && b.rs === 1) g.seed = runSeed();
    C.link.send({ t: 'wgo', ...g });
    jointGo(g);
  }
  /** A level played together starts (on the host's word). */
  function jointGo(g: CoopGo) {
    const C = w.co!, R = run();
    const help = !!C.ready?.help;
    if (C.st !== 'wait' || !C.ready || C.ready.f !== g.f || C.ready.i !== g.i || (!help && (R.progress !== g.f || R.node !== g.i))
      || !Array.isArray(g.heroes) || !Array.isArray(g.balls) || !Array.isArray(g.mods) || !objOrNull(g.field)) {
      C.link.send({ t: 'wno', rid: g.rid });
      return;
    }
    C.joint = g; C.ready = null;
    coopSt('joint');
    // lending a hand on a step already done: this player's own stop stays as it is
    if (!help) { R.playing = true; save(); }
    const n = R.map[g.f][g.i], L = levelById(n.stage), me = C.link.host ? 0 : 1, boss = n.kind === 'boss';
    // the host's seed for this start; without one (a host with an older build, or a friend's build that does not read
    // it) the seed both players work out from the run and the stop
    const seed = Number.isInteger(g.seed) && g.seed! >= 0 && g.seed! < 1e9 ? g.seed! : (R.seed + g.f * 7919 + g.i * 104729) % 1e9;
    const names: [string, string] = me === 0 ? ['You', C.link.partner || 'Friend'] : [C.link.partner || 'Friend', 'You'];
    const extra: LevelExtras = {
      seed, mods: g.field, carry: !boss, relics: relicChips(R),
      label: boss ? 'Wildwood Co-op · Boss' : `Wildwood Co-op · ${g.f + 1}/${R.map.length}${n.kind === 'elite' ? ' · Elite' : ''}`,
      intro: boss ? [L.name, `Defeat ${bossName(n)} together!`] : [n.kind === 'elite' ? 'Elite Level · Together' : 'Together', `Reach ${fmt(g.target)} points as a team`],
    };
    c.startExtraLevel(L, g.heroes[0], 'wild', extra, (r) => (help ? helpEnd(n, g, r) : jointEnd(n, g, r)), {
      exit: () => coopLeaveNow(), run: R.seed,
      duel: { heroes: [g.heroes[0], g.heroes[1]], names, first: 0, round: 1, online: { link: C.link.duel(g.rid), me, seed, trail: C.link.partnerTrail }, coop: { balls: [g.balls[0], g.balls[1]], mods: [g.mods[0], g.mods[1]], curses: [curseOf(g.cu?.[0]), curseOf(g.cu?.[1])] } },
    });
  }
  /** Host: the friend could not start the level after all (they had just gone alone): back to the stop. */
  function jointAbort(rid: string) {
    const C = w.co;
    if (!C || C.joint?.rid !== rid || C.st !== 'joint') return;
    c.leaveLevel();
    C.joint = null;
    const R = run();
    if (R.progress >= 0 && w.book.coopRun!.ok.length - 1 < R.progress) coopEnter(R.map[R.progress][R.node]);
    else mapScreen();
  }
  /** A level played together is over: each player takes their own score, balls, coins and stats from it. */
  function jointEnd(n: MapNode, g: CoopGo, r: GameResult) {
    const C = w.co;
    if (!C) return;
    const me = C.link.host ? 0 : 1, side = r.duel?.[me];
    const team = (r.duel ?? []).reduce((a, s) => a + s.score, 0);
    const own: GameResult = { ...r, score: side?.score ?? 0, balls: side?.balls ?? 0, coins: side?.coins ?? 0, stats: side?.stats ?? r.stats, rewards: r.sideRewards?.[me] };
    C.joint = null;
    c.record('wild', run().hero, own);
    levelEnd(n, own, Promise.resolve(null), { target: g.target, team });
  }
  /** A level this player helped the friend with (a step they were through already): they keep the balls left and
   *  the coins from gold pegs; nothing else of their run changes. */
  function helpEnd(n: MapNode, g: CoopGo, r: GameResult) {
    const C = w.co;
    if (!C) return;
    const me = C.link.host ? 0 : 1, side = r.duel?.[me], R = run();
    const team = (r.duel ?? []).reduce((a, s) => a + s.score, 0);
    C.joint = null;
    c.record('wild', R.hero, { ...r, score: side?.score ?? 0, balls: side?.balls ?? 0, coins: side?.coins ?? 0, stats: side?.stats ?? r.stats });
    R.balls = Math.max(0, side?.balls ?? 0);
    R.coins += side?.coins ?? 0;
    w.helpedOut = r.won && R.balls < 1 ? w.book.coopRun!.id : null;
    save();
    h(`<div class="screen results ${r.won ? 'win' : 'lose'}">
        <div class="res-card">
          ${heroMedal(heroById(R.hero))}
          <div class="ribbon"><span>${r.won ? 'Level Cleared!' : 'Target Missed'}</span></div>
          <div class="level-name">${esc(levelById(n.stage).name)} · Progress ${g.f + 1}/${R.map.length}</div>
          <div class="score-label">Your score</div>
          <div class="big-score done">${fmt(side?.score ?? 0)}</div>
          ${g.target ? `<div class="result-line">Team ${fmt(team)} of ${fmt(g.target)} · ${r.won ? 'reached ✦' : 'missed'}</div>` : ''}
          <div class="daily-stats"><div><b>${R.balls}</b><small>Balls left</small></div><div><b>${R.coins}</b><small>Coins</small></div><div><b>${side?.coins ?? 0}</b><small>From gold</small></div></div>
          <div class="row"><button class="btn primary" id="b-wnext">Continue</button></div>
        </div></div>`);
    coopSt('result');
    on('#b-wnext', () => { c.leaveLevel(); resumeRun(); });
  }
  /** The friend has left the room: a level played together stops; anything else is saved and waits. */
  function coopGone() {
    const C = w.co;
    if (!C) return;
    C.gone = true;
    if (C.st === 'joint') c.leaveLevel();
    if (['joint', 'wait', 'choose', 'hi', 'setup', 'over'].includes(C.st) || !coopHere()) {
      if (C.st === 'over') { toast(`${C.link.partner || 'Your friend'} left the room`); return; }
      coopNote('Wildwood Co-op', `<p class="foot" style="text-align:center">${pn()} has left the room.${coopHere() ? ' Co-op runs cannot be continued: leave the room to end this run (its Seeds of Light are counted).' : ''}</p>`);
      return;
    }
    toast(`${C.link.partner || 'Your friend'} left the room.`);
    C.onP?.();
  }

  return { pn, coopHere, coopStart, coopEnd, coopNote, coopLeaveAsk, coopLeaveNow, coopSend, coopSt, coopMsg, coopResolve, outOfBalls, friendOut, markStep, coopBlock, partnerLine, coopEnter, coopGone };
}
export type WildCoop = ReturnType<typeof createWildCoop>;
