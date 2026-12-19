// Wildwood: the relics of a choice are revealed one by one, each by its rarity (the rarer, the longer and grander).
// Only looks: nothing here is saved, and it changes nothing about which relics are offered.
//
//   'level'  after a level (also an Elite Level): the cards lie face down and turn over from left to right; a rarer card
//            glows in its colour before it turns, an Epic one trembles, a Legendary one dims the screen around it,
//            rises, turns to the opening of the Ode to Joy with the Grand Finale's rays, sparks, rainbow rim and falling stars
//   'quick'  Keepsake, shrine, shop and a reroll: the cards turn quickly one after another; only Epic and Legendary
//            get their (short) burst
// Once face up, each card keeps a quiet light running round its rim in its rarity's colour (style.css).
// A tap anywhere while the cards are still turning shows them all at once (and picks nothing).

import { audio } from './audio';

export type RevealMode = 'level' | 'quick';

const COLOR = ['', '#c4c4cc', '#72dc5e', '#5aa8ff', '#b98cff', '#ffc94a'];
/** after a level: how long a card of each rarity charges before it turns, and how long the turn takes (ms) */
const CHARGE = [0, 0, 120, 380, 800, 1250];
const FLIP = [0, 340, 400, 440, 480, 560];
/** after a Legendary turned: the pause before the next card */
const LEGEND_HOLD = 600;

const rarityOf = (el: HTMLElement) => Number(/\br([1-5])\b/.exec(el.className)?.[1] ?? 1);
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** a short-lived effect element inside `parent`, removed after `ms` */
function fx(parent: HTMLElement, cls: string, html = '', ms = 1600, style = ''): HTMLElement {
  const el = document.createElement('i');
  el.className = `rv-fx ${cls}`;
  if (style) el.setAttribute('style', style);
  el.innerHTML = html;
  parent.appendChild(el);
  setTimeout(() => el.remove(), ms);
  return el;
}

/** a ring of `n` sparks flying out of the card's middle */
const sparks = (card: HTMLElement, n: number, reach: number, ms: number) =>
  fx(card, 'rv-sparks', Array.from({ length: n }, (_, i) =>
    `<i style="--a:${((i / n) * 360 + rnd(-8, 8)).toFixed(0)}deg;--r:${(reach * rnd(0.75, 1.2)).toFixed(0)}px;--d:${rnd(0, 0.12).toFixed(2)}s"></i>`).join(''), ms);

/** The burst once a card is face up: small for Common, grand for Legendary. `short`: the shop's and the shrine's. */
function burst(card: HTMLElement, r: number, short: boolean) {
  const w = card.offsetWidth || 200;
  card.style.setProperty('--rc', COLOR[r]);
  if (r === 1) { fx(card, 'rv-dust', Array.from({ length: 7 }, (_, i) => `<i style="--x:${(i - 3) * 22}px;--d:${(i % 3) * 0.04}s"></i>`).join(''), 900); return; }
  if (r === 2) {
    fx(card, 'rv-motes', Array.from({ length: 9 }, () =>
      `<i style="left:${rnd(10, 90).toFixed(0)}%;top:${rnd(30, 80).toFixed(0)}%;--y:${rnd(-90, -50).toFixed(0)}px;--x:${rnd(-18, 18).toFixed(0)}px;--d:${rnd(0, 0.35).toFixed(2)}s;--t:${rnd(1.1, 1.6).toFixed(2)}s"></i>`).join(''), 2200);
    return;
  }
  fx(card, 'rv-ring', '', 1200);
  fx(card, 'rv-shine', '<i></i>', 1300);
  if (r === 3) return;
  fx(card, 'rv-ring rv-ring2', '', 1400);
  sparks(card, r === 5 ? 18 : 12, w * (r === 5 ? 0.95 : 0.7), 1500);
  fx(card, 'rv-rays', '', short ? 1100 : 1700, `--s:${(w * (r === 5 ? 2.1 : 1.6)).toFixed(0)}px`);
  if (r === 5) fx(card, 'rv-rim', '<i></i>', short ? 1300 : 1900);
}

/** golden stars falling over the whole screen (a Legendary after a level) */
function starfall(screen: HTMLElement) {
  const n = 26;
  fx(screen, 'rv-stars', Array.from({ length: n }, (_, k) =>
    `<i style="left:${rnd(2, 98).toFixed(1)}%;--d:${rnd(0, 0.9).toFixed(2)}s;--t:${rnd(1.8, 2.8).toFixed(2)}s;--x:${rnd(-40, 40).toFixed(0)}px;background:${['#ffe27a', '#fff3c4', '#ffc94a', '#ffd45a'][k % 4]}"></i>`).join(''), 4000);
}

