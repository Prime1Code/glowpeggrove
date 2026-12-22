// Spending in a Wildwood Run, shown: coins fly from the run bar's coin counter to what was bought in the shop, and the
// balls offered at a shrine float from the ball counter to the offering and sink there in rings of water, then a glow
// rises; balls gained (+3 balls in the shop, Rest at a shrine) fly to the ball counter. Sounds: `coin` per coin and
// `till` once per purchase, `sink` per ball offered and `glow` for the glow, built from the VSCO library like the other
// effects (tools/spendsfx.py); a ball that arrives plays the peg notes, a step higher each. Only a show: the purchase or offering is done and saved before it starts, so closing the game halfway loses
// nothing. The pieces fly in a layer of their own on the page (outside the screens, which are drawn anew after a
// purchase); a tap anywhere ends the show at once, and with reduced motion only the counter changes.

import { cancelFrame, nextFrame } from './background';
import { audio } from './audio';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** the layer the pieces fly in (above every screen, never in the way of a tap) */
function layer() {
  let el = document.querySelector<HTMLElement>('.spend-fx');
  if (!el) { el = document.createElement('div'); el.className = 'spend-fx'; document.body.appendChild(el); }
  return el;
}
const centre = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** One show at a time: a new one (or a tap) ends the one running, its counter at its final number. */
let stop: (() => void) | null = null;

/** pieces flying from `from` to `to` in an arc, one after another; `land(k, delay)` when piece k (0 ...) arrives;
 *  `end(cut)` once all have, or at once with `cut` true when a tap (or the next show) ended it early. `delay` (seconds)
 *  is for its sound: pieces that land in the same frame (a slow frame) sound one after another, not all at once. */
