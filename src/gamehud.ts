// The HUD of a level: score tower, balls, hero badge, relic chips, the duel bar, the watch line, boss hit points,
// flip gauge, the red-wheel chip and the challenge goal. Methods of the GameView (see the end of GameView.ts).

import { multiplierSteps, multiplierFor } from './game/field';
import { MAX_FLIPS, redMod } from './game/rules';
import { FIELD_H, FIELD_W } from './levels';
import { heroById, heroImg, powerName } from './heroes';
import { audio } from './audio';
import { goalProgress, goalLabel } from './progress';
import type { GameView } from './GameView';
import { RivalTurn } from './rivalturn';
import { chipTip, esc, isTouch, DUEL_COLORS, TUBE_LAND_MIN, TUBE_PORT, HP_TAG_MS } from './viewshared';

/**
 * Ball tube sizes from the field scale: the tube's thickness, the ball (half of it, like the glass between the
 * walls in the art), the room beside the ball and the caps' length in the art's proportions (84 wide, caps 58).
 */
function tubeSizes(s: number) {
  const thick = Math.max(20, 1.15 * s), bs = thick * 0.5;
  return { bs, pad: (thick - bs) / 2, cap: thick * 58 / 84 };
}

/** the “… is playing” label of online games: switched off for now (kept, to switch it on again) */
const SHOW_WATCH_TAG: boolean = false;