/** the Grand Finale's ribbon banner, "LEGENDARY!", over the card */
function legendBanner(screen: HTMLElement, card: HTMLElement) {
  const b = card.getBoundingClientRect(), s = screen.getBoundingClientRect();
  const wpx = Math.min(window.innerWidth * 0.9, 560);
  const sp = Array.from({ length: 14 }, (_, i) => `<i class="sp" style="--a:${(i / 14) * 360}deg;--d:${(0.1 + Math.random() * 0.4).toFixed(2)}s;--r:${(0.8 + Math.random() * 0.5).toFixed(2)}"></i>`).join('');
  const el = fx(screen, 'fbanner rv-banner', `<i class="rays"></i>${sp}<div class="plate"><span>LEGENDARY!</span><i class="shine"></i></div>`, 2300,
    `--w:${wpx}px;--fs:1;left:${(b.left - s.left + b.width / 2).toFixed(0)}px;top:${Math.max(wpx * 0.14, b.top - s.top + screen.scrollTop - 8).toFixed(0)}px`);
  return el;
}

/** Jitter keyframes: the card trembles and (`rise`) lifts and grows while it charges. */
function tremble(card: HTMLElement, ms: number, amp: number, rise: number) {
  const n = Math.max(6, Math.round(ms / 45)), frames: Keyframe[] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, a = amp * (0.3 + k) * (i === n ? 0 : 1);
    frames.push({ transform: `translate(${rnd(-a, a).toFixed(1)}px, ${(rnd(-a, a) * 0.6 - rise * k).toFixed(1)}px) scale(${(1 + 0.05 * k * (rise ? 1 : 0.4)).toFixed(3)})` });
  }
  return card.animate(frames, { duration: ms, easing: 'linear', fill: 'forwards' });
}

/** the sounds of the card heard last (its charge and its reveal): a new card's sound fades them out quickly, so two
 *  cards turning close together do not ring over each other */
let lastSounds: (AudioBufferSourceNode | undefined)[] = [];
/** the card heard last began with its charge (the swell): its reveal sound joins it instead of fading it */
let charged = false;
const cardSound = (play: () => (AudioBufferSourceNode | undefined)[]) => {
  if (!charged) { lastSounds.forEach((s) => s && audio.fade(s, 150)); lastSounds = []; }
  charged = false;
  lastSounds.push(...play());
};
/** the sound as a card lies face up, by rarity: Common only its flip, Uncommon a quick rising harp run (C5 E5 G5 C6 of
 *  the peg chimes), Rare a gem, Epic magic, Legendary the opening of the Grand Finale's Ode to Joy */
const SOUND: Array<() => void> = [
  () => {},
  () => {},
  () => cardSound(() => (['note05', 'note07', 'note08', 'note10'] as const).map((n, i) => audio.play(n, { volume: 0.26 - i * 0.02, delay: i * 0.055, minGap: 0 }))),
  () => cardSound(() => [audio.play('gem', { volume: 0.55, rate: 1.05 })]),
  () => cardSound(() => [audio.play('magic', { volume: 0.5 })]),
  () => cardSound(() => [audio.odeClip(2.5, 0.9)]),
];
/** the swell while an Epic or a Legendary card charges: it begins the card's sound, so the one before fades out */
const charging = () => { charged = false; cardSound(() => [audio.play('swell', { volume: 0.35, rate: 1.35 })]); charged = true; };
/** The card's turn, like a playing card flipped over, in two sounds timed to it: the swish (loudest SWISH_PEAK ms in)
 *  as the card stands on its edge, the snap (LAND_PEAK ms in) as it lies flat, face up. */
const SWISH_PEAK = 31, LAND_PEAK = 10;
/** where in the second half of the turn (0..1 of its time) the card lies flat before its little overshoot: from its
 *  easing, cubic-bezier(.2,.8,.3,1), and its keyframes (-90° to 8° at 0.65, so 0° at 0.597 of the way) */
const FLAT_AT = 0.184;

/** How a choice of relics is revealed. `shown`: ids of cards already face up in this choice (kept by the caller, so
 *  drawing the same choice again, after the first of two picks or a co-op message, does not hide them again); the
 *  reveal adds each card it turns. `button`: with it the cards wait face down until the player turns them, one by a
 *  tap on it, or all by this button (in order, as they would turn by themselves); without it they turn by themselves.
 *  `note`: an element to show only once a Legendary relic is face up ("A Legendary relic glows among them!"), so it
 *  gives nothing away before. */
