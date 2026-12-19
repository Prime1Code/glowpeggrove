// Wildwood: the relics of a choice are revealed one by one, each by its rarity (the rarer, the longer and grander).
// Only looks: nothing here is saved, and it changes nothing about which relics are offered.
//
//   'level'  after a level (also an Elite Level): the cards lie face down and turn over from left to right; a rarer card
//            glows in its colour before it turns, an Epic one trembles, a Legendary one dims the screen around it,
//            rises, turns with a gong and the Grand Finale's rays, sparks, rainbow rim and falling stars
//   'quick'  Keepsake and a reroll: all cards turn together at once; only Epic and Legendary get their (short) burst
//   'shine'  shop and shrine: the cards are face up from the start; only Epic and Legendary get a short burst
// A tap anywhere while the cards are still turning shows them all at once (and picks nothing).

import { audio } from './audio';

export type RevealMode = 'level' | 'quick' | 'shine';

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

/** the sound as a card lies face up, by rarity: Common only its flip, Uncommon a soft two-note chime, Rare a gem,
 *  Epic magic, Legendary the gong */
const SOUND: Array<() => void> = [
  () => {},
  () => {},
  () => { audio.play('note10', { volume: 0.28 }); setTimeout(() => audio.play('note13', { volume: 0.22 }), 70); },
  () => audio.play('gem', { volume: 0.55, rate: 1.05 }),
  () => audio.play('magic', { volume: 0.5 }),
  () => audio.play('gong', { volume: 0.45 }),
];
/** the swell while an Epic or a Legendary card charges */
const charging = () => audio.play('swell', { volume: 0.35, rate: 1.35 });
/** The card's turn, like a playing card flipped over, in two sounds timed to it: the swish (loudest SWISH_PEAK ms in)
 *  as the card stands on its edge, the snap (LAND_PEAK ms in) as it lies flat, face up. */
const SWISH_PEAK = 31, LAND_PEAK = 10;
/** where in the second half of the turn (0..1 of its time) the card lies flat before its little overshoot: from its
 *  easing, cubic-bezier(.2,.8,.3,1), and its keyframes (-90° to 8° at 0.65, so 0° at 0.597 of the way) */
const FLAT_AT = 0.184;

/**
 * Reveal the relic cards (`.ware`) in `wares`, which sits in the screen `screen`. `note`: an element to show only once
 * a Legendary relic is face up (the "A Legendary relic glows among them!" line), so it gives nothing away before.
 */
