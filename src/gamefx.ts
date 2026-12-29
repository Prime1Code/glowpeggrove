// Effects on top of the field: score popups, banners, power sparks and intros, cash-in of the last ball, coin flip,
// red and lucky wheels, flashes, jackpots and Grand Finale rockets. Methods of the GameView (see the end of GameView.ts).

import { LUCKY_JACKPOT, LUCKY_WHEEL, redMod } from './game/rules';
import { heroImg, powerName } from './heroes';
import { audio, type SfxName } from './audio';
import type { GameView } from './GameView';
import { esc, PLATE_MS } from './viewshared';

export const fxMethods = {
  /** A glowing spark flies from the green peg to the hero portrait; the portrait flares when it arrives. */
  powerSpark(this: GameView, x: number, y: number, col: string) {
    const hb = this.els['h-hero'];
    const from = this.r.worldToScreen(x, y);
    const b = hb.getBoundingClientRect();
    const to = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    // a curved path: the spark first rises a little, then swoops down to the portrait
    const ctrl = { x: (from.x + to.x) / 2 + (from.x < to.x ? -1 : 1) * 60, y: Math.min(from.y, to.y) - 90 };
    const pt = (t: number) => ({
      x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * ctrl.x + t * t * to.x,
      y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * ctrl.y + t * t * to.y,
    });
    const frames = Array.from({ length: 16 }, (_, k) => {
      const t = k / 15, q = pt(t);
      return { transform: `translate(${q.x}px, ${q.y}px) scale(${1 + Math.sin(t * Math.PI) * 0.5})` };
    });
    const dur = 620;
    // the spark and three fading copies behind it make the trail
    for (let k = 0; k < 4; k++) {
      const el = document.createElement('div');
      el.className = `power-spark${k ? ' trail' : ''}`;
      el.style.setProperty('--hc', col);
      if (k) el.style.opacity = String(0.55 - k * 0.13);
      this.fx.appendChild(el);
      el.animate(frames, { duration: dur, delay: k * 45, easing: 'cubic-bezier(.45,0,.35,1)', fill: 'both' }).finished.then(() => el.remove(), () => el.remove());
    }
    setTimeout(() => {
      if (this.ended) return;
      hb.classList.remove('glow'); void hb.offsetWidth; hb.classList.add('glow');
      const ring = document.createElement('div');
      ring.className = 'power-ring';
      ring.style.setProperty('--hc', col);
      ring.style.left = `${to.x}px`; ring.style.top = `${to.y}px`;
      ring.style.width = ring.style.height = `${b.width}px`;
      this.fx.appendChild(ring);
      setTimeout(() => ring.remove(), 700);
      const chip = this.els['h-power'];
      chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
      audio.play('gem', { volume: 0.35, rate: 1.5 });
    }, dur);
  },

  /**
   * First power of this hero for this profile: the game pauses on the spot and a card shows
   * green peg → hero → power; "Got it" carries on (the spark then flies to the portrait).
   */
  powerIntro(this: GameView, id: string, x: number, y: number, col: string) {
    this.paused = true;
    const hr = this.game.hero;
    const card = document.createElement('div');
    card.className = 'power-intro';
    card.style.setProperty('--hc', col);
    card.innerHTML = `<div class="pi-card">
        <div class="pi-title">Hero Power!</div>
        <div class="pi-flow">
          <div class="pi-step"><img class="pi-peg" src="${import.meta.env.BASE_URL}ui/peg_green.webp" alt=""/><small>Green peg</small></div>
          <b class="pi-arrow">➜</b>
          <div class="pi-step"><img src="${heroImg(hr)}" alt=""/><small>${esc(hr.name)}</small></div>
          <b class="pi-arrow">➜</b>
          <div class="pi-step"><span class="pi-pw">${esc(powerName(id as never))}</span><small>Power</small></div>
        </div>
        <p>Hit a <b class="g">green peg</b> and ${esc(hr.name)} casts <b>${esc(powerName(id as never))}</b>:<br/>${esc(hr.description)}</p>
        <button class="btn primary" id="pi-ok">Got it!</button>
      </div>`;
    this.fx.appendChild(card);
    // the green peg that was hit is ringed on the field while the card is up
    const s = this.r.worldToScreen(x, y);
    const mark = document.createElement('div');
    mark.className = 'pi-mark';
    mark.style.left = `${s.x}px`; mark.style.top = `${s.y}px`;
    this.fx.appendChild(mark);
    audio.play('magic', { volume: 0.5 });
    const ok = card.querySelector<HTMLButtonElement>('#pi-ok')!;
    ok.onclick = () => {
      card.remove(); mark.remove();
      this.paused = false;
      this.powerSpark(x, y, col);
    };
  },

  launchRocket(this: GameView, x: number, y = 0.6) {
    const hues = ['#ffd84a', '#ff7a5a', '#7affc0', '#7ab8ff', '#e07aff'];
    this.rockets.push({ x, y, vx: (Math.random() - 0.5) * 3.5, vy: 10.5 + Math.random() * 3, t: 0, fuse: 0.75 + Math.random() * 0.35, c: hues[Math.floor(Math.random() * hues.length)] });
    audio.play('spring', { volume: 0.18, rate: 1.6 + Math.random() * 0.4, minGap: 0.04 });
  },

  stepRockets(this: GameView, dt: number) {
    for (const k of this.rockets) {
      k.t += dt;
      k.vy -= 9 * dt;
      k.x += k.vx * dt; k.y += k.vy * dt;
      this.r.emit(k.x, k.y, 3, k.c, { speed: 0.8, life: 0.45, size: 0.2, grav: 1, drag: 2, shape: 0 });
      if (k.t >= k.fuse) {
        this.r.firework(k.x, k.y, true);
        audio.play(Math.random() < 0.5 ? 'firework1' : 'firework2', { volume: 0.5, rate: 0.85 + Math.random() * 0.3, minGap: 0.04 });
      }
    }
    this.rockets = this.rockets.filter((k) => k.t < k.fuse);
  },

  // ---------------- fx helpers ----------------
  popup(this: GameView, text: string, x: number, y: number, color: string, big = false) {
    const s = this.r.worldToScreen(x, y);
    const el = document.createElement('div');
    el.className = `popup${big ? ' big' : ''}`;
    el.textContent = text;
    const size = big ? Math.max(18, this.r.fieldRect.scale * 0.8) : Math.max(12, this.r.fieldRect.scale * 0.48), ms = big ? 1800 : 1100;
    // texts of the same moment (a Long Shot that is a Bank Shot too, coins on top) stand one above the other; a peg's
    // small points only make way for a big text. Sizes are estimated: measuring would cost a layout for every peg.
    const now = performance.now(), h = size * 1.15, half = (text.length * size * 0.58) / 2;
    this.popups = this.popups.filter((q) => now < q.born + q.ms);
    let sy = s.y;
    const near = this.popups.filter((q) => (big || q.big) && Math.abs(q.x - s.x) < q.half + half)
      .map((q) => ({ y: q.y - (q.h * (now - q.born)) / q.ms, h: q.h })).sort((a, b) => b.y - a.y); // (they rise by their own height)
    for (const q of near) if (Math.abs(q.y - sy) < (q.h + h) / 2) sy = q.y - (q.h + h) / 2;
    this.popups.push({ x: s.x, y: sy, half, h, big, born: now, ms });
    el.style.left = `${s.x}px`;
    el.style.top = `${sy}px`;
    el.style.color = color;
    el.style.fontSize = `${size}px`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), ms);
  },

  banner(this: GameView, text: string, sub = '', rainbow = false, cls = '') {
    // boss news (rage, a boss falls, a red peg's mod): on a plate, long enough to read, one after the other
    if (cls.split(' ').includes('rage')) {
      const now = performance.now(), at = Math.max(now, this.plateUntil);
      this.plateUntil = at + PLATE_MS;
      setTimeout(() => {
        if (this.ended) return;
        const el = document.createElement('div');
        el.className = `banner plate ${cls}`;
        el.innerHTML = `<span>${text}</span>${sub ? `<small>${sub}</small>` : ''}`;
        this.fx.appendChild(el);
        setTimeout(() => el.remove(), PLATE_MS);
      }, at - now);
      return;
    }
    const el = document.createElement('div');
    el.className = `banner${rainbow ? ' rainbow' : ''}${cls ? ` ${cls}` : ''}`;
    el.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), rainbow ? 3000 : 2200);
  },

  /** Free balls won with the same shot (a bucket catch and Overflow, say) come at once: one banner for all of them, so
   *  they do not lie on top of each other. */
  freeBallBanner(this: GameView, reason: string) {
    this.freeBalls.push(reason);
    if (this.freeBalls.length > 1) return;
    queueMicrotask(() => {
      const all = this.freeBalls.splice(0), named = [...new Set(all.filter((x) => x !== 'Free Ball!'))];
      if (all.length === 1) this.banner(all[0], 'Free Ball');
      else this.banner(`${all.length} Free Balls!`, named.join(' '));
    });
  },

  /** One remaining ball flies from the tube into the ball-bonus tally: +10,000 each. */
  cashBall(this: GameView) {
    const g = this.game;
    const tubeBall = this.els['h-tube']?.lastElementChild as HTMLElement | null;
    const pts = g.takeBallBonus();
    if (!pts) return;
    const i = this.bonusN++;
    const f = this.r.fieldRect;
    if (!this.tally) {
      this.tally = document.createElement('div');
      this.tally.className = 'bonus-tally';
      this.tally.innerHTML = '<small>Ball Bonus</small><b>+0</b><em></em>';
      this.tally.style.left = `${f.x + f.w / 2}px`;
      this.tally.style.top = `${f.y + f.h * 0.62}px`;
      this.tally.style.fontSize = `${Math.max(26, f.scale * 1.25)}px`;
      this.fx.appendChild(this.tally);
    }
    const tally = this.tally;
    const from = tubeBall ? tubeBall.getBoundingClientRect() : this.els['h-tube'].getBoundingClientRect();
    const to = tally.getBoundingClientRect();
    const fly = document.createElement('div');
    fly.className = 'bonus-ball';
    const size = Math.max(14, f.scale * 0.55);
    Object.assign(fly.style, { left: `${from.left + from.width / 2}px`, top: `${from.top + from.height / 2}px`, width: `${size}px`, height: `${size}px` });
    fly.style.setProperty('--dx', `${to.left + to.width / 2 - (from.left + from.width / 2)}px`);
    fly.style.setProperty('--dy', `${to.top + to.height * 0.2 - (from.top + from.height / 2)}px`);
    this.fx.appendChild(fly);
    this.updateHud();
    audio.play('tap', { volume: 0.5, rate: 1.4 });
    setTimeout(() => {
      fly.remove();
      if (!tally.isConnected) return;
      const n = this.bonusN;
      (tally.querySelector('b') as HTMLElement).textContent = `+${((i + 1) * pts).toLocaleString()}`;
      (tally.querySelector('em') as HTMLElement).textContent = `${i + 1} × ${pts.toLocaleString()}`;
      tally.classList.remove('bump'); void tally.offsetWidth; tally.classList.add('bump');
      audio.play(`note${String(Math.min(15, 3 + i)).padStart(2, '0')}` as SfxName, { volume: 0.8 });
      audio.play('gem', { volume: 0.35, rate: 0.9 + Math.min(i, 12) * 0.05, minGap: 0.03 });
      const w = this.r.screenToWorld(to.left + to.width / 2, to.top + to.height / 2);
      this.r.emit(w.x, w.y, 24, '#ffe28a', { speed: 5, life: 0.8, shape: 1, grav: 2 });
      if (n === i + 1 && this.game.ballBonusLeft === 0) setTimeout(() => tally.classList.add('done'), 250);
    }, 450);
  },

  /** Animated coin toss for a shot that touched nothing; the outcome was already decided by the game. */
  coinFlip(this: GameView, win: boolean, clover = false) {
    const f = this.r.fieldRect;
    const el = document.createElement('div');
    el.className = `coinflip ${win ? 'win' : 'lose'}${clover ? ' clover' : ''}`;
    const size = Math.max(90, f.scale * 3.6);
    el.style.left = `${f.x + f.w / 2}px`;
    el.style.top = `${f.y + f.h * 0.55}px`;
    el.style.setProperty('--s', `${size}px`);
    // the Four-Leaf Clover sits beside the coin and sends a spark into it: this toss is its doing
    const leaf = clover ? '<i class="cf-leaf">🍀</i><i class="cf-spark"></i>' : '';
    el.innerHTML = `<small>${clover ? 'Four-Leaf Clover' : 'Lucky Coin'}</small>${leaf}<div class="coin"><i class="face front"></i><i class="face back"></i></div><b>${win ? 'Free Ball!' : 'No luck'}</b>`;
    this.fx.appendChild(el);
    audio.play('spring', { volume: 0.4, rate: 1.3 });
    // a few ticks while it spins, then the landing
    [0.25, 0.45, 0.62, 0.77, 0.9, 1.0, 1.08].forEach((t, k) => setTimeout(() => audio.play('tap', { volume: 0.25, rate: 1.6 + k * 0.08, minGap: 0.02 }), t * 1000));
    setTimeout(() => {
      audio.play(win ? 'gem' : 'out', { volume: win ? 0.7 : 0.5 });
      const w = this.r.screenToWorld(f.x + f.w / 2, f.y + f.h * 0.55);
      if (win) this.r.emit(w.x, w.y, 50, '#fff0a0', { speed: 6, life: 1, shape: 1 });
      if (clover) this.r.emit(w.x, w.y, 30, '#7dff6a', { speed: 5, life: 1.1, shape: 1 });
    }, 1250);
    setTimeout(() => el.remove(), 2700);
  },

  /** Ornate ribbon banner with light rays (Grand Finale start / level clear). */
  ribbonBanner(this: GameView, text: string, kind: 'finale' | 'clear' = 'finale') {
    const el = document.createElement('div');
    el.className = `fbanner ${kind}`;
    const sparks = Array.from({ length: 14 }, (_, i) => `<i class="sp" style="--a:${(i / 14) * 360}deg;--d:${0.2 + Math.random() * 0.5}s;--r:${0.8 + Math.random() * 0.5}"></i>`).join('');
    el.innerHTML = `<i class="rays"></i>${sparks}<div class="plate"><span data-t="${text}">${text}</span><i class="shine"></i></div>`;
    el.style.setProperty('--w', `${Math.min(window.innerWidth * 0.94, this.r.fieldRect.w * 0.95)}px`);
    el.style.top = `${this.r.fieldRect.y + this.r.fieldRect.h * 0.32}px`;
    el.style.setProperty('--fs', String(Math.min(1, 14 / text.length)));
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 3300);
  },

  /** Big animated "3 BALLS LEFT" at the top of the playfield. */
  ballsWarn(this: GameView, n: number) {
    const f = this.r.fieldRect;
    const el = document.createElement('div');
    el.className = 'bwarn';
    const orbs = Array.from({ length: n }, (_, i) => `<i style="--i:${i}"></i>`).join('');
    el.innerHTML = `<i class="ring"></i><i class="ring r2"></i><div class="num" data-t="${n}">${n}</div><div class="lbl" data-t="BALLS LEFT!">BALLS LEFT!</div><div class="orbs">${orbs}</div>`;
    el.style.setProperty('--s', `${Math.min(window.innerWidth * 0.9, f.w * 0.62, f.h * 0.9)}px`);
    el.style.left = `${f.x + f.w / 2}px`;
    el.style.top = `${f.y + f.h * 0.24}px`;
    this.fx.appendChild(el);
    audio.play('gong', { volume: 0.35, rate: 1.25 });
    audio.play('swell', { volume: 0.4 });
    setTimeout(() => el.remove(), 2700);
  },

  /** Red peg: a ruby wheel of mods spins in over the field. */
  redWheel(this: GameView, index: number, x: number, y: number) {
    // this fight's mods; each slice is as wide as its chance: the good ones share two thirds of the wheel
    const pool = this.game.redPool.map(redMod), nGood = pool.filter((m) => m.good).length;
    this.wheel(pool.map((m) => m.short), pool.map((m, k) => m.good ? ['#3fbf6a', '#2f9a58', '#5ad07a', '#28864c'][k % 4] : ['#d8344a', '#a8203a'][k % 2]),
      index, pool[index].name, 'Red Peg', 'red', pool.map((m) => m.good ? this.game.redGood / nGood : (1 - this.game.redGood) / (pool.length - nGood)));
    this.r.emit(x, y, 30, '#ff3a5a', { speed: 5, life: 0.8, shape: 1 });
  },

  /** Captain's Wheel: a wheel of fortune spins in over the field and stops on the outcome. */
  luckyWheel(this: GameView, index: number, x: number, y: number) {
    const COLS = ['#ff6a5a', '#ffd45a', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a', '#5affd0', '#ff7ab8', '#b8e86a', '#6ab0ff', '#d0a8ff'];
    const SHORT: Record<string, string> = { twinspark: 'Twin Spark', rumble: 'Rumble', starfall: 'Starfall', farsight: 'Far Sight', arrow: 'Arrow', emberball: 'Emberball', vinechain: 'Vines', flippers: 'Paddles', shadowstep: 'Shadow Step', freeball: 'Free Ball',
      // the jackpot's points (Golden Jackpot pays more)
      jackpot: `${Math.round((LUCKY_JACKPOT * this.game.mods.jackpotMult) / 1000)}K!` };
    const label = (o: string) => o === 'freeball' ? 'Free Ball!' : o === 'jackpot' ? 'Jackpot!' : powerName(o as never);
    this.wheel(LUCKY_WHEEL.map((o) => SHORT[o] ?? o), LUCKY_WHEEL.map((_, k) => COLS[k % COLS.length]), index, label(LUCKY_WHEEL[index]), "Captain's Wheel", '');
    this.r.emit(x, y, 30, '#ffd45a', { speed: 5, life: 0.8, shape: 1 });
  },

  /** A wheel of fortune spins in over the field and stops on slice `index`. */
  wheel(this: GameView, names: string[], cols: string[], index: number, result: string, title: string, cls: string, weights?: number[]) {
    const f = this.r.fieldRect;
    // slice widths in degrees (equal unless weighted); slice k starts at `start[k]` clockwise from the top, centred on slice 0
    const w = weights ?? names.map(() => 1), sum = w.reduce((a, b) => a + b, 0);
    const deg = w.map((x) => (x * 360) / sum), start: number[] = [];
    deg.reduce((a, d, k) => (start[k] = a, a + d), -deg[0] / 2);
    const mid = (k: number) => start[k] + deg[k] / 2;
    const size = Math.min(window.innerWidth * 0.8, f.w * 0.5, f.h * 0.75);
    const R = 100;
    const slices = names.map((o, k) => {
      const a0 = (start[k] - 90) * Math.PI / 180, a1 = (start[k] + deg[k] - 90) * Math.PI / 180;
      const p0 = `${(R + R * Math.cos(a0)).toFixed(2)},${(R + R * Math.sin(a0)).toFixed(2)}`, p1 = `${(R + R * Math.cos(a1)).toFixed(2)},${(R + R * Math.sin(a1)).toFixed(2)}`;
      return `<path d="M${R},${R} L${p0} A${R},${R} 0 0 1 ${p1} Z" fill="${cols[k]}"/>`
        + `<text transform="rotate(${mid(k).toFixed(2)} ${R} ${R}) translate(${R} ${R * 0.42}) rotate(90)" class="wl">${o}</text>`;
    }).join('');
    const el = document.createElement('div');
    el.className = `lwheel ${cls}`;
    el.style.setProperty('--s', `${size}px`);
    el.style.left = `${f.x + f.w / 2}px`;
    el.style.top = `${f.y + f.h * 0.46}px`;
    // land on the outcome: several full turns plus the angle of the slice's middle
    const turn = 360 * 5 + (360 - mid(index)) + (Math.random() - 0.5) * deg[index] * 0.6;
    el.style.setProperty('--turn', `${turn}deg`);
    el.innerHTML = `<i class="glow"></i><div class="disc"><svg viewBox="0 0 200 200">${slices}<circle cx="100" cy="100" r="99" class="rim"/></svg></div><i class="hub"></i><i class="ptr"></i><b class="res">${esc(result)}</b><small>${esc(title)}</small>`;
    this.fx.appendChild(el);
    audio.play('magic', { volume: 0.6, rate: 1.1 });
    // ticks that slow down with the wheel
    let t = 0;
    for (let k = 0; k < 22; k++) { t += 30 + k * k * 2.6; setTimeout(() => audio.play('tap', { volume: 0.3, rate: 1.7 - k * 0.02, minGap: 0.01 }), t); }
    setTimeout(() => {
      audio.play('gem', { volume: 0.8 });
      audio.play('spring', { volume: 0.4, rate: 1.4 });
      el.classList.add('done');
      if (cls === 'red') el.querySelector('small')!.textContent = 'Next shot';
      const w = this.r.screenToWorld(f.x + f.w / 2, f.y + f.h * 0.46);
      this.r.emit(w.x, w.y, 60, cls === 'red' ? '#ff8aa0' : '#ffe28a', { speed: 7, life: 1, shape: 1 });
    }, 1850);
    setTimeout(() => el.remove(), 3300);
  },

  flash(this: GameView, a: number) {
    const el = document.createElement('div');
    el.className = 'flash';
    el.style.setProperty('--a', String(a));
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 700);
  },

  jackpot(this: GameView, text: string, wx: number, big: boolean, endY?: number) {
    const el = document.createElement('div');
    el.className = `jackpot${big ? ' big' : ''}`;
    el.innerHTML = `<span>${text}</span>`;
    const p = this.r.worldToScreen(wx, 1.4);
    const cx = this.r.fieldRect.x + this.r.fieldRect.w / 2;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.style.setProperty('--dx', `${cx - p.x}px`);
    el.style.setProperty('--dy', `${(endY ?? this.r.fieldRect.y + this.r.fieldRect.h * 0.55) - p.y}px`);
    el.style.fontSize = `${Math.max(34, this.r.fieldRect.scale * (big ? 2.1 : 1.6))}px`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  },
};