export interface RevealOpts { shown?: Set<string>; button?: HTMLElement | null; note?: HTMLElement | null }

/**
 * Reveal the relic cards (`.ware`) in `wares`, which sits in the screen `screen`.
 */
export function revealRelics(screen: HTMLElement, wares: HTMLElement, mode: RevealMode, opts: RevealOpts = {}) {
  const shown = opts.shown ?? new Set<string>(), button = opts.button ?? null, note = opts.note ?? null;
  // a relic already bought in this shop stays face up
  const cards = [...wares.querySelectorAll<HTMLElement>('.ware:not(.sold)')];
  const idOf = (card: HTMLElement) => card.dataset.id ?? '';
  // no Web Animations (an old browser): the cards simply turn face up, as with reduced motion
  const calm = reduced() || (cards.length > 0 && typeof cards[0].animate !== 'function');

  const faceUp = (card: HTMLElement) => {
    card.querySelector('.rv-back')?.remove();
    card.classList.remove('rv-down', 'rv-charge');
    shown.add(idOf(card));
    if (rarityOf(card) === 5) { card.classList.add('rv-aura'); note?.classList.remove('rv-hidden'); }
  };
  const down = () => cards.filter((c) => c.classList.contains('rv-down'));

  // face down: a wooden back with a glowing seed in the medal; a face-down card cannot be picked
  for (const card of cards) {
    if (shown.has(idOf(card))) { faceUp(card); continue; }
    card.style.setProperty('--rc', COLOR[rarityOf(card)]);
    card.classList.add('rv-down');
    card.insertAdjacentHTML('beforeend', '<span class="rv-back" aria-hidden="true"><span class="rv-seed"></span></span>');
  }
  if (!down().length) { if (button) button.style.display = 'none'; return; }
  if (note && !cards.some((c) => rarityOf(c) === 5 && !c.classList.contains('rv-down'))) note.classList.add('rv-hidden');

  /** the cards turning now: their timers, animations and sounds set for later; null while nothing turns */
  let run: { cards: HTMLElement[]; timers: number[]; anims: Animation[]; cued: [AudioBufferSourceNode, number][] } | null = null;
  let done = false;
  /** whatever goes wrong while cards turn, they end face up and can be picked: a failing step ends the reveal at once */
  const safely = (f: () => void) => () => { if (done || !screen.isConnected) return; try { f(); } catch (e) { console.warn('relic reveal failed, cards shown at once', e); finishAll(); } };
  const later = (ms: number, f: () => void) => { run?.timers.push(window.setTimeout(safely(f), ms)); };

  /** end the cards turning now: each of them face up at once, without the rest of its show */
  const endRun = () => {
    const R = run;
    if (!R) return;
    run = null;
    R.timers.forEach(clearTimeout);
    R.anims.forEach((a) => a.cancel());
    const now = performance.now();
    for (const [src, at] of R.cued) if (at > now) { try { src.stop(); } catch { /* already over */ } }
    R.cards.forEach(faceUp);
    charged = false;
    screen.classList.remove('rv-busy', 'rv-dim');
    screen.querySelectorAll('.rv-focus').forEach((e) => e.classList.remove('rv-focus'));
    if (!down().length) close();
  };
  /** every card face up and the reveal over */
  const close = () => {
    done = true;
    if (button) button.style.display = 'none';
    screen.removeEventListener('click', onTap, true);
  };
  const finishAll = () => {
    if (run) { run.cards.push(...down()); endRun(); }
    down().forEach(faceUp);
    screen.classList.remove('rv-busy', 'rv-dim');
    close();
  };

  /** sounds set for later (ms from now); ending the run stops those that have not started yet */
  const cueSound = (name: 'flip' | 'flipland', ms: number, o: { volume: number; rate: number }) => {
    const src = audio.play(name, { ...o, minGap: 0, delay: Math.max(0, ms) / 1000 });
    if (src && run) run.cued.push([src, performance.now() + Math.max(0, ms)]);
  };
  const shake = new Map<HTMLElement, Animation>();
  /** turn the card over: to its edge, the back goes, and the face comes round with a little overshoot */
  const turn = (card: HTMLElement, ms: number, grand: boolean, then?: () => void) => {
    const r = rarityOf(card), R = run!;
    // a Legendary card turns where it rose to while it charged
    const outMs = ms * 0.45, inMs = ms * 0.55 + (r >= 4 ? 220 : 0);
    const from = grand && r === 5 ? 'translateY(-12px) scale(1.05)' : grand && r === 4 ? 'scale(1.02)' : 'scale(1)';
    const out = card.animate([{ transform: `perspective(800px) ${from} rotateY(0deg)` }, { transform: 'perspective(800px) translateY(-6px) scale(1.04) rotateY(90deg)' }],
      { duration: outMs, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    R.anims.push(out);
    // the two sounds follow the turn as it really runs: once it has started on the page's timeline (its second half
    // starts right where the first ends, see below), both are set on the audio clock, which keeps time even when the
    // page is busy (a timer could fire late and split sound and picture)
    const rate = rnd(0.95, 1.06);
    void out.ready.then(() => {
      if (run !== R || out.startTime == null) return;
      const edge = Number(out.startTime) + outMs - performance.now();
      cueSound('flip', edge - SWISH_PEAK / rate, { volume: 0.55, rate });
      cueSound('flipland', edge + FLAT_AT * inMs - LAND_PEAK, { volume: 0.75, rate: rnd(0.96, 1.05) });
    }).catch(() => { /* the turn was cancelled (a tap showed the cards): no sound for it */ });
    out.onfinish = safely(() => {
      if (run !== R) return;
      faceUp(card);
      shake.get(card)?.cancel();
      const back = card.animate([
        { transform: 'perspective(800px) translateY(-6px) scale(1.04) rotateY(-90deg)' },
        { transform: `perspective(800px) translateY(0) scale(${r >= 4 ? 1.1 : 1.05}) rotateY(8deg)`, offset: 0.65 },
        { transform: 'perspective(800px) translateY(0) scale(1) rotateY(0deg)' },
      ], { duration: inMs, easing: 'cubic-bezier(.2,.8,.3,1)' });
      // the face comes round right where the turn reached its edge, even if this call came a frame late
      if (out.startTime != null) back.startTime = Number(out.startTime) + outMs;
      out.cancel();
      R.anims.push(back);
      then?.();
    });
  };

  /** set one card's show in the run, starting `at` ms from now; returns when the next card may start */
  const show = (card: HTMLElement, at: number): number => {
    const r = rarityOf(card);
    if (calm) { later(at, () => faceUp(card)); return at; }
    if (mode === 'quick') {
      later(at, () => turn(card, 380, false, () => { if (r >= 4) { burst(card, r, true); SOUND[r](); } }));
      return at + 90;
    }
    // after a level: each rarity charges, turns and bursts in its own way
    const charge = CHARGE[r], flip = FLIP[r];
    later(at, () => {
      // a card below the screen's edge (a phone, more cards to choose from) comes into view before it turns
      const b = card.getBoundingClientRect();
      if (b.top < 0 || b.bottom > window.innerHeight) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      card.classList.add('rv-charge');
      if (r >= 4) {
        if (r === 5) { screen.classList.add('rv-dim'); card.classList.add('rv-focus'); }
        charging();
        const a = r === 5 ? tremble(card, charge, 3.2, 12) : tremble(card, charge, 2.2, 0);
        run?.anims.push(a); shake.set(card, a);
      }
    });
    later(at + charge, () => turn(card, flip, true, () => {
      burst(card, r, false);
      SOUND[r]();
      if (r === 5) { starfall(screen); legendBanner(screen, card); }
    }));
    const end = at + charge + flip + (r === 5 ? LEGEND_HOLD : r === 4 ? 160 : 60);
    if (r === 5) later(end - 150, () => { screen.classList.remove('rv-dim'); card.classList.remove('rv-focus'); });
    return end;
  };
  /** turn these cards, one after the other from `at` ms on, left to right as they are laid out (not by rarity) */
  const start = (list: HTMLElement[], at: number) => {
    run = { cards: list, timers: [], anims: [], cued: [] };
    screen.classList.add('rv-busy');
    for (const card of list) at = show(card, at);
    later(at + (mode === 'quick' ? 360 : 150), endRun);
  };

  // A tap while cards turn shows them at once and does nothing else (no card or button is pressed by it). With a
  // button, a tap on a face-down card turns it, the button turns all that are left; other taps go on as usual.
  const onTap = (e: Event) => {
    const t = e.target as Element | null;
    const card = t?.closest<HTMLElement>('.ware.rv-down');
    const hit = run || (card && wares.contains(card)) || (button && t && button.contains(t));
    if (!hit) return;
    e.stopPropagation(); e.preventDefault();
    try {
      if (run) endRun();
      else if (card) start([card], 40);
      else start(down(), 120);
    } catch (err) { console.warn('relic reveal failed, cards shown at once', err); finishAll(); }
  };
  screen.addEventListener('click', onTap, true);
  if (!button) start(down(), mode === 'quick' ? 120 : 480);
}