export function revealRelics(screen: HTMLElement, wares: HTMLElement, mode: RevealMode, note?: HTMLElement | null) {
  const cards = [...wares.querySelectorAll<HTMLElement>('.ware')];
  if (!cards.length) return;
  // no Web Animations (an old browser): the cards are simply face up, as with reduced motion
  const calm = reduced() || typeof cards[0].animate !== 'function';
  if (mode === 'shine') {
    if (calm) return;
    let at = 380;
    for (const card of cards) {
      const r = rarityOf(card);
      if (r < 4) continue;
      setTimeout(() => {
        if (!card.isConnected) return;
        // only a glint on cards already face up: if it fails, nothing is in the way, so it is just left out
        try {
        card.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: r === 5 ? 700 : 500, easing: 'ease-out' });
        burst(card, r, true);
        SOUND[r]();
        } catch (e) { console.warn('relic reveal: glint failed', e); }
      }, at);
      at += r === 5 ? 500 : 300;
    }
    return;
  }

  // face down: a wooden back with a glowing seed in the medal; nothing can be picked until every card is up
  for (const card of cards) {
    card.style.setProperty('--rc', COLOR[rarityOf(card)]);
    card.classList.add('rv-down');
    card.insertAdjacentHTML('beforeend', '<span class="rv-back" aria-hidden="true"><span class="rv-seed"></span></span>');
  }
  if (note) note.classList.add('rv-hidden');
  screen.classList.add('rv-busy');
  const timers: number[] = [], anims: Animation[] = [];
  const cued: [AudioBufferSourceNode, number][] = [];
  let finished = false;
  // whatever goes wrong while the cards turn, they end face up and can be picked: a step that fails ends the reveal at once
  const safely = (f: () => void) => () => { if (finished || !screen.isConnected) return; try { f(); } catch (e) { console.warn('relic reveal failed, cards shown at once', e); finish(); } };
  const later = (ms: number, f: () => void) => { timers.push(window.setTimeout(safely(f), ms)); };

  const faceUp = (card: HTMLElement) => {
    card.querySelector('.rv-back')?.remove();
    card.classList.remove('rv-down', 'rv-charge');
    if (rarityOf(card) === 5) { card.classList.add('rv-aura'); note?.classList.remove('rv-hidden'); }
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    anims.forEach((a) => a.cancel());
    const now = performance.now();
    for (const [src, at] of cued) if (at > now) { try { src.stop(); } catch { /* already over */ } }
    cards.forEach(faceUp);
    screen.classList.remove('rv-busy', 'rv-dim');
    screen.querySelectorAll('.rv-focus').forEach((e) => e.classList.remove('rv-focus'));
    screen.removeEventListener('click', skip, true);
  };
  // a tap while the cards still turn shows them all, and does nothing else (no card or button is pressed by it)
  const skip = (e: Event) => { e.stopPropagation(); e.preventDefault(); finish(); };
  screen.addEventListener('click', skip, true);

  /** turn the card over: to its edge, the back goes, and the face comes round with a little overshoot */
  const shake = new Map<HTMLElement, Animation>();
  /** sounds set for later (ms from now); a tap that shows all cards stops those that have not started yet */
  const cueSound = (name: 'flip' | 'flipland', ms: number, opts: { volume: number; rate: number }) => {
    const src = audio.play(name, { ...opts, minGap: 0, delay: Math.max(0, ms) / 1000 });
    if (src) cued.push([src, performance.now() + Math.max(0, ms)]);
  };
  const turn = (card: HTMLElement, ms: number, then?: () => void) => {
    const r = rarityOf(card);
    // a Legendary card turns where it rose to while it charged
    const outMs = ms * 0.45, inMs = ms * 0.55 + (r >= 4 ? 220 : 0);
    const from = mode === 'level' && r === 5 ? 'translateY(-12px) scale(1.05)' : mode === 'level' && r === 4 ? 'scale(1.02)' : 'scale(1)';
    const out = card.animate([{ transform: `perspective(800px) ${from} rotateY(0deg)` }, { transform: 'perspective(800px) translateY(-6px) scale(1.04) rotateY(90deg)' }],
      { duration: outMs, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    anims.push(out);
    // the two sounds follow the turn as it really runs: once it has started on the page's timeline (its second half
    // starts right where the first ends, see below), both are set on the audio clock, which keeps time even when the
    // page is busy (a timer could fire late and split sound and picture)
    const rate = rnd(0.95, 1.06);
    void out.ready.then(() => {
      if (finished || out.startTime == null) return;
      const edge = Number(out.startTime) + outMs - performance.now();
      cueSound('flip', edge - SWISH_PEAK / rate, { volume: 0.55, rate });
      cueSound('flipland', edge + FLAT_AT * inMs - LAND_PEAK, { volume: 0.75, rate: rnd(0.96, 1.05) });
    }).catch(() => { /* the turn was cancelled (a tap showed all cards): no sound for it */ });
    out.onfinish = safely(() => {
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
      anims.push(back);
      then?.();
    });
  };

  if (mode === 'quick' || calm) {
    cards.forEach((card, i) => later(calm ? 0 : 120 + i * 90, () => {
      if (calm) { faceUp(card); return; }
      turn(card, 380, () => {
        const r = rarityOf(card);
        if (r >= 4) { burst(card, r, true); SOUND[r](); }
      });
    }));
    later(calm ? 10 : 120 + cards.length * 90 + 450, finish);
    return;
  }

  // after a level: one after the other, left to right (the cards as they are laid out, not sorted by rarity)
  let at = 480;
  cards.forEach((card) => {
    const r = rarityOf(card), charge = CHARGE[r], flip = FLIP[r];
    later(at, () => {
      // a card below the screen's edge (a phone, more cards to choose from) comes into view before it turns
      const b = card.getBoundingClientRect();
      if (b.top < 0 || b.bottom > window.innerHeight) card.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      card.classList.add('rv-charge');
      if (r === 5) {
        screen.classList.add('rv-dim');
        card.classList.add('rv-focus');
        charging();
        const a = tremble(card, charge, 3.2, 12);
        anims.push(a); shake.set(card, a);
      } else if (r === 4) {
        charging();
        const a = tremble(card, charge, 2.2, 0);
        anims.push(a); shake.set(card, a);
      }
    });
    later(at + charge, () => {
      turn(card, flip, () => {
        burst(card, r, false);
        SOUND[r]();
        if (r === 5) { starfall(screen); legendBanner(screen, card); }
      });
    });
    at += charge + flip + (r === 5 ? LEGEND_HOLD : r === 4 ? 160 : 60);
    if (r === 5) later(at - 150, () => { screen.classList.remove('rv-dim'); card.classList.remove('rv-focus'); });
  });
  later(at + 150, finish);
}