function fly(opts: {
  from: Element; to: Element; n: number; make: () => HTMLElement; gap: number; time: number; lift: number;
  land: (k: number, delay: number) => void; end: (cut: boolean) => void; sink?: number;
}) {
  stop?.();
  const L = layer(), a = centre(opts.from), b = centre(opts.to);
  const pieces = Array.from({ length: opts.n }, () => { const p = opts.make(); p.style.opacity = '0'; L.appendChild(p); return p; });
  const t0 = performance.now(), sink = opts.sink ?? 0, total = (opts.n - 1) * opts.gap + opts.time + sink;
  let landed = 0, raf = 0, over = false;
  const finish = (cut: unknown = true) => {
    if (over) return;
    over = true; cancelFrame(raf); removeEventListener('pointerdown', finish, true);
    for (; landed < opts.n; landed++) opts.land(landed, 0);
    pieces.forEach((p) => p.remove());
    if (stop === finish) stop = null;
    opts.end(cut === true || cut instanceof Event);
  };
  stop = finish;
  addEventListener('pointerdown', finish, true);
  // a little spread, so the pieces do not fly as one
  const jitter = pieces.map((_, k) => ({ dx: ((k * 37) % 11 - 5) * 2.4, lift: opts.lift * (0.85 + ((k * 53) % 7) / 20) }));
  const frame = (now: number) => {
    const e = now - t0;
    let same = 0;
    pieces.forEach((p, k) => {
      const s = (e - k * opts.gap) / opts.time;
      if (s < 0) return;
      if (s >= 1) {
        if (k >= landed) { landed = k + 1; opts.land(k, 0.045 * same++); }
        // sinking (the shrine): shrinks and fades where it landed
        const q = sink ? Math.min(1, (e - k * opts.gap - opts.time) / sink) : 1;
        p.style.opacity = String(1 - q);
        p.style.transform = `translate(${b.x}px, ${b.y + q * 10}px) translate(-50%, -50%) scale(${1 - q * 0.6})`;
        return;
      }
      const t = ease(s), j = jitter[k];
      const x = a.x + (b.x - a.x) * t + j.dx * Math.sin(Math.PI * t), y = a.y + (b.y - a.y) * t - j.lift * Math.sin(Math.PI * t);
      p.style.opacity = String(Math.min(1, s * 6));
      p.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 + 0.25 * Math.sin(Math.PI * t)})`;
    });
    if (e >= total) { finish(false); return; }
    raf = nextFrame(frame);
  };
  raf = nextFrame(frame);
}

/** Coins spent in the shop: `spent` coins fly from the coin counter (`counter`, its number in a <b>, already showing
 *  what is left) to `to`; the number counts down from `before` as they land. `then(cut)` once they have (`cut`: a tap
 *  ended it early, or there was no show) */
export function coinFlight(counter: HTMLElement | null, to: Element | null, spent: number, before: number, coinImg: string, then?: (cut: boolean) => void) {
  const num = counter?.querySelector('b');
  if (!counter || !num || !to || spent <= 0) { then?.(true); return; }
  const after = before - spent;
  if (reduced()) { num.textContent = String(after); then?.(true); return; }
  const n = Math.max(4, Math.min(8, Math.round(spent / 15)));
  num.textContent = String(before);
  counter.classList.add('spending');
  fly({
    from: counter, to, n, gap: 70, time: 520, lift: 70,
    make: () => { const c = document.createElement('img'); c.src = coinImg; c.alt = ''; c.className = 'spend-coin'; return c; },
    land: (k, delay) => {
      num.textContent = String(Math.round(before - spent * (k + 1) / n));
      audio.play('coin', { volume: 0.55, rate: 0.94 + (k % 3) * 0.06, minGap: 0.03, delay });
      if (k === n - 1) audio.play('till', { volume: 0.7, delay });
    },
    end: (cut) => { num.textContent = String(after); counter.classList.remove('spending'); then?.(cut); },
  });
}

/** Balls offered at a shrine: `n` balls float from the ball counter (`counter`, its number in a <b>, still showing
 *  `before`) to the offering `to`, sink there in rings of water, a glow rises from the water; then `done` (also at once
 *  on a tap, and with reduced motion). */
export function ballOffering(counter: HTMLElement | null, to: HTMLElement | null, n: number, before: number, done: () => void) {
  const num = counter?.querySelector('b');
  if (!counter || !num || !to || reduced()) { done(); return; }
  to.classList.add('offering');
  // nothing else on the screen can be picked while the offering sinks (a tap only ends the show)
  const block = document.createElement('div');
  block.className = 'spend-block';
  document.body.appendChild(block);
  let glowed = false;
  fly({
    from: counter, to, n, gap: 170, time: 650, lift: 60, sink: 420,
    make: () => { const b = document.createElement('i'); b.className = 'ico-ball spend-ball'; return b; },
    land: (k, delay) => {
      num.textContent = String(before - k - 1);
      const p = centre(to), ring = document.createElement('i');
      ring.className = 'spend-ripple';
      ring.style.left = `${p.x}px`; ring.style.top = `${p.y + 6}px`;
      layer().appendChild(ring);
      setTimeout(() => ring.remove(), 900);
      audio.play('sink', { volume: 0.7, rate: 0.94 + k * 0.04, delay });
      if (k === n - 1 && !glowed) {
        glowed = true;
        const g = document.createElement('i');
        g.className = 'spend-glow';
        g.style.left = `${p.x}px`; g.style.top = `${p.y}px`;
        layer().appendChild(g);
        setTimeout(() => g.remove(), 1100);
        audio.play('glow', { volume: 0.7, delay: delay + 0.15 });
      }
    },
    end: () => {
      // the glow rises a moment longer; the screen stays blocked until the next one is up
      setTimeout(() => { block.remove(); to.classList.remove('offering'); done(); }, glowed ? 380 : 0);
    },
  });
}

/** the peg notes a ball plays as it arrives: C5 and a step up the pentatonic scale for each next one (note05 … note12) */
const GAIN_NOTES = ['note05', 'note06', 'note07', 'note08', 'note09', 'note10', 'note11', 'note12'] as const;

/** Balls gained (bought in the shop, rested at a shrine): they float from `from` to the ball counter (`counter`, its
 *  number in a <b>), which counts up from `before` as they arrive, each with a peg note a step higher; then `done`. `block`: the
 *  screen takes no other pick meanwhile (the shrine, whose next screen comes after). At most 8 balls fly; the counter
 *  still counts all of them. */
export function ballGain(counter: HTMLElement | null, from: Element | null, gained: number, before: number, done?: () => void, block = false) {
  const num = counter?.querySelector('b');
  const after = before + gained;
  if (!counter || !num || !from || gained <= 0 || reduced()) { if (num) num.textContent = String(after); done?.(); return; }
  const n = Math.min(8, gained);
  num.textContent = String(before);
  counter.classList.add('gaining');
  const wall = block ? document.createElement('div') : null;
  if (wall) { wall.className = 'spend-block'; document.body.appendChild(wall); }
  fly({
    from, to: counter, n, gap: 110, time: 560, lift: 60,
    make: () => { const b = document.createElement('i'); b.className = 'ico-ball spend-ball'; return b; },
    land: (k, delay) => {
      num.textContent = String(Math.round(before + gained * (k + 1) / n));
      audio.play(GAIN_NOTES[k], { volume: 0.6, minGap: 0.03, delay });
    },
    end: () => { num.textContent = String(after); counter.classList.remove('gaining'); wall?.remove(); done?.(); },
  });
}