export const hudMethods = {
  /** online duel: the fire button and a small label show whose turn it is */
  updateWatch(this: GameView) {
    const w = this.watching, fire = this.els['h-fire'];
    this.hud.classList.toggle('watching', w);
    if (fire) { fire.classList.toggle('wait', w); if (w) fire.textContent = 'WAIT'; else if (fire.textContent === 'WAIT') fire.textContent = 'FIRE'; }
    if (this.cpu) {
      // against (or with) the computer: what it is doing, and how fast its turns go, on the replay bar
      this.els['h-replay'].classList.toggle('hidden', !this.cpu.on);
      this.els['h-rptag'].textContent = `${this.game.hero.name} is ${this.cpu.thinking ? 'thinking' : 'playing'}`;
      return;
    }
    let tag = this.els['h-watch'];
    if (!tag) { tag = this.els['h-watch'] = document.createElement('div'); tag.className = 'watch-tag'; tag.id = 'h-watch'; this.hud.appendChild(tag); }
    const t = this.game.duel?.turn ?? 0;
    tag.innerHTML = w ? `<i style="--pc:${DUEL_COLORS[t]}"></i>${esc(this.duel!.names[t])} is playing…` : '';
    tag.classList.toggle('hidden', !w || !SHOW_WATCH_TAG);
    this.placeWatch();
  },

  /** The 'is playing' label: top centre in portrait; in landscape over the left column, clear of the badges. */
  placeWatch(this: GameView) {
    const tag = this.els['h-watch'];
    if (!tag) return;
    if (this.r.portrait) { tag.style.left = ''; tag.style.top = ''; return; }
    const f = this.r.fieldRect, s = f.scale, h = tag.offsetHeight || 26;
    tag.style.left = `${Math.max(tag.offsetWidth / 2 + 6, f.x - 2.6 * s)}px`;
    tag.style.top = `${Math.max(4, this.els['h-left'].getBoundingClientRect().top - h - 6)}px`;
  },

  // ---------------- HUD ----------------
  buildHud(this: GameView) {
    const h = this.game.hero;
    this.hud.innerHTML = `
      <div class="hud-level ${this.challenge || this.endless || this.duel || this.extra.label ? 'chal' : ''}" id="h-level"><span id="h-levelt">${this.extra.label ? esc(this.extra.label) : this.endless ? `Endless · Wave ${this.endless.wave}` : this.duel?.coop ? (this.level.masteryTier ? `Co-op · Mastery ${['', 'I', 'II', 'III'][this.level.masteryTier]}` : 'Co-op') : this.duel ? `Duel · Round ${this.duel.round}` : this.level.name}</span></div>
      ${this.game.level.red || this.game.coop ? `<div class="mod-chip" id="h-mod" hidden><img src="${import.meta.env.BASE_URL}ui/peg_red.webp" alt=""/><span id="h-modt"></span></div>` : ''}
      ${this.game.mods.target ? '<div class="target-bar" id="h-target"><b>Target</b><div class="hp"><i id="h-targethp"></i></div><span id="h-targetn"></span></div>' : ''}
      ${this.extra.replay ? `<div class="replay-bar" id="h-replay"><span class="rp-tag">◉ Replay</span><div class="rp-track"><i id="h-rpfill"></i></div><button class="btn secondary" id="h-rpspeed">1×</button><button class="btn secondary" id="h-rpexit">Exit</button></div>` : ''}
      ${this.cpu ? `<div class="replay-bar hidden" id="h-replay" style="width:auto"><span class="rp-tag" id="h-rptag"></span><button class="btn secondary" id="h-rpspeed" title="How fast the computer's turns go">Speed ${RivalTurn.speed}×</button></div>` : ''}
      ${this.duel?.timer && !this.extra.replay ? '<div class="mod-chip" id="h-timer" hidden></div>' : ''}
      <div class="hud-score" id="h-score"><span id="h-scoreval">0</span>${this.duel ? '<div class="duel-bar" id="h-duel"></div>' : ''}</div>
      <div class="hud-panel" id="h-left">
        <div class="hero-badge" id="h-hero" role="button" aria-label="Hero info" title="Hero info"><img src="${heroImg(h)}" alt="${h.name}"/><i class="ring"></i></div>
        <div class="power-chip" id="h-power">${h.powerName}</div>
        <div class="ball-count" id="h-bcount">10</div>
        ${this.extra.relics ? `<div class="hud-relics" id="h-relics">${this.extra.relics}</div>` : ''}
        <div class="ball-tube" id="h-tube"></div>
      </div>
      <div class="hud-panel" id="h-right">
        <div class="mult m1" id="h-mult">x1</div>
        <div class="tower" id="h-meter"><div class="win"><div class="fill" id="h-fill"><i class="surf"></i></div></div><i class="frame"></i></div>
      </div>
      <div class="flips hidden" id="h-flips"><b>FLIPS</b><span>${'<i></i>'.repeat(MAX_FLIPS)}</span><em></em></div>
      <button class="hud-btn" id="h-pause" aria-label="Pause"></button>
      <button class="fire-btn ${isTouch() && !this.extra.replay ? '' : 'hidden'}" id="h-fire">FIRE</button>
    `;
    for (const el of this.hud.querySelectorAll<HTMLElement>('[id]')) this.els[el.id] = el;
    this.els['h-pause'].onclick = () => this.cb.onPause();
    this.els['h-hero'].onclick = () => this.cb.onHeroInfo();
    if (this.extra.replay) {
      const sp = this.els['h-rpspeed'], rp = this.extra.replay;
      sp.onclick = (e) => { e.stopPropagation(); rp.speed = rp.speed >= 4 ? 1 : rp.speed * 2; sp.textContent = `${rp.speed}×`; };
      this.els['h-rpexit'].onclick = (e) => { e.stopPropagation(); this.cb.onReplayExit?.(); };
    }
    if (this.cpu) this.els['h-rpspeed'].onclick = (e) => { e.stopPropagation(); this.els['h-rpspeed'].textContent = `Speed ${RivalTurn.faster()}×`; };
    this.wireRelics();
    const fire = this.els['h-fire'];
    fire.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (this.watching) return;
      if (this.flipping()) { this.game.setFlip(true); this.flipPointer = true; } else this.tryShoot();
    });
    this.hud.classList.remove('hidden');
    this.relayout();
    this.updateHud();
  },

  /** Room above the field, then the HUD, then more room if something at the top still runs off the screen. */
  relayout(this: GameView) {
    this.r.topExtra = { port: 0, land: 0 };
    this.r.resize();
    this.layoutHud();
    for (let k = 0; k < 4; k++) {
      const tops = ['h-duel', 'h-level', 'h-right', 'h-score', 'h-pause'].map((id) => this.els[id]).filter((e) => e && getComputedStyle(e).display !== 'none').map((e) => e!.getBoundingClientRect().top);
      const top = Math.min(...tops, Infinity);
      if (top >= 4) break;
      const key = this.r.portrait ? 'port' : 'land';
      this.r.topExtra = { ...this.r.topExtra, [key]: this.r.topExtra[key] + (4 - top) / this.r.fieldRect.scale + 0.05 };
      this.r.resize();
      this.layoutHud();
    }
  },

  layoutHud(this: GameView) {
    const f = this.r.fieldRect;
    const s = f.scale;
    const E = this.els;
    const set = (el: HTMLElement, css: Partial<CSSStyleDeclaration>) => Object.assign(el.style, css);
    const px = (v: number) => `${Math.round(v)}px`;
    const W = window.innerWidth;
    const port = this.r.portrait;
    E['h-meter'].classList.toggle('horiz', port);
    E['h-tube'].classList.toggle('horiz', port);
    this.hud.classList.toggle('port', port);
    if (!port) {
      const plateH = Math.min(1.5 * s, Math.max(40, f.y - 6));
      set(E['h-level'], { display: this.duel?.coop ? 'none' : '', left: px(f.x + f.w * 0.17), top: px(f.y - 1.45 * s), height: px(1.05 * s), fontSize: px(0.4 * s) });
      E['h-level'].style.setProperty('--h', px(1.05 * s));
      set(E['h-score'], { left: px(f.x + f.w / 2), top: px(Math.max(2, f.y - 1.75 * s)), height: px(plateH), fontSize: px(plateH * 0.58), minWidth: px(7 * s) });
      E['h-score'].style.setProperty('--h', px(plateH));
      set(E['h-pause'], { left: px(f.x + f.w - 1.55 * s), top: px(Math.max(2, f.y - 1.8 * s)), width: px(1.45 * s), height: px(1.45 * s) });
      // left column: the hero's portrait lines up with the frame's top rail, the ball tube runs down to the
      // bottom rail (the rails' outer edges: 1.0 units above the field, 0.38 below)
      const heroTop = Math.max(4, f.y - 1.0 * s);
      set(E['h-left'], { left: px(f.x - 4.6 * s), top: px(heroTop), width: px(4.0 * s), gap: px(0.25 * s) });
      set(E['h-hero'], { width: px(3.4 * s), height: px(3.4 * s) });
      set(E['h-power'], { fontSize: px(Math.max(12, 0.38 * s)), height: px(0.95 * s) });
      set(E['h-bcount'], { width: px(1.5 * s), height: px(1.5 * s), fontSize: px(0.72 * s) });
      const colX = f.x + f.w + 0.75 * s, colW = 3.4 * s;
      // FIRE ends flush with the frame's bottom rail (its outer edge, 0.38 units below the field)
      const fw = 3.3 * s, fireTop = Math.min(window.innerHeight - 4, f.y + f.h + 0.38 * s) - fw;
      set(E['h-fire'], { left: px(colX + colW / 2 - fw / 2), top: px(fireTop), width: px(fw), height: px(fw), fontSize: px(0.76 * s) });
      E['h-tube'].style.flexDirection = 'column-reverse';
      E['h-left'].style.flexDirection = 'column';
      E['h-right'].style.flexDirection = 'column';
      set(E['h-mult'], { width: px(2.6 * s), height: px(2.6 * s), fontSize: px(0.78 * s) });
      // The right column (multiplier badge and tower) ends clear of FIRE (or at the frame's bottom rail without
      // it) and reaches up to the top row of the HUD (the players' badges, else the score plate), so the
      // multiplier badge lines up with it; never into the badges when they reach over the column.
      const bottom = E['h-fire'].classList.contains('hidden') ? fireTop + fw : fireTop - 0.45 * s;
      this.placeDuelBar();
      const shown = (id: string) => { const e = E[id]; return e && getComputedStyle(e).display !== 'none' ? e : null; };
      const rects = ['h-score', 'h-level', 'h-pause'].map(shown).filter(Boolean).map((e) => e!.getBoundingClientRect());
      const duel = shown('h-duel');
      const badges = duel ? [...duel.children].map((c) => c.getBoundingClientRect()) : [];
      let minTop = 4; // the HUD's top margin (see relayout)
      for (const r of badges) if (r.right > colX - 6 && r.left < colX + colW + 6) minTop = Math.max(minTop, r.bottom + 8);
      const rowTop = Math.min(...[...rects, ...badges].map((r) => r.top), f.y);
      const gap = 0.4 * s; // between the multiplier badge and the tower
      const fixed = 2.6 * s + gap;
      // a little below the top row: the column reads as part of the side, not of the top bar
      const colTop = Math.max(minTop, rowTop + 0.9 * s);
      // the tower is as wide as it looks in portrait next to the badge (2.1 units), whatever its height: its
      // caps keep their proportions and only the glass tube between them gets shorter (see .tower in style.css)
      const towerW = (h: number) => Math.min(2.1 * s, h / 3);
      const setTower = (h: number) => {
        set(E['h-meter'], { width: px(towerW(h)), height: px(h) });
        E['h-meter'].style.setProperty('--k', `${towerW(h) / 160}px`);
      };
      const th = Math.max(3 * s, bottom - colTop - fixed);
      set(E['h-right'], { left: px(colX), top: px(colTop), width: px(colW), gap: px(gap) });
      setTower(th);
      // the parts may be a little taller than reckoned: give the difference back from the tower
      const over = E['h-right'].getBoundingClientRect().bottom - bottom;
      if (over > 0) setTower(Math.max(3 * s, th - over));
    } else {
      // portrait: the score plate sits straight over the cannon, the multiplier tower above it, and the
      // players' badges above the tower (the view keeps room for all of it, see relayout)
      const plateH = Math.max(44, 2.5 * s);
      const top = this.r.fieldToScreen(0, FIELD_H + 0.6).y - 0.1 * s - plateH; // just above the frame's top rail
      set(E['h-score'], { left: px(W / 2), top: px(top), height: px(plateH), fontSize: px(plateH * 0.56), minWidth: px(Math.min(W - 120, 12 * s)) });
      E['h-score'].style.setProperty('--h', px(plateH));
      const mw = Math.max(46, 2.6 * s);
      set(E['h-mult'], { width: px(mw), height: px(mw), fontSize: px(mw * 0.32) });
      E['h-right'].style.flexDirection = 'row';
      const tw = f.w - 0.2 * s - mw - 0.3 * s;
      set(E['h-meter'], { width: px(tw), height: px(tw * 160 / 960) });
      set(E['h-right'], { left: px(f.x + 0.1 * s), top: '0px', width: px(f.w - 0.2 * s), gap: px(0.3 * s) });
      // a Wildwood score target: its own row right above the score plate (beside it there is no room in portrait)
      let above0 = top;
      if (E['h-target']) {
        const th = Math.max(28, 1.35 * s), tw = Math.min(f.w - 0.2 * s, 13 * s);
        E['h-target'].classList.remove('stack', 'tight');
        set(E['h-target'], { left: px(W / 2 - tw / 2), width: px(tw), height: px(th), top: px(top - 0.35 * s - th), fontSize: px(Math.max(12, Math.min(17, th * 0.5))) });
        above0 = top - 0.35 * s - th;
      }
      const rowTop = above0 - 0.3 * s - E['h-right'].offsetHeight;
      set(E['h-right'], { top: px(rowTop) });
      // the badges hang off the score plate: lift them over the tower
      if (E['h-duel']) E['h-duel'].style.marginBottom = px(top - rowTop + 0.7 * s); // clear of the gem markers on the tower
      this.placeDuelBar();
      const above = E['h-duel'] ? E['h-duel'].getBoundingClientRect().top : rowTop;
      if (this.challenge || this.endless || this.extra.label) {
        const lh = Math.max(30, 1.7 * s);
        set(E['h-level'], { display: '', left: px(W / 2), top: px(above - 0.2 * s - lh), height: px(lh), fontSize: px(Math.max(12, 0.68 * s)) });
        E['h-level'].style.setProperty('--h', px(lh));
      } else set(E['h-level'], { display: 'none' });
      const fireL = Math.min(W - Math.max(84, 4.8 * s) - 4, f.x + f.w - Math.max(84, 4.8 * s));
      set(E['h-left'], { left: px(f.x + 0.1 * s), top: px(f.y + f.h + 1.0 * s), width: px(Math.max(120, fireL - f.x - 0.1 * s - 8)), gap: px(6) });
      E['h-left'].style.flexDirection = 'row';
      set(E['h-hero'], { width: px(3.0 * s), height: px(3.0 * s) });
      set(E['h-power'], { fontSize: px(Math.max(11, 0.62 * s)), height: px(1.5 * s) });
      set(E['h-bcount'], { width: px(2.2 * s), height: px(2.2 * s), fontSize: px(1.0 * s) });
      E['h-tube'].style.flexDirection = 'row';
      const pb = Math.max(42, 2.4 * s);
      set(E['h-pause'], { left: px(Math.min(W - pb - 6, f.x + f.w - pb)), top: px(top + (plateH - pb) / 2), width: px(pb), height: px(pb) });
      const fb = Math.max(84, 4.8 * s);
      set(E['h-fire'], { left: px(Math.min(W - fb - 4, f.x + f.w - fb)), top: px(f.y + f.h + 0.9 * s), width: px(fb), height: px(fb), fontSize: px(fb * 0.24) });
    }
    // the red peg's mod: flush in the top left corner of the frame (walls at x = 0, ceiling at FIELD_H + 0.6),
    // where no map has a peg
    for (const chip of [E['h-mod'], E['h-timer']]) if (chip) {
      const a = this.r.fieldToScreen(0, FIELD_H + 0.6);
      set(chip, { left: px(a.x + 3), top: px(a.y + 3), fontSize: px(Math.max(10, Math.min(0.36 * s, 18))) });
    }
    // a Wildwood score target, landscape: beside the score plate, between it and the pause button, in two rows
    // (the target over its bar; the score itself is on the plate). Where that gap is narrow (phones held sideways)
    // in three small rows: the word, the number, a thin bar. Only where even that does not fit: across the top of
    // the field, as before
    if (E['h-target'] && !port) {
      const T = E['h-target'];
      const pr = E['h-score'].getBoundingClientRect(), pa = E['h-pause'].getBoundingClientRect();
      const gap = Math.max(6, 0.4 * s), left = pr.right + gap, room = pa.left - gap - left;
      const w = Math.min(5 * s, room);
      if (w >= Math.max(110, 3 * s)) {
        const th = Math.min(pr.height * 0.92, 1.35 * s);
        T.classList.add('stack'); T.classList.remove('tight');
        set(T, { left: px(left), width: px(w), height: px(th), top: px(pr.top + pr.height / 2 - th / 2), fontSize: px(Math.max(11, Math.min(0.4 * s, th * 0.36))) });
      } else if (room >= 62) {
        const tw = Math.min(room, 96), th = Math.max(pr.height, 30);
        T.classList.add('stack', 'tight');
        set(T, { left: px(left + (room - tw) / 2), width: px(tw), height: px(th), top: px(pr.top + pr.height / 2 - th / 2), fontSize: px(Math.max(12, Math.min(14, th * 0.4))) });
      } else {
        const a = this.r.fieldToScreen(E['h-mod'] || this.game.bosses.length ? FIELD_W - 7.3 : 0.3, FIELD_H - 0.25);
        T.classList.remove('stack', 'tight');
        set(T, { left: px(a.x), top: px(a.y), width: px(7 * s), height: '', fontSize: px(Math.max(11, 0.36 * s)) });
      }
    }
    const rb = E['h-replay'];
    if (rb) {
      const a = this.r.fieldToScreen(FIELD_W / 2, 0);
      set(rb, { left: px(a.x), top: px(Math.min(window.innerHeight - 52, port && this.cpu ? E['h-fire'].offsetTop + Math.max(84, 4.8 * s) + 10 : a.y + (port ? 4.2 * s : 0.15 * s))), fontSize: px(Math.max(12, Math.min(18, 0.4 * s))) });
    }
    // the ball tube keeps its length as balls are used. Portrait: it runs along to FIRE; landscape: down to the
    // frame's bottom rail. It holds as many balls as fit.
    const { bs, pad, cap } = tubeSizes(s);
    const tube = E['h-tube'];
    tube.style.setProperty('--pad', `${pad.toFixed(1)}px`);
    tube.style.setProperty('--cap', `${cap.toFixed(1)}px`);
    // the run's relics (Wildwood): landscape between the ball count and the tube (the tube keeps at least its
    // minimum length), portrait under the tube; the chips get smaller where many of them would not fit
    const rl = E['h-relics'];
    const fitChips = (w: number, h: number) => {
      if (!rl) return;
      const n = rl.children.length, g = 4;
      let z = Math.round(Math.max(22, Math.min(34, 0.8 * s)));
      for (; z > 16; z--) if (Math.ceil(n / Math.max(1, Math.floor((w + g) / (z + g)))) * (z + g) - g <= h) break;
      rl.style.setProperty('--z', px(z));
      set(rl, { width: px(w) });
    };
    if (rl && !port) {
      set(rl, { position: '', left: '', top: '' });
      const end = Math.min(window.innerHeight - 4, f.y + f.h + 0.38 * s);
      fitChips(4.0 * s, end - rl.getBoundingClientRect().top - 0.25 * s - (TUBE_LAND_MIN * (bs + 3) - 3 + 2 * cap + 8));
    }
    if (port) {
      if (rl) set(rl, { position: 'absolute' }); // out of the row before the tube is measured
      // the tube runs along the row up to FIRE and holds as many balls as fit (at least TUBE_PORT)
      set(E['h-tube'], { width: '0px', minWidth: '0px', height: px(bs), minHeight: '' });
      const t = E['h-tube'].getBoundingClientRect().left, chrome = E['h-tube'].offsetWidth;
      const end = E['h-left'].getBoundingClientRect().right - 0.2 * s;
      const run = Math.max(TUBE_PORT * (bs + 3) - 3, end - t - chrome);
      this.fitTubeBalls(run, bs);
      set(E['h-tube'], { width: px(run) });
      if (rl) {
        const tr = E['h-tube'].getBoundingClientRect(), lr = E['h-left'].getBoundingClientRect();
        set(rl, { position: 'absolute', left: px(tr.left - lr.left), top: px(tr.bottom + 6 - lr.top) });
        fitChips(tr.width, window.innerHeight - 4 - (tr.bottom + 6));
      }
    } else {
      set(E['h-tube'], { width: px(bs), minWidth: '', height: '0px', minHeight: '0px' });
      const t = E['h-tube'].getBoundingClientRect().top;
      const chrome = E['h-tube'].offsetHeight; // caps and padding around the balls
      const end = Math.min(window.innerHeight - 4, f.y + f.h + 0.38 * s);
      const run = Math.max(TUBE_LAND_MIN * (bs + 3) - 3, end - t - chrome);
      this.fitTubeBalls(run, bs);
      set(E['h-tube'], { width: px(bs), height: px(run) });
    }
    E['h-meter'].dataset.ticks = '';
    this.updateHud();
    this.placeWatch();
  },

  /** Balls along a tube of length `run`: always full size; balls beyond what fits stay hidden (the count shows them) */
  fitTubeBalls(this: GameView, run: number, bs: number) {
    this.tubeBall = bs;
    this.tubeCap = Math.floor((run + 3) / (this.tubeBall + 3) + 1e-6);
  },

  wireRelics(this: GameView) {
    const rl = this.els['h-relics'];
    if (!rl) return;
    const hover = matchMedia('(hover: hover) and (pointer: fine)');
    const show = (el: HTMLElement) => {
      this.hideTip();
      this.tip = chipTip(el, this.hud); this.tipFor = el;
    };
    rl.querySelectorAll<HTMLElement>('.relic').forEach((el) => {
      el.tabIndex = -1;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
      el.addEventListener('click', (e) => { e.stopPropagation(); if (this.tipFor === el && !hover.matches) this.hideTip(); else show(el); });
      el.addEventListener('mouseenter', () => { if (hover.matches) show(el); });
      el.addEventListener('mouseleave', () => { if (hover.matches && this.tipFor === el) this.hideTip(); });
    });
  },

  placeDuelBar(this: GameView) {
    const db = this.els['h-duel'];
    if (!db) return;
    db.classList.remove('stack', 'above');
    db.style.transform = '';
    const W = window.innerWidth;
    const clamp = () => {
      const r2 = db.getBoundingClientRect();
      const dx = r2.left < 6 ? 6 - r2.left : r2.right > W - 6 ? W - 6 - r2.right : 0;
      if (dx) db.style.transform = `translateX(calc(-50% + ${Math.round(dx)}px))`;
    };
    if (this.hud.classList.contains('port')) {
      // one row when it fits the screen, else the two badges stack (the view keeps room above, see relayout)
      if (db.getBoundingClientRect().width > W - 12) db.classList.add('stack');
      clamp();
      return;
    }
    // landscape: above the score plate, which sits over the cannon
    db.style.marginBottom = '';
    db.classList.add('above');
    if (db.getBoundingClientRect().width > W - 12) db.classList.add('stack');
    clamp();
  },

  updateHud(this: GameView) {
    const g = this.game;
    const E = this.els;
    if (!E['h-score']) return;
    const sc = g.score.toLocaleString();
    if (E['h-scoreval'].textContent !== sc) {
      E['h-scoreval'].textContent = sc;
      E['h-score'].classList.remove('tick');
      void E['h-score'].offsetWidth;
      E['h-score'].classList.add('tick');
    }
    E['h-bcount'].textContent = String(g.ballsLeft);
    const s = this.r.fieldRect.scale;
    const bs = this.tubeBall || tubeSizes(s).bs;
    const shown = Math.min(g.ballsLeft, this.tubeCap);
    E['h-tube'].innerHTML = Array.from({ length: shown }, () => `<i style="width:${bs}px;height:${bs}px"></i>`).join('');
    // score tower: liquid fill + threshold gems
    const frac = Math.min(1, g.multHits / g.multTotal);
    const fill = E['h-fill'];
    const meter = E['h-meter'];
    const port = this.r.portrait;
    fill.style.height = port ? '100%' : `${frac * 100}%`;
    fill.style.width = port ? `${frac * 100}%` : '100%';
    const steps = multiplierSteps(g.multTotal);
    if (meter.dataset.ticks !== String(port)) {
      meter.dataset.ticks = String(port);
      meter.querySelectorAll('.gem').forEach((t) => t.remove());
      const labels = ['x2', 'x3', 'x5', 'x10'];
      steps.forEach((st, i) => {
        const t = document.createElement('div');
        t.className = 'gem';
        // window spans 11.875%..81.67% of the tower's length (see hud.py geometry); upright, the caps keep
        // their shape, so the window runs from 114 art px above the foot to 176 below the top (--k: px per art px)
        const k = st / g.multTotal;
        if (!port) t.style.bottom = `calc(var(--k, 1px) * 114 + (100% - var(--k, 1px) * 290) * ${k})`;
        else t.style.left = `${11.875 + k * (100 - 11.875 - 18.333)}%`;
        t.innerHTML = `<b>${labels[i]}</b>`;
        meter.appendChild(t);
      });
    }
    meter.querySelectorAll<HTMLElement>('.gem').forEach((t, i) => {
      const on = g.multHits >= steps[i];
      if (on && !t.classList.contains('on')) {
        t.classList.add('on', 'pop');
        setTimeout(() => t.classList.remove('pop'), 700);
      } else if (!on) t.classList.remove('on');
    });
    meter.classList.toggle('hot', g.orangeLeft <= 3);
    const m = g.multiplier;
    E['h-mult'].textContent = `x${m}`;
    E['h-mult'].className = `mult m${m}${E['h-mult'].classList.contains('bump') ? ' bump' : ''}`;
    if (m !== this.lastMult) {
      E['h-mult'].classList.remove('bump');
      void E['h-mult'].offsetWidth;
      E['h-mult'].classList.add('bump');
      if (m > this.lastMult) { audio.play('gem', { rate: 0.8 + m * 0.05 }); this.banner(`x${m}`, 'Multiplier'); }
      this.lastMult = m;
    }
    if (g.mods.target && E['h-target']) {
      const ts = g.teamScore;
      E['h-targethp'].style.width = `${Math.min(100, (ts / g.mods.target) * 100)}%`;
      // beside the score plate only the target (the score is on the plate right next to it)
      E['h-targetn'].textContent = E['h-target'].classList.contains('stack') ? g.mods.target.toLocaleString() : `${Math.min(ts, g.mods.target).toLocaleString()} / ${g.mods.target.toLocaleString()}`;
      E['h-target'].classList.toggle('met', ts >= g.mods.target);
    }
    const charges = g.powerCharges;
    E['h-power'].textContent = charges > 0 ? `${powerName(g.chargePower)} ×${charges}` : g.hero.powerName;
    E['h-power'].classList.toggle('on', charges > 0);
    // the badge follows the active hero (Duel: the players' heroes take turns)
    const img = E['h-hero'].querySelector('img')!, want = heroImg(g.hero);
    if (img.getAttribute('src') !== want) { img.setAttribute('src', want); img.alt = g.hero.name; }
    if (this.duel && E['h-duel']) {
      const turn = g.duel?.turn ?? 0;
      // the big number is the active player's score: it wears their colour
      E['h-score'].classList.add('duel');
      E['h-score'].style.setProperty('--pc', DUEL_COLORS[turn]);
      const html = g.duelSides.map((d, i) => {
        const m = multiplierFor(d.stats.orange ?? 0, g.multTotal);
        return `<span class="dp${i === turn ? ' on' : ''}" style="--pc:${DUEL_COLORS[i]}"><i class="av" style="background-image:url(${heroImg(heroById(this.duel!.heroes[i]))})"></i>`
          + `<b>${esc(this.duel!.names[i])}</b><span class="sc">${d.score.toLocaleString()}</span><em class="m${m}">x${m}</em><i class="bl">${d.balls}</i></span>`;
      }).join('');
      // wider numbers can push the bar towards the cannon: place it again when its content changes
      // the bar's size steers the tower (portrait: the bar sits over it; landscape: the right column grows up
      // to it): lay the HUD out again when the size changes
      if (this.duelHtml !== html) {
        const h0 = E['h-duel'].offsetHeight, w0 = E['h-duel'].offsetWidth;
        this.duelHtml = html; E['h-duel'].innerHTML = html; this.placeDuelBar();
        if (E['h-duel'].offsetHeight !== h0 || (!this.r.portrait && E['h-duel'].offsetWidth !== w0)) this.relayout();
      }
    }
    this.checkChallenge();
    this.updateFlips();
  },

  checkChallenge(this: GameView) {
    const c = this.challenge;
    if (!c || !this.els['h-levelt']) return;
    const g = this.game;
    const v = goalProgress(c, g.stats, { shotScore: g.shotScore, won: g.state === 'won', aced: g.aced });
    this.els['h-levelt'].textContent = `${c.name} · ${goalLabel(c, v)}`;
    if (!this.challengeDone && v >= c.n) {
      this.challengeDone = true;
      this.challengeEndT = 2.6;
      this.els['h-level'].classList.add('done');
      audio.play('win', { volume: 0.35 });
      this.ribbonBanner('CHALLENGE COMPLETE!', 'clear');
      this.flash(0.4);
    }
  },

  bossHpTag(this: GameView, i: number, hp: number, max: number) {
    let t = this.hpTags.find((x) => x.i === i);
    if (!t) {
      const el = document.createElement('div'); el.className = 'boss-hp';
      el.innerHTML = '<b></b><span></span>';
      this.fx.appendChild(el); t = { el, i, until: 0 }; this.hpTags.push(t);
    }
    const B = this.game.bosses[i];
    t.el.querySelector('b')!.textContent = B?.def.name ?? '';
    t.el.querySelector('span')!.textContent = `${Math.max(0, hp)} / ${max}`;
    t.el.classList.add('show');
    t.el.classList.remove('bump'); void t.el.offsetWidth; t.el.classList.add('bump');
    t.until = performance.now() + HP_TAG_MS;
    this.placeHpTags();
  },

  placeHpTags(this: GameView) {
    const now = performance.now();
    for (const t of this.hpTags) {
      if (now > t.until) { t.el.classList.remove('show'); continue; }
      const B = this.game.bosses[t.i];
      if (!B) continue;
      const f = this.r.fieldRect, el = t.el;
      el.style.fontSize = `${Math.max(13, 0.5 * f.scale)}px`;
      // above the boss; below it when a boss near the top would push the tag out of the field
      let a = this.r.worldToScreen(B.peg.x, B.peg.y + B.def.r + 0.2);
      const below = a.y - el.offsetHeight < f.y + 4;
      if (below) a = this.r.worldToScreen(B.peg.x, B.peg.y - B.def.r - 0.2);
      el.classList.toggle('below', below);
      const hw = el.offsetWidth / 2 + 4;
      el.style.left = `${Math.min(f.x + f.w - hw, Math.max(f.x + hw, a.x))}px`; el.style.top = `${a.y}px`;
    }
  },

  modChip(this: GameView) {
    const el = this.els['h-mod'];
    if (!el) return;
    const g = this.game, m = g.mod ?? g.nextMod, next = !g.mod && !!g.nextMod;
    const key = `${m}|${next}`;
    if (key === this.modKey) return;
    this.modKey = key;
    el.hidden = !m;
    if (!m) return;
    const M = redMod(m);
    el.classList.toggle('bad', !M.good);
    el.classList.toggle('next', next);
    this.els['h-modt'].textContent = M.name;
    el.title = M.desc;
  },

  updateFlips(this: GameView, used = false) {
    const el = this.els['h-flips'], g = this.game;
    if (!el) return;
    const show = g.flippersVisible;
    el.classList.toggle('hidden', !show);
    if (!show) { this.flipsShown = -1; return; }
    const n = g.state === 'aim' ? MAX_FLIPS : g.flipsLeft;
    const p = this.r.worldToScreen(FIELD_W / 2, -0.32);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.style.fontSize = `${Math.max(11, Math.min(22, this.r.fieldRect.scale * 0.42))}px`;
    if (n === this.flipsShown && !used) return;
    this.flipsShown = n;
    el.querySelectorAll('i').forEach((pip, k) => {
      const on = k < n;
      if (used && k === n) { pip.classList.remove('pop'); void (pip as HTMLElement).offsetWidth; pip.classList.add('pop'); }
      pip.classList.toggle('on', on);
    });
    el.classList.toggle('out', n === 0);
    el.querySelector('em')!.textContent = n === 0 ? 'none left' : `${n} left`;
  },

  updateHudLight(this: GameView) {
    this.updateFlips();
    if (++this.hudTick % 6 === 0) this.updateHud();
    const fire = this.els['h-fire'];
    if (fire) {
      const flip = this.flipping() && !this.watching;
      const label = flip ? `FLIP ${this.game.flipsLeft}` : this.watching ? 'WAIT' : 'FIRE';
      if (fire.classList.contains('flip') !== flip || fire.textContent !== label) { fire.classList.toggle('flip', flip); fire.textContent = label; }
      fire.classList.toggle('spent', flip && this.game.flipsLeft <= 0);
    }
  },
};
