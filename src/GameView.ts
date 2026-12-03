import * as THREE from 'three';
import { ICONS } from './icons';
import { Game, CANNON, FEVER_BINS, type GameEvents, type Peg } from './game/Game';
import { Renderer, PEG_COLORS } from './render/Renderer';
import { FIELD_H, FIELD_W, type LevelDef } from './levels';
import { heroImg } from './heroes';
import { audio } from './audio';
import type { LevelSnapshot, Settings } from './storage';

export interface GameResult {
  won: boolean;
  score: number;
  aced: boolean;
  stats: Game['stats'];
}

export interface GameViewCallbacks {
  onEnd(result: GameResult): void;
  onPause(): void;
  onCheckpoint(snap: LevelSnapshot): void;
}

const isTouch = () => matchMedia('(pointer: coarse)').matches;

export class GameView {
  game: Game;
  private hud = document.getElementById('hud')!;
  private fx = document.getElementById('fx')!;
  private els: Record<string, HTMLElement> = {};
  private running = true;
  paused = false;
  private lastMult = 1;
  private ended = false;
  private keys = new Set<string>();
  private pointerDown = false;
  private downPos = { x: 0, y: 0 };
  private binLabels: HTMLElement[] = [];
  private winTimer = 0;
  private fireworksLeft = 0;
  private fireworkT = 0;
  private lastCheckpoint: LevelSnapshot | null = null;

  constructor(private r: Renderer, private level: LevelDef, heroId: string, private settings: Settings, private cb: GameViewCallbacks, snapshot?: LevelSnapshot) {
    const ev: GameEvents = {
      pegHit: (peg, pts, idx) => this.onPegHit(peg, pts, idx),
      pegRemoved: (peg) => this.onPegRemoved(peg),
      shoot: (x, y, a) => {
        audio.play('cannon', { volume: 0.6 });
        if (this.game.activePowerShot === 'emberball') audio.play('fire', { volume: 0.6 });
        this.r.cannonKick();
        this.r.emit(x, y, 18, '#fff0c0', { speed: 4, life: 0.4, size: 0.25, grav: 0, dir: -Math.PI / 2 + a, spread: 0.9 });
      },
      freeBall: (reason, x, y) => {
        audio.play('freeball', { volume: 0.7 });
        this.banner(reason, 'Free Ball');
        this.r.emit(x, y, 40, '#fff6a0', { speed: 5, life: 1, shape: 1 });
        this.updateHud();
      },
      power: (id, x, y) => this.onPower(id, x, y),
      popup: (text, x, y, color, big) => this.popup(text, x, y, color, big),
      extremeFever: (peg) => this.onFever(peg),
      feverBin: (pts, bin) => {
        audio.play('bin', { volume: 0.8 });
        this.r.feverBinHit(bin);
        this.updateHud();
        const x = (bin + 0.5) * (FIELD_W / 5);
        this.popup(`+${pts.toLocaleString()}`, x, 1.6, '#ffffff', true);
        for (let i = 0; i < 4; i++) this.r.emit(x, 0.5, 30, ['#ff5a5a', '#ffd84a', '#5affb0', '#5ab0ff'][i], { speed: 8, life: 1.2, dir: Math.PI / 2, spread: 1.4, shape: 1 });
      },
      slowMo: (on, x, y) => {
        this.r.setSlowMo(on, x, y);
        audio.setMusicRate(on ? 0.8 : 1);
        if (on) audio.play('swell', { volume: 0.45 });
      },
      turnStart: () => {
        this.updateHud();
        this.lastCheckpoint = this.game.snapshot();
        this.cb.onCheckpoint(this.lastCheckpoint);
      },
      won: () => this.onWon(),
      lost: () => this.onLost(),
      bucketCatch: (x, y) => {
        audio.play('spring', { volume: 0.6 });
        this.r.bucketFlash();
        this.r.emit(x, y + 0.3, 50, '#ffe680', { speed: 5, life: 1, dir: Math.PI / 2, spread: 1.6, shape: 1 });
      },
      ballOut: () => audio.play('out', { volume: 0.3 }),
      wallBounce: (_x, _y, sp) => audio.play('tap', { volume: Math.min(0.45, sp / 30), minGap: 0.08 }),
    };
    this.game = new Game(level, heroId, ev, snapshot);
    this.game.settingsSlowMo = settings.slowMo;
    r.setLevel(level, this.game);
    this.buildHud();
    this.bindInput();
    audio.playMusic(level.music);
    audio.setDuck(1);
    audio.setMusicRate(1);
    this.lastCheckpoint = this.game.snapshot();
    if (!snapshot) this.cb.onCheckpoint(this.lastCheckpoint);
    // entrance sparkle
    for (const p of this.game.pegs) if (!p.removed && Math.random() < 0.4) r.emit(p.x, p.y, 2, PEG_COLORS[p.kind], { speed: 1, life: 0.8, grav: 0, shape: 1 });
  }

  get checkpoint() {
    return this.lastCheckpoint;
  }

  applySettings(s: Settings) {
    this.settings = s;
    this.game.settingsSlowMo = s.slowMo;
  }

  // ---------------- HUD ----------------
  private buildHud() {
    const h = this.game.hero;
    this.hud.innerHTML = `
      <div class="hud-level" id="h-level">${this.level.name}</div>
      <div class="hud-score" id="h-score">0</div>
      <div class="hud-panel" id="h-left">
        <div class="hero-badge" id="h-hero"><img src="${heroImg(h)}" alt="${h.name}"/></div>
        <div class="power-chip" id="h-power">${h.powerName}</div>
        <div class="ball-count" id="h-bcount">10</div>
        <div class="ball-tube" id="h-tube"></div>
      </div>
      <div class="hud-panel" id="h-right">
        <div class="mult" id="h-mult">x1</div>
        <div class="meter" id="h-meter"><div class="fill-wrap"><div class="fill" id="h-fill"></div></div></div>
        <div class="orange-left" id="h-oleft"></div>
      </div>
      <button class="hud-btn" id="h-pause" aria-label="Pause">${ICONS.pause}</button>
      <button class="fire-btn ${isTouch() ? '' : 'hidden'}" id="h-fire">FIRE</button>
    `;
    for (const el of this.hud.querySelectorAll<HTMLElement>('[id]')) this.els[el.id] = el;
    this.els['h-pause'].onclick = () => this.cb.onPause();
    const fire = this.els['h-fire'];
    fire.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.tryShoot(); });
    this.hud.classList.remove('hidden');
    this.layoutHud();
    this.updateHud();
  }

  layoutHud() {
    const f = this.r.fieldRect;
    const s = f.scale;
    const E = this.els;
    const set = (el: HTMLElement, css: Partial<CSSStyleDeclaration>) => Object.assign(el.style, css);
    const W = window.innerWidth;
    E['h-meter'].classList.toggle('horiz', this.r.portrait);
    E['h-tube'].classList.toggle('horiz', this.r.portrait);
    if (!this.r.portrait) {
      set(E['h-level'], { display: '' });
      set(E['h-mult'], { width: `${2.2 * s}px`, height: `${2.2 * s}px`, fontSize: `${0.7 * s}px` });
      set(E['h-oleft'], { display: '' });
      set(E['h-left'], { left: `${f.x - 4.6 * s}px`, top: `${f.y + 0.2 * s}px`, width: `${4.0 * s}px` });
      set(E['h-hero'], { width: `${3.2 * s}px`, height: `${3.2 * s}px` });
      set(E['h-right'], { left: `${f.x + f.w + 0.6 * s}px`, top: `${f.y + 0.4 * s}px`, width: `${3.2 * s}px` });
      set(E['h-meter'], { width: `${0.6 * s}px`, height: `${9.5 * s}px` });
      set(E['h-score'], { left: `${f.x + f.w * 0.74}px`, top: `${f.y - 2.0 * s}px`, fontSize: `${1.05 * s}px`, minWidth: `${7 * s}px` });
      set(E['h-level'], { left: `${f.x + f.w * 0.16}px`, top: `${f.y - 1.45 * s}px`, fontSize: `${0.42 * s}px` });
      set(E['h-pause'], { left: `${f.x + f.w - 0.9 * s}px`, top: `${f.y - 1.9 * s}px` });
      set(E['h-fire'], { left: `${f.x + f.w + 0.3 * s}px`, top: `${f.y + f.h - 2.4 * s}px` });
      E['h-tube'].style.flexDirection = 'column-reverse';
      E['h-left'].style.flexDirection = 'column';
      E['h-right'].style.flexDirection = 'column';
    } else {
      // portrait: top bar holds score + meter, bottom bar hero + balls
      set(E['h-score'], { left: `${W / 2}px`, top: `${f.y - 5.9 * s}px`, fontSize: `${1.6 * s}px` });
      set(E['h-level'], { display: 'none' });
      set(E['h-right'], { left: `${f.x + 0.2 * s}px`, top: `${f.y - 3.6 * s}px`, width: `${f.w - 0.4 * s}px` });
      set(E['h-mult'], { width: '46px', height: '46px', fontSize: '16px' });
      set(E['h-oleft'], { display: 'none' });
      E['h-right'].style.flexDirection = 'row';
      set(E['h-meter'], { width: `${f.w - 7.5 * s}px`, height: `${0.8 * s}px` });
      set(E['h-left'], { left: `${f.x + 0.2 * s}px`, top: `${f.y + f.h + 0.35 * s}px`, width: `${Math.max(120, f.w - 100)}px` });
      E['h-left'].style.flexDirection = 'row';
      set(E['h-hero'], { width: `${2.8 * s}px`, height: `${2.8 * s}px` });
      E['h-tube'].style.flexDirection = 'row';
      set(E['h-pause'], { left: `${Math.min(W - 54, f.x + f.w - 46)}px`, top: `${f.y - 5.2 * s}px` });
      set(E['h-fire'], { left: `${Math.min(W - 92, f.x + f.w - 88)}px`, top: `${f.y + f.h + 0.3 * s}px` });
    }
    this.updateHud();
  }

  private updateHud() {
    const g = this.game;
    const E = this.els;
    if (!E['h-score']) return;
    E['h-score'].textContent = g.score.toLocaleString();
    E['h-bcount'].textContent = String(g.ballsLeft);
    const s = this.r.fieldRect.scale;
    const bs = Math.max(8, 0.36 * s);
    const shown = Math.min(g.ballsLeft, this.r.portrait ? 6 : 12);
    E['h-tube'].innerHTML = Array.from({ length: shown }, () => `<i style="width:${bs}px;height:${bs}px"></i>`).join('');
    // fever meter
    const frac = g.orangeHit / g.orangeTotal;
    const fill = E['h-fill'];
    const meter = E['h-meter'];
    if (!this.r.portrait) { fill.style.height = `${frac * 100}%`; fill.style.width = ''; fill.style.right = '0'; }
    else { fill.style.width = `${frac * 100}%`; fill.style.height = '100%'; fill.style.right = 'auto'; fill.style.top = '0'; }
    if (!meter.dataset.ticks || meter.dataset.ticks !== String(this.r.portrait)) {
      meter.dataset.ticks = String(this.r.portrait);
      meter.querySelectorAll('.tick').forEach((t) => t.remove());
      const steps = Game.multiplierSteps(g.orangeTotal);
      const labels = ['x2', 'x3', 'x5', 'x10'];
      steps.forEach((st, i) => {
        const t = document.createElement('div');
        t.className = 'tick';
        const f = st / g.orangeTotal;
        if (!this.r.portrait) t.style.bottom = `${f * 100}%`;
        else Object.assign(t.style, { left: `${f * 100}%`, top: '0', bottom: '0', width: '2px', height: 'auto', right: 'auto' });
        if (!this.r.portrait) t.innerHTML = `<b>${labels[i]}</b>`;
        meter.appendChild(t);
      });
    }
    const m = g.multiplier;
    E['h-mult'].textContent = `x${m}`;
    if (m !== this.lastMult) {
      E['h-mult'].classList.remove('bump');
      void E['h-mult'].offsetWidth;
      E['h-mult'].classList.add('bump');
      if (m > this.lastMult) { audio.play('gem', { rate: 0.8 + m * 0.05 }); this.banner(`x${m}`, 'Multiplier'); }
      this.lastMult = m;
    }
    E['h-oleft'].textContent = this.r.portrait ? `${g.orangeLeft} left` : `${g.orangeLeft} orange left`;
    const charges = g.powerCharges;
    E['h-power'].textContent = charges > 0 ? `${g.hero.powerName} ×${charges}` : g.hero.powerName;
    E['h-power'].classList.toggle('on', charges > 0);
  }

  // ---------------- input ----------------
  private onMove = (e: PointerEvent) => {
    if (this.paused) return;
    if (e.pointerType !== 'mouse' && !this.pointerDown) return;
    const w = this.r.screenToWorld(e.clientX, e.clientY);
    this.game.aimAt(w.x, w.y);
  };
  private onDown = (e: PointerEvent) => {
    if (this.paused || (e.target as HTMLElement).closest('button')) return;
    this.pointerDown = true;
    this.downPos = { x: e.clientX, y: e.clientY };
    audio.unlock();
    const w = this.r.screenToWorld(e.clientX, e.clientY);
    if (e.pointerType !== 'mouse') this.game.aimAt(w.x, w.y);
  };
  private onUp = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    if (this.paused) return;
    if (e.pointerType === 'mouse' && e.button === 0) {
      const w = this.r.screenToWorld(e.clientX, e.clientY);
      this.game.aimAt(w.x, w.y);
      this.tryShoot();
    }
  };
  private onKey = (e: KeyboardEvent) => {
    if (e.type === 'keydown') {
      this.keys.add(e.key);
      if (e.key === 'Escape' || e.key === 'p') { this.cb.onPause(); return; }
      if (this.paused) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.tryShoot(); }
    } else this.keys.delete(e.key);
  };
  private onResize = () => {
    this.r.resize();
    this.layoutHud();
  };

  private bindInput() {
    const c = this.r.renderer.domElement;
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('resize', this.onResize);
  }

  private tryShoot() {
    if (this.paused || !this.game.canShoot) return;
    audio.unlock();
    this.game.shoot();
    this.updateHud();
  }

  // ---------------- events ----------------
  private onPegHit(peg: Peg, pts: number, idx: number) {
    audio.pegHit(idx - 1, peg.kind);
    const c = PEG_COLORS[peg.kind];
    this.r.emit(peg.x, peg.y, peg.kind === 'orange' ? 14 : 8, c, { speed: 2.5, life: 0.6, size: 0.22, grav: 2 });
    this.r.emit(peg.x, peg.y, 4, '#ffffff', { speed: 1.2, life: 0.35, size: 0.3, grav: 0, shape: 1 });
    if (peg.kind !== 'purple') this.popup(`${pts}`, peg.x, peg.y + 0.45, peg.kind === 'orange' ? '#ffb070' : peg.kind === 'green' ? '#8aff9a' : '#a8d0ff');
    if (peg.kind === 'orange') this.r.addShake(0.12);
    this.updateHud();
  }

  private onPegRemoved(peg: Peg) {
    const c = PEG_COLORS[peg.kind];
    this.r.emit(peg.x, peg.y, 10, c, { speed: 3.5, life: 0.7, size: 0.26, grav: 5 });
    audio.play('pop', { volume: 0.22, rate: 0.95 + Math.random() * 0.1, minGap: 0.035 });
  }

  private onPower(id: string, x: number, y: number) {
    const hb = this.els['h-hero'];
    hb.classList.remove('glow'); void hb.offsetWidth; hb.classList.add('glow');
    const col = this.game.hero.color;
    this.r.emit(x, y, 60, col, { speed: 6, life: 1.1, size: 0.3, shape: 1, grav: 1 });
    switch (id) {
      case 'rumble':
        audio.play('boom', { volume: 0.8 });
        this.r.shockwave(x, y, 1.4);
        this.r.addShake(0.7);
        this.r.emit(x, y, 80, '#c8ff6a', { speed: 9, life: 0.7, size: 0.32, grav: 0, drag: 3 });
        this.r.emit(x, y, 30, '#8a8a7a', { speed: 6, life: 1.1, size: 0.4, grav: 8, shape: 0 });
        break;
      case 'emberball':
        audio.play('spell', { volume: 0.6 });
        this.r.shockwave(x, y, 0.6);
        break;
      case 'twinspark':
        audio.play('magic', { volume: 0.7, rate: 1.3 });
        audio.play('spell', { volume: 0.5 });
        break;
      case 'lilypad':
        audio.play('spring', { volume: 0.7, rate: 0.8 });
        audio.play('drop', { volume: 0.6 });
        this.r.emit(x, y, 30, '#8affc0', { speed: 4, life: 0.8, dir: Math.PI / 2, spread: 1.4 });
        break;
      case 'vinechain':
        audio.play('spell', { volume: 0.6, rate: 0.8 });
        break;
      default:
        audio.play('spell', { volume: 0.6 });
    }
    this.updateHud();
  }

  private onFever(peg: Peg) {
    // Extreme Fever: the choir bursts into "Freude, schöner Götterfunken".
    audio.play('gong', { volume: 0.6 });
    audio.playMusic('ode', 250);
    this.banner('EXTREME FEVER!', '', true);
    this.r.setFever(true);
    this.r.shockwave(peg.x, peg.y, 2);
    this.r.addShake(0.9);
    this.r.firework(peg.x, peg.y);
    this.r.emit(peg.x, peg.y, 120, '#ffffff', { speed: 10, life: 1.2, shape: 1, grav: 0, drag: 2 });
    // bin labels
    this.binLabels.forEach((b) => b.remove());
    this.binLabels = FEVER_BINS.map((v, i) => {
      const el = document.createElement('div');
      el.className = 'bin-label';
      el.textContent = v >= 1000 ? `${v / 1000}K` : String(v);
      el.classList.add(v >= 100000 ? 'gold' : v >= 25000 ? 'violet' : 'teal');
      (el as any)._big = v >= 100000;
      this.fx.appendChild(el);
      (el as any)._wx = (i + 0.5) * (FIELD_W / 5);
      return el;
    });
  }

  private onWon() {
    this.updateHud();
    this.fireworksLeft = 14;
    this.fireworkT = 0;
    this.winTimer = 4.8;
    audio.play('win', { volume: 0.35 });
    const aced = this.game.pegs.every((p) => p.removed || p.lit);
    if (this.game.pegs.filter((p) => !p.removed).length > 0) {
      // celebratory peg pops
      this.game.pegs.forEach((p, i) => {
        if (!p.removed) setTimeout(() => this.r.emit(p.x, p.y, 6, PEG_COLORS[p.kind], { speed: 3, life: 0.8, shape: 1 }), i * 12);
      });
    }
    (this as any)._aced = aced;
  }

  private onLost() {
    audio.play('fail', { volume: 0.8 });
    audio.setDuck(0.5);
    this.banner('Out of Balls', `${this.game.orangeLeft} orange pegs remained`);
    setTimeout(() => this.finish(false), 2300);
  }

  private finish(won: boolean) {
    if (this.ended) return;
    this.ended = true;
    const g = this.game;
    this.cb.onEnd({ won, score: g.score, aced: g.pegs.every((p) => p.removed || p.lit) && won, stats: g.stats });
  }

  // ---------------- fx helpers ----------------
  popup(text: string, x: number, y: number, color: string, big = false) {
    const s = this.r.worldToScreen(x, y);
    const el = document.createElement('div');
    el.className = `popup${big ? ' big' : ''}`;
    el.textContent = text;
    el.style.left = `${s.x}px`;
    el.style.top = `${s.y}px`;
    el.style.color = color;
    if (big) el.style.fontSize = `${Math.max(18, this.r.fieldRect.scale * 0.8)}px`;
    else el.style.fontSize = `${Math.max(12, this.r.fieldRect.scale * 0.48)}px`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), big ? 1800 : 1100);
  }

  banner(text: string, sub = '', rainbow = false) {
    const el = document.createElement('div');
    el.className = `banner${rainbow ? ' rainbow' : ''}`;
    el.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), rainbow ? 3000 : 2200);
  }

  // ---------------- loop ----------------
  update(dt: number) {
    if (!this.running) return;
    const g = this.game;
    if (!this.paused) {
      // keyboard aim
      const fine = this.keys.has('Shift') ? 0.15 : 1;
      if (this.keys.has('ArrowLeft') || this.keys.has('a')) g.nudgeAim(dt * 0.9 * fine);
      if (this.keys.has('ArrowRight') || this.keys.has('d')) g.nudgeAim(-dt * 0.9 * fine);
      g.update(dt);
      if (g.state === 'won' && !this.ended) {
        this.winTimer -= dt;
        this.fireworkT -= dt;
        if (this.fireworksLeft > 0 && this.fireworkT <= 0) {
          this.fireworksLeft--;
          this.fireworkT = 0.28;
          this.r.firework(2 + Math.random() * (FIELD_W - 4), 6 + Math.random() * 8);
          audio.play(Math.random() < 0.5 ? 'firework1' : 'firework2', { volume: 0.45, rate: 0.9 + Math.random() * 0.3, minGap: 0.05 });
        }
        if (this.winTimer <= 0) this.finish(true);
      }
    }
    // bin labels follow camera
    for (const el of this.binLabels) {
      const p = this.r.worldToScreen((el as any)._wx, 0.62);
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.fontSize = `${Math.max(12, this.r.fieldRect.scale * this.r.camZoom * ((el as any)._big ? 0.78 : 0.56))}px`;
    }
    if (g.state !== 'aim') this.updateHudLight();
    const extended = g.hero.power === 'farsight' && g.powerCharges > 0;
    const showGuide = g.state === 'aim' && (this.settings.aimGuide || extended);
    this.r.render(dt, { aiming: showGuide, guide: showGuide ? g.trajectory(extended) : [], guideExtended: extended, guideHits: extended ? g.trajHits : [] });
  }

  private hudTick = 0;
  private updateHudLight() {
    if (++this.hudTick % 6 === 0) this.updateHud();
  }

  destroy() {
    this.running = false;
    const c = this.r.renderer.domElement;
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('resize', this.onResize);
    this.hud.innerHTML = '';
    this.hud.classList.add('hidden');
    this.fx.innerHTML = '';
    audio.setMusicRate(1);
    audio.setDuck(1);
  }
}

export { CANNON, FIELD_H, THREE };
