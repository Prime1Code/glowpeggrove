import * as THREE from 'three';
import { Game } from './game/Game';
import { multiplierSteps, multiplierFor } from './game/field';
import { CANNON, LUCKY_WHEEL, MAX_FLIPS, redMod, type GameEvents, type Peg, type DuelSide, type RedMod } from './game/rules';
import { Renderer, PEG_COLORS } from './render/Renderer';
import { FIELD_H, FIELD_W, type LevelDef } from './levels';
import { heroById, heroImg, powerName } from './heroes';
import { audio, type SfxName } from './audio';
import type { LevelSnapshot, Settings } from './storage';
import { goalProgress, goalLabel, type Challenge } from './progress';
import type { OnlineDuel } from './net/online';
import type { Mods } from './game/mods';
import type { ReplayPlayer, ReplayRecorder } from './replay';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface GameResult {
  won: boolean;
  score: number;
  aced: boolean;
  stats: Game['stats'];
  level: number;
  hero: string;
  challenge?: { id: string; done: boolean };
  /** balls still in hand (Endless carries them into the next wave) */
  balls: number;
  /** Duel: both players' results for this round */
  duel?: DuelSide[];
  /** Wildwood Run: coins picked up, whether the score target was reached */
  coins?: number;
  targetMet?: boolean;
  /** a boss level: hit points left */
  boss?: { hp: number; max: number; name: string };
}

/** Everything else a level can come with (runs, daily challenges, replays, co-op). */
export interface LevelExtras {
  mods?: Partial<Mods>;
  seed?: number;
  /** the level plate's text */
  label?: string;
  /** banner when the level starts */
  intro?: [string, string];
  /** starting balls and score instead of the level's own; balls left carry on (no ball bonus) */
  balls?: number;
  score?: number;
  carry?: boolean;
  /** records this level (a replay) */
  record?: ReplayRecorder;
  /** plays a replay back */
  replay?: ReplayPlayer;
  /** Wildwood: the run's relic and curse chips (`.relic` buttons with their tooltip data), shown beside the field */
  relics?: string;
}

/** Duel: one round on one field, two players taking turns. */
export interface DuelSetup {
  heroes: [string, string];
  names: [string, string];
  /** player who shoots first this round */
  first: number;
  round: number;
  /** online duel: the link to the other device, this device's side and the round's shared seed */
  online?: { link: OnlineDuel; me: number; seed: number };
  /** co-op: both players fight one boss together, with this many balls each (Wildwood co-op: each their own number
   *  of balls and their own rule changes) */
  coop?: { balls: number | [number, number]; mods?: [Partial<Mods>, Partial<Mods>] };
}
export const DUEL_BALLS = 5;
export const DUEL_COLORS = ['#5fd0ff', '#ff8a5a'];

/** Endless mode: this level is one wave of a longer run. */
export interface EndlessRun {
  wave: number;
  score: number;
  balls: number;
}

export interface GameViewCallbacks {
  onEnd(result: GameResult): void;
  onPause(): void;
  /** the hero badge was tapped: explain the active hero's power */
  onHeroInfo(): void;
  onCheckpoint(snap: LevelSnapshot): void;
  /** a hero's power goes off: true when the game should explain it now (Hero Trail only, once per profile and hero) */
  powerIntro?(heroId: string): boolean;
  /** a replay: leave it */
  onReplayExit?(): void;
  /** a boss level: the boss fell (the fever starts) */
  bossDown?(): void;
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
  /** online duel: how often this device's replay had to be corrected (0 when both devices compute alike) */
  resyncs = 0;
  /** the level is over (the results screen takes over) */
  ended = false;
  /** Duel: whose turn the HUD last showed */
  private duelTurn = 0;
  private keys = new Set<string>();
  private pointerDown = false;
  private downPos = { x: 0, y: 0 };
  private bowlLabels: HTMLElement[] = [];
  private winTimer = 0;
  private fireworksLeft = 0;
  private fireworkT = 0;
  private bonusT = 0;
  private bonusN = 0;
  private tally: HTMLElement | null = null;
  private rockets: { x: number; y: number; vx: number; vy: number; t: number; fuse: number; c: string }[] = [];
  private lastCheckpoint: LevelSnapshot | null = null;
  private challengeDone = false;
  private challengeEndT = 0;
  private chalTick = 0;

  constructor(private r: Renderer, private level: LevelDef, private heroId: string, private settings: Settings, private cb: GameViewCallbacks, snapshot?: LevelSnapshot, private challenge?: Challenge, private endless?: EndlessRun, private duel?: DuelSetup, private extra: LevelExtras = {}) {
    const ev: GameEvents = {
      pegHit: (peg, pts, idx) => this.onPegHit(peg, pts, idx),
      pegRemoved: (peg) => this.onPegRemoved(peg),
      shoot: (x, y, a) => {
        audio.play('cannon', { volume: 0.6 });
        if (this.game.activePowerShot === 'emberball') audio.play('fire', { volume: 0.6 });
        this.r.cannonKick();
        this.r.emit(x, y, 18, '#fff0c0', { speed: 4, life: 0.4, size: 0.25, grav: 0, dir: -Math.PI / 2 + a, spread: 0.9 });
        if (this.game.duel) this.duelShot = { turn: this.game.duel.turn, score: this.game.score };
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
      feverBowl: (pts, bowl) => this.onFeverBowl(pts, bowl),
      styleShot: (name, pts, x, y) => this.onStyleShot(name, pts, x, y),
      coinFlip: (win, clover) => this.coinFlip(win, clover),
      slowMo: (on, x, y) => {
        this.r.setSlowMo(on, x, y);
        audio.setMusicRate(on ? 0.8 : 1);
        if (on) audio.play('swell', { volume: 0.45 });
      },
      turnStart: () => {
        if (this.duel) this.duelGain();
        if (this.duel && this.game.duel && this.game.duel.turn !== this.duelTurn) this.announceTurn();
        if (this.duel?.online) this.updateWatch();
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
      shieldBreak: (peg) => {
        // the shield splinters: a quick high xylophone flam over a light shard tinkle (pitch varies a little per hit)
        audio.play('ice', { volume: 0.45, rate: 0.95 + Math.random() * 0.1, minGap: 0.04 });
        this.r.emit(peg.x, peg.y, 22, '#d8f4ff', { speed: 4.5, life: 0.6, size: 0.2, grav: 6, shape: 1 });
        this.r.emit(peg.x, peg.y, 10, '#9ad8ff', { speed: 2.5, life: 0.45, size: 0.3, grav: 0, shape: 0 });
        this.popup('Crack!', peg.x, peg.y + 0.5, '#bfeaff');
      },
      luckySpin: (i, x, y) => this.luckyWheel(i, x, y),
      redSpin: (i, x, y) => this.redWheel(i, x, y),
      modStart: (m) => this.onModStart(m),
      acedBonus: (pts) => {
        setTimeout(() => {
          if (this.ended) return;
          this.feverBanner('ACED!', 'clear');
          const f = this.r.fieldRect;
          this.jackpot(`+${pts.toLocaleString()}`, FIELD_W / 2, true, f.y + f.h * 0.5);
          audio.play('bowl', { volume: 0.8 });
          this.flash(0.6);
          this.updateHud();
        }, 2900);
      },
      sharpshooter: (pts, shots) => {
        // after the Aced banner when both happen
        setTimeout(() => {
          if (this.ended) return;
          this.feverBanner(shots === 1 ? 'ONE-BALL WONDER!' : `SHARPSHOOTER · ${shots} BALLS`, 'clear');
          const f = this.r.fieldRect;
          this.jackpot(`+${pts.toLocaleString()}`, FIELD_W / 2, true, f.y + f.h * 0.5);
          audio.play('bowl', { volume: 0.8, rate: 1.15 });
          this.flash(0.5);
          this.updateHud();
        }, this.game.stats.perfect ? 5300 : 2900);
      },
      resynced: () => { this.resyncs++; this.updateHud(); },
      bossHit: (dmg, hp, _max, x, y, pts, i) => this.onBossHit(dmg, hp, x, y, pts, i),
      bossRage: (text, x, y, kicker) => {
        // higher up and smaller than the centre banners: the turn banner that follows stays readable
        this.banner(text, kicker ?? 'The boss rages', true, 'rage');
        audio.play('gong', { volume: 0.5, rate: 0.8 });
        this.r.shockwave(x, y, 2.2);
        this.r.addShake(0.8);
        this.r.emit(x, y, 90, '#ff7a5a', { speed: 8, life: 1, size: 0.3, shape: 1, grav: 0, drag: 2 });
        this.updateHud();
      },
      special: (kind, x, y, x2, y2) => this.onSpecial(kind, x, y, x2, y2),
      flipper: () => {
        audio.play('tap', { volume: 0.55, rate: 0.7, minGap: 0.05 });
        // the flip gauge on the bottom rail shows what is left; the last one gets a word of its own
        if (this.game.flipsLeft === 0) this.popup('Last flip!', FIELD_W / 2, 1.4, '#ff9a8a');
        this.updateFlips(true);
      },
    };
    this.game = new Game(level, heroId, ev, snapshot, duel?.online?.seed ?? extra.seed, extra.mods);
    this.game.settingsSlowMo = settings.slowMo;
    if (duel?.coop) this.game.coop = true;
    if (duel) { this.game.startDuel(duel.heroes, duel.coop?.balls ?? DUEL_BALLS, duel.first, duel.coop?.mods); this.duelTurn = duel.first; }
    if (duel?.online) { this.game.net = duel.online.link; duel.online.link.game = this.game; }
    if (endless) {
      this.game.score = endless.score;
      this.game.ballsLeft = endless.balls;
      this.game.carryBalls = true;
    }
    if (extra.balls !== undefined) this.game.ballsLeft = extra.balls;
    if (extra.score !== undefined) this.game.score = extra.score;
    if (extra.carry) this.game.carryBalls = true;
    if (extra.replay) { this.game.net = extra.replay; extra.replay.game = this.game; }
    const rec = extra.record;
    if (rec) { rec.game = this.game; this.game.tap = (e) => rec.tap(e); }
    r.setLevel(level, this.game);
    this.buildHud();
    this.bindInput();
    audio.playLevel();
    audio.setDuck(1);
    audio.setMusicRate(1);
    this.lastCheckpoint = this.game.snapshot();
    if (!snapshot) this.cb.onCheckpoint(this.lastCheckpoint);
    if (challenge) setTimeout(() => { if (!this.ended) this.banner(challenge.name, challenge.desc); }, 400);
    if (endless) setTimeout(() => { if (!this.ended) this.banner(`Wave ${endless.wave}`, level.name); }, 400);
    if (duel && !duel.coop) setTimeout(() => { if (!this.ended) this.banner(`Round ${duel.round}`, `${duel.online && duel.first === duel.online.me ? 'You shoot' : `${esc(duel.names[duel.first])} shoots`} first · ${esc(this.game.hero.name)}`); }, 400);
    const intro = extra.intro ?? (duel?.coop && this.game.boss ? [this.game.bossName, `${duel.online && duel.first === duel.online.me ? 'You shoot' : `${esc(duel.names[duel.first])} shoots`} first`] as [string, string] : null);
    if (intro) setTimeout(() => { if (!this.ended) this.banner(intro[0], intro[1]); }, 400);
    if (duel?.online) this.updateWatch();
    // entrance sparkle
    for (const p of this.game.pegs) if (!p.removed && Math.random() < 0.4) r.emit(p.x, p.y, 2, PEG_COLORS[p.kind], { speed: 1, life: 0.8, grav: 0, shape: 1 });
  }

  /** online duel: the other player is shooting (this device only watches) */
  get watching() {
    return !!this.game.net?.watching;
  }
  /** online duel: the game keeps running behind the pause menu (the other player is still playing) */
  get online() {
    return !!this.duel?.online;
  }
  /** online duel: the fire button and a small label show whose turn it is */
  private updateWatch() {
    const w = this.watching, fire = this.els['h-fire'];
    this.hud.classList.toggle('watching', w);
    if (fire) { fire.classList.toggle('wait', w); if (w) fire.textContent = 'WAIT'; else if (fire.textContent === 'WAIT') fire.textContent = 'FIRE'; }
    let tag = this.els['h-watch'];
    if (!tag) { tag = this.els['h-watch'] = document.createElement('div'); tag.className = 'watch-tag'; tag.id = 'h-watch'; this.hud.appendChild(tag); }
    const t = this.game.duel?.turn ?? 0;
    tag.innerHTML = w ? `<i style="--pc:${DUEL_COLORS[t]}"></i>${esc(this.duel!.names[t])} is playing…` : '';
    tag.classList.toggle('hidden', !w);
    this.placeWatch();
  }
  /** The 'is playing' label: top centre in portrait; in landscape over the left column, clear of the badges. */
  private placeWatch() {
    const tag = this.els['h-watch'];
    if (!tag) return;
    if (this.r.portrait) { tag.style.left = ''; tag.style.top = ''; return; }
    const f = this.r.fieldRect, s = f.scale, h = tag.offsetHeight || 26;
    tag.style.left = `${Math.max(tag.offsetWidth / 2 + 6, f.x - 2.6 * s)}px`;
    tag.style.top = `${Math.max(4, this.els['h-left'].getBoundingClientRect().top - h - 6)}px`;
  }
  /** online duel: a notice over the field (the other player is away) or null to remove it */
  notice(html: string | null, buttons: { id: string; label: string; on: () => void }[] = []) {
    let el = this.fx.querySelector<HTMLElement>('.net-notice');
    if (!html) { el?.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'net-notice'; this.fx.appendChild(el); }
    el.innerHTML = `<div>${html}</div>${buttons.length ? `<div class="row">${buttons.map((b) => `<button class="btn secondary" id="${b.id}">${b.label}</button>`).join('')}</div>` : ''}`;
    for (const b of buttons) el.querySelector<HTMLElement>(`#${b.id}`)!.onclick = b.on;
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
      <div class="hud-level ${this.challenge || this.endless || this.duel || this.extra.label ? 'chal' : ''}" id="h-level"><span id="h-levelt">${this.extra.label ? esc(this.extra.label) : this.endless ? `Endless · Wave ${this.endless.wave}` : this.duel?.coop ? (this.level.masteryTier ? `Co-op · Mastery ${['', 'I', 'II', 'III'][this.level.masteryTier]}` : 'Co-op') : this.duel ? `Duel · Round ${this.duel.round}` : this.level.name}</span></div>
      ${this.game.level.red || this.game.coop ? `<div class="mod-chip" id="h-mod" hidden><img src="${import.meta.env.BASE_URL}ui/peg_red.webp" alt=""/><span id="h-modt"></span></div>` : ''}
      ${this.game.mods.target ? '<div class="target-bar" id="h-target"><b>Target</b><div class="hp"><i id="h-targethp"></i></div><span id="h-targetn"></span></div>' : ''}
      ${this.extra.replay ? `<div class="replay-bar" id="h-replay"><span class="rp-tag">◉ Replay</span><div class="rp-track"><i id="h-rpfill"></i></div><button class="btn secondary" id="h-rpspeed">1×</button><button class="btn secondary" id="h-rpexit">Exit</button></div>` : ''}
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
    this.wireRelics();
    const fire = this.els['h-fire'];
    fire.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (this.flipping()) { this.game.setFlip(true); this.flipPointer = true; } else this.tryShoot();
    });
    this.hud.classList.remove('hidden');
    this.relayout();
    this.updateHud();
  }
  /** Room above the field, then the HUD, then more room if something at the top still runs off the screen. */
  private relayout() {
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
  }
  layoutHud() {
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
    if (E['h-mod']) {
      const a = this.r.fieldToScreen(0, FIELD_H + 0.6);
      set(E['h-mod'], { left: px(a.x + 3), top: px(a.y + 3), fontSize: px(Math.max(10, Math.min(0.36 * s, 18))) });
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
      set(rb, { left: px(a.x), top: px(Math.min(window.innerHeight - 52, a.y + (port ? 4.2 * s : 0.15 * s))), fontSize: px(Math.max(12, Math.min(18, 0.4 * s))) });
    }
    // the ball tube keeps its length as balls are used. Portrait: it runs along to FIRE; landscape: down to the
    // frame's bottom rail. It holds as many balls as fit.
    const bs = Math.max(8, 0.36 * s);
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
      fitChips(4.0 * s, end - rl.getBoundingClientRect().top - 0.25 * s - (GameView.TUBE_LAND_MIN * (bs + 3) - 3 + 60));
    }
    if (port) {
      if (rl) set(rl, { position: 'absolute' }); // out of the row before the tube is measured
      // the tube runs along the row up to FIRE and holds as many balls as fit (at least TUBE_PORT)
      set(E['h-tube'], { width: '0px', minWidth: '0px', height: px(bs), minHeight: '' });
      const t = E['h-tube'].getBoundingClientRect().left, chrome = E['h-tube'].offsetWidth;
      const end = E['h-left'].getBoundingClientRect().right - 0.2 * s;
      const run = Math.max(GameView.TUBE_PORT * (bs + 3) - 3, end - t - chrome);
      this.tubeCap = Math.floor((run + 3) / (bs + 3));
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
      const run = Math.max(GameView.TUBE_LAND_MIN * (bs + 3) - 3, end - t - chrome);
      this.tubeCap = Math.floor((run + 3) / (bs + 3));
      set(E['h-tube'], { width: px(bs), height: px(run) });
    }
    E['h-meter'].dataset.ticks = '';
    this.updateHud();
    this.placeWatch();
  }
  /** The relic chips' tooltips: on a tap, and with a mouse on hover (as on the Wildwood screens). The chips never
   *  take the focus, so the keys still aim and shoot. */
  private tip: HTMLElement | null = null;
  private tipFor: HTMLElement | null = null;
  private hideTip = () => { this.tip?.remove(); this.tip = this.tipFor = null; };
  private wireRelics() {
    const rl = this.els['h-relics'];
    if (!rl) return;
    const hover = matchMedia('(hover: hover) and (pointer: fine)');
    const show = (el: HTMLElement) => {
      this.hideTip();
      const t = document.createElement('div');
      t.className = `chip-tip ${el.dataset.tip ?? ''}`;
      t.setAttribute('role', 'tooltip');
      t.innerHTML = `<div class="ct-head"><span class="ct-glyph">${esc(el.textContent ?? '')}</span><b>${esc(el.dataset.name ?? '')}</b><span class="ware-rar">${esc(el.dataset.label ?? '')}</span></div><p>${esc(el.dataset.desc ?? '')}</p>`;
      this.hud.appendChild(t);
      const r = el.getBoundingClientRect(), tw = t.offsetWidth, th = t.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
      const below = r.top - th - 12 < 8;
      t.classList.toggle('below', below);
      Object.assign(t.style, { left: `${Math.round(left)}px`, top: `${Math.round(below ? r.bottom + 12 : r.top - th - 12)}px` });
      t.style.setProperty('--ax', `${Math.round(r.left + r.width / 2 - left)}px`);
      this.tip = t; this.tipFor = el;
    };
    rl.querySelectorAll<HTMLElement>('.relic').forEach((el) => {
      el.tabIndex = -1;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
      el.addEventListener('click', (e) => { e.stopPropagation(); if (this.tipFor === el && !hover.matches) this.hideTip(); else show(el); });
      el.addEventListener('mouseenter', () => { if (hover.matches) show(el); });
      el.addEventListener('mouseleave', () => { if (hover.matches && this.tipFor === el) this.hideTip(); });
    });
  }
  /** The duel bar (the players' badges) stays off the field, where it would hide the aim line: one row above the
   *  score plate, stacked when the row does not fit, and clamped to the screen. */
  private duelHtml = '';
  private placeDuelBar() {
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
  }
  static readonly TUBE_LAND_MIN = 8;
  private tubeCap = 12;
  static readonly TUBE_PORT = 6;

  private updateHud() {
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
    const bs = Math.max(8, 0.36 * s);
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
  }

  private checkChallenge() {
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
      this.feverBanner('CHALLENGE COMPLETE!', 'clear');
      this.flash(0.4);
    }
  }

  // ---------------- input ----------------
  private onMove = (e: PointerEvent) => {
    if (this.paused || this.watching) return;
    if (e.pointerType !== 'mouse' && !this.pointerDown) return;
    const w = this.r.screenToWorld(e.clientX, e.clientY);
    this.game.aimAt(w.x, w.y);
  };
  private onDown = (e: PointerEvent) => {
    this.hideTip();
    if (this.paused || this.watching || (e.target as HTMLElement).closest('button')) return;
    if (this.flipping()) { this.game.setFlip(true); this.flipPointer = true; return; }
    this.pointerDown = true;
    this.downPos = { x: e.clientX, y: e.clientY };
    audio.unlock();
    const w = this.r.screenToWorld(e.clientX, e.clientY);
    if (e.pointerType !== 'mouse') this.game.aimAt(w.x, w.y);
  };
  private onUp = (e: PointerEvent) => {
    if (this.flipPointer) { this.flipPointer = false; if (!this.flipKey) this.game.setFlip(false); }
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
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (this.flipping()) { this.flipKey = true; this.game.setFlip(true); } else if (!e.repeat) this.tryShoot();
      }
    } else {
      this.keys.delete(e.key);
      if ((e.key === ' ' || e.key === 'Enter') && this.flipKey) { this.flipKey = false; if (!this.flipPointer) this.game.setFlip(false); }
    }
  };
  private flipPointer = false;
  private flipKey = false;
  /** While a ball is in play and the flippers are up, every press swings them. */
  private flipping() {
    const g = this.game;
    return (g.state === 'shot' || g.state === 'fever') && g.flippersOn && g.flipperBodies.length > 0;
  }
  private onResize = () => {
    this.hideTip();
    this.r.resize();
    this.relayout();
    // a folding phone can report its new size in steps: lay out once more when it has settled
    clearTimeout(this.resizeLate);
    this.resizeLate = window.setTimeout(() => { if (this.ended) return; this.r.resize(); this.relayout(); }, 350);
  };
  private resizeLate = 0;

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
    if (this.paused || this.watching || !this.game.canShoot) return;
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
    if (peg.kind !== 'purple') this.popup(`${pts}`, peg.x, peg.y + 0.45, peg.kind === 'orange' ? '#ffb070' : peg.kind === 'green' ? '#8aff9a' : peg.kind === 'red' ? '#ff8aa0' : '#a8d0ff');
    if (peg.kind === 'orange') this.r.addShake(0.12);
    this.updateHud();
  }

  private onBossHit(dmg: number, hp: number, x: number, y: number, pts: number, i = 0) {
    const B = this.game.bosses[i] ?? this.game.boss!;
    const col = `rgb(${B.def.color.map((c) => Math.round(c * 255)).join(',')})`;
    audio.play(dmg >= 3 ? 'boom' : 'tap', { volume: dmg >= 3 ? 0.6 : 0.55, rate: 0.6 + Math.random() * 0.1, minGap: 0.04 });
    audio.play('gem', { volume: 0.3, rate: 0.7 + (1 - hp / B.max) * 0.6, minGap: 0.05 });
    this.r.emit(x, y, 16 + dmg * 6, col, { speed: 4 + dmg, life: 0.7, size: 0.28, grav: 2, shape: 1 });
    this.r.addShake(0.15 + dmg * 0.08);
    this.popup(`-${dmg}`, B.peg.x + B.def.r + 0.5, B.peg.y + (Math.random() - 0.5) * 0.6, '#ff8a7a', dmg >= 3);
    this.bossHpTag(i, hp, B.max);
    if (pts) this.popup(`+${pts.toLocaleString()}`, x, y + 0.6, '#ffd0a0');
    if (hp <= 0) {
      // the last boss standing: the big banner; one of two: a word that the other one is still there
      if (this.game.bossHp <= 0) this.feverBanner(`${B.def.name.replace(/^The /, '').toUpperCase()} FALLS!`, 'clear');
      else this.banner(`${esc(B.def.name)} falls!`, `${esc(this.game.boss!.def.name)} still stands`, true, 'rage');
      this.r.firework(B.peg.x, B.peg.y);
      this.r.shockwave(B.peg.x, B.peg.y, 3);
    }
    this.updateHud();
  }

  /** A boss's name and hit points, shown for 3 s just above it after a hit (it follows the boss as it moves);
   *  every further hit restarts the 3 s. */
  private hpTags: { el: HTMLElement; i: number; until: number }[] = [];
  static readonly HP_TAG_MS = 3000;
  private bossHpTag(i: number, hp: number, max: number) {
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
    t.until = performance.now() + GameView.HP_TAG_MS;
    this.placeHpTags();
  }
  private placeHpTags() {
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
  }

  private onSpecial(kind: 'gold' | 'bomb' | 'portal', x: number, y: number, x2?: number, y2?: number) {
    if (kind === 'bomb') {
      audio.play('boom', { volume: 0.75 });
      this.r.shockwave(x, y, 1.6);
      this.r.addShake(0.6);
      this.r.emit(x, y, 70, '#ffb050', { speed: 8, life: 0.7, size: 0.32, grav: 0, drag: 3 });
      this.r.emit(x, y, 26, '#5a4a4a', { speed: 5, life: 1, size: 0.4, grav: 6, shape: 0 });
    } else if (kind === 'gold') {
      audio.play('gem', { volume: 0.6, rate: 1.4 });
      this.r.emit(x, y, 30, '#ffd76a', { speed: 4, life: 0.9, size: 0.24, grav: 3, shape: 1 });
    } else {
      audio.play('swell', { volume: 0.4, rate: 1.6 });
      audio.play('magic', { volume: 0.4, rate: 1.3 });
      this.r.emit(x, y, 30, '#ff7ae8', { speed: 3, life: 0.6, size: 0.26, grav: 0, shape: 1 });
      if (x2 !== undefined && y2 !== undefined) this.r.emit(x2, y2, 30, '#ff7ae8', { speed: 4, life: 0.6, size: 0.26, grav: 0, shape: 1 });
    }
  }

  /** Orange Rush / Whirlwind: a banner, the bonus over the peg and a burst of sparkles. */
  private onStyleShot(name: string, pts: number, x: number, y: number) {
    const whirl = /Whirl|Tornado|Hurricane/.test(name);
    // its own slot above the centre banners (multiplier, fever); a newer style shot replaces it
    this.fx.querySelector('.banner.style')?.remove();
    const el = document.createElement('div');
    el.className = 'banner rainbow style';
    el.innerHTML = `${name}!<small>+${pts.toLocaleString('en-US')} style</small>`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 2600);
    this.popup(`+${pts.toLocaleString('en-US')}`, x, y + 0.9, whirl ? '#9ff7ff' : '#ffb35c', true);
    this.r.emit(x, y, 40, whirl ? '#bff8ff' : '#ffc070', { speed: 6, life: 0.8, size: 0.26, grav: 1, shape: 1 });
    audio.play('gem', { volume: 0.7, rate: whirl ? 1.25 : 1.05 });
    this.updateHud();
  }

  private onPegRemoved(peg: Peg) {
    if (peg.kind === 'boss') return; // a fallen boss of a twin map: its own burst came with the last hit
    const c = PEG_COLORS[peg.kind];
    this.r.emit(peg.x, peg.y, 10, c, { speed: 3.5, life: 0.7, size: 0.26, grav: 5 });
    audio.play('pop', { volume: 0.22, rate: 0.95 + Math.random() * 0.1, minGap: 0.035 });
  }

  private onPower(id: string, x: number, y: number) {
    const col = this.game.hero.color;
    // the very first time a hero's power goes off (Hero Trail), the game stops for a moment and
    // explains it; otherwise the green peg sends a spark to the hero, who then answers with the power
    if (id === this.game.hero.power && this.cb.powerIntro?.(this.game.hero.id)) this.powerIntro(id, x, y, col);
    else this.powerSpark(x, y, col);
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
      case 'starfall':
        audio.play('magic', { volume: 0.7, rate: 0.9 });
        for (let k = 0; k < 5; k++) setTimeout(() => audio.play('gem', { volume: 0.45, rate: 1.1 + k * 0.12 }), 180 * (k + 1));
        break;
      case 'arrow':
        audio.play('fire', { volume: 0.4, rate: 1.6 });
        audio.play('tap', { volume: 0.6, rate: 1.4 });
        break;
      case 'shadowstep':
        audio.play('swell', { volume: 0.4, rate: 1.4 });
        audio.play('magic', { volume: 0.5, rate: 0.7 });
        // the ball sinks into a rift at the bottom and drops out of one at the top (see Game: Shadow Step)
        this.r.shadowStep(x, 0.45, Math.max(1, Math.min(FIELD_W - 1, x)), FIELD_H - 2.2);
        break;
      default:
        audio.play('spell', { volume: 0.6 });
    }
    this.updateHud();
  }

  /** A glowing spark flies from the green peg to the hero portrait; the portrait flares when it arrives. */
  private powerSpark(x: number, y: number, col: string) {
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
  }

  /**
   * First power of this hero for this profile: the game pauses on the spot and a card shows
   * green peg → hero → power; "Got it" carries on (the spark then flies to the portrait).
   */
  private powerIntro(id: string, x: number, y: number, col: string) {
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
  }

  private onFever(peg: Peg) {
    // Extreme Fever: the choir bursts into "Freude, schöner Götterfunken".
    audio.play('gong', { volume: 0.6 });
    audio.playMusic('ode', 250);
    this.feverBanner('EXTREME FEVER!');
    if (this.game.boss && this.game.boss.hp <= 0) this.cb.bossDown?.();
    this.r.setFever(true, !this.game.duel || this.game.coop); // a duel has no fever bowls (co-op does)
    this.r.shockwave(peg.x, peg.y, 2);
    this.r.addShake(0.9);
    this.r.firework(peg.x, peg.y);
    this.r.emit(peg.x, peg.y, 120, '#ffffff', { speed: 10, life: 1.2, shape: 1, grav: 0, drag: 2 });
    this.bowlLabels.forEach((b) => b.remove());
    this.bowlLabels = [];
  }

  private onFeverBowl(pts: number, bowl: number) {
    // the jackpot moment: flash, shockwave, gold fountain, rockets out of the bowl, a giant score
    audio.play('bowl', { volume: 0.9 });
    audio.play('gem', { volume: 0.6, rate: 0.7 });
    this.r.feverBowlHit(bowl);
    this.updateHud();
    const x = (bowl + 0.5) * (FIELD_W / 5);
    const big = pts >= 100000;
    this.r.shockwave(x, 0.6, big ? 2.2 : 1.5);
    this.r.addShake(big ? 1.1 : 0.7);
    this.flash(big ? 0.85 : 0.55);
    this.jackpot(`+${pts.toLocaleString()}`, x, big);
    for (let i = 0; i < 5; i++) this.r.emit(x, 0.6, 34, ['#ffd84a', '#ff5a5a', '#5affb0', '#5ab0ff', '#d75aff'][i], { speed: 11, life: 1.6, dir: Math.PI / 2, spread: 0.9, shape: 1, grav: 7 });
    this.r.emit(x, 0.6, 70, '#ffe28a', { speed: 13, life: 2.2, dir: Math.PI / 2, spread: 0.5, size: 0.22, grav: 9, drag: 0.6, shape: 0 });
    for (let i = 0; i < (big ? 5 : 3); i++) setTimeout(() => this.launchRocket(x + (Math.random() - 0.5) * 2), 120 + i * 180);
  }

  private launchRocket(x: number, y = 0.6) {
    const hues = ['#ffd84a', '#ff7a5a', '#7affc0', '#7ab8ff', '#e07aff'];
    this.rockets.push({ x, y, vx: (Math.random() - 0.5) * 3.5, vy: 10.5 + Math.random() * 3, t: 0, fuse: 0.75 + Math.random() * 0.35, c: hues[Math.floor(Math.random() * hues.length)] });
    audio.play('spring', { volume: 0.18, rate: 1.6 + Math.random() * 0.4, minGap: 0.04 });
  }

  private stepRockets(dt: number) {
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
  }

  private duelShot: { turn: number; score: number } | null = null;
  /** Duel: the points of the shot that just ended fly up from the shooter's own entry in the duel bar. */
  private duelGain() {
    const s = this.duelShot, g = this.game;
    this.duelShot = null;
    if (!s || !g.duel) return;
    const gain = g.duelSides[s.turn].score - s.score;
    const chip = this.els['h-duel']?.children[s.turn] as HTMLElement | undefined;
    if (gain <= 0 || !chip) return;
    const r = chip.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'duel-gain';
    el.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top}px;--pc:${DUEL_COLORS[s.turn]}`;
    el.innerHTML = `<b>${esc(this.duel!.names[s.turn])}</b> +${gain.toLocaleString()}`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }

  /** Duel: the other player steps up to the cannon. */
  private announceTurn() {
    const d = this.duel!, t = this.game.duel!.turn;
    this.duelTurn = t;
    this.aimBalls = this.game.ballsLeft;
    this.lastMult = this.game.multiplier; // each player has their own multiplier: no "x3!" fanfare on a switch
    const who = d.online ? (t === d.online.me ? 'Your turn' : `${esc(d.names[t])}'s turn`) : `${esc(d.names[t])}'s turn`;
    // whose turn it is matters most: a centre banner still showing (e.g. Free Ball) makes way
    this.fx.querySelectorAll('.banner:not(.rage):not(.style)').forEach((e) => e.remove());
    this.banner(who, `${esc(this.game.hero.name)} · ${this.game.ballsLeft} ball${this.game.ballsLeft === 1 ? '' : 's'} left`);
    audio.play('gem', { volume: 0.5, rate: 1.3 });
    const hb = this.els['h-hero'];
    hb.classList.remove('glow'); void hb.offsetWidth; hb.classList.add('glow');
  }

  private onWon() {
    this.updateHud();
    this.fireworksLeft = 22;
    this.fireworkT = 0.5;
    const nb = this.game.ballBonusLeft;
    this.bonusT = 1.6;
    this.bonusN = 0;
    this.winTimer = Math.max(6.2, 1.6 + nb * 0.3 + 2.4) + (this.game.stats.perfect ? 2.4 : 0) + (this.game.stats.sharpshooter ? 2.4 : 0);
    audio.play('win', { volume: 0.35 });
    if (this.game.targetMet) {
      // a Wildwood level ends as soon as its target is reached
      this.winTimer = 3.2;
      this.feverBanner('TARGET REACHED!', 'clear');
      this.flash(0.4);
    }
    const aced = this.game.pegs.every((p) => p.removed || p.lit);
    if (this.game.feverBowlHit >= 0) setTimeout(() => { if (!this.ended && !this.challengeDone) this.feverBanner('LEVEL CLEAR!', 'clear'); }, 1300);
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
    const B = this.game.boss;
    if (B) this.banner(`${esc(this.game.bosses.filter((b) => b.hp > 0).map((b) => b.def.name).join(' & '))} ${this.game.bosses.filter((b) => b.hp > 0).length > 1 ? 'survive' : 'survives'}`, `${this.game.bossHp} of ${this.game.bossMax} hit points left`);
    else if (this.duel) this.banner('Round Over', 'Both players are out of balls');
    else if (this.game.mods.target) this.banner(this.game.orangeLeft ? 'Out of Balls' : 'Target Missed', `${(this.game.mods.target - this.game.teamScore).toLocaleString()} points short of the target`);
    else this.banner('Out of Balls', `${this.game.orangeLeft} orange pegs remained`);
    setTimeout(() => this.finish(false), 2300);
  }

  /** End the level right now (online co-op: the boss is down and the other device dropped out mid-celebration). */
  endNow(won: boolean) {
    this.finish(won);
  }

  private finish(won: boolean) {
    if (this.ended) return;
    this.ended = true;
    const g = this.game;
    if (!this.endless && !this.extra.carry) while (g.takeBallBonus() > 0) { /* cash in whatever the tally did not get to */ }
    this.tally?.remove();
    if (this.challenge) this.checkChallenge();
    this.cb.onEnd({
      won, score: g.score, aced: g.aced && won, stats: g.stats, level: this.level.id, hero: this.heroId, balls: g.ballsLeft,
      challenge: this.challenge ? { id: this.challenge.id, done: this.challengeDone } : undefined,
      duel: this.duel ? g.duelSides.map((d) => ({ ...d, stats: { ...d.stats } })) : undefined,
      coins: g.coins, targetMet: g.targetMet,
      boss: g.boss ? { hp: g.bossHp, max: g.bossMax, name: g.bossName } : undefined,
    });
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

  banner(text: string, sub = '', rainbow = false, cls = '') {
    // boss news (rage, a boss falls, a red peg's mod): on a plate, long enough to read, one after the other
    if (cls.split(' ').includes('rage')) {
      const now = performance.now(), at = Math.max(now, this.plateUntil);
      this.plateUntil = at + GameView.PLATE_MS;
      setTimeout(() => {
        if (this.ended) return;
        const el = document.createElement('div');
        el.className = `banner plate ${cls}`;
        el.innerHTML = `<span>${text}</span>${sub ? `<small>${sub}</small>` : ''}`;
        this.fx.appendChild(el);
        setTimeout(() => el.remove(), GameView.PLATE_MS);
      }, at - now);
      return;
    }
    const el = document.createElement('div');
    el.className = `banner${rainbow ? ' rainbow' : ''}${cls ? ` ${cls}` : ''}`;
    el.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), rainbow ? 3000 : 2200);
  }
  /** how long a boss news plate stays (ms), and when the last queued one is gone */
  static readonly PLATE_MS = 3000;
  private plateUntil = 0;

  /** One remaining ball flies from the tube into the ball-bonus tally: +10,000 each. */
  private cashBall() {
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
  }

  /** Animated coin toss for a shot that touched nothing; the outcome was already decided by the game. */
  private coinFlip(win: boolean, clover = false) {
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
  }

  /** Ornate ribbon banner with light rays (fever start / level clear). */
  feverBanner(text: string, kind: 'fever' | 'clear' = 'fever') {
    const el = document.createElement('div');
    el.className = `fbanner ${kind}`;
    const sparks = Array.from({ length: 14 }, (_, i) => `<i class="sp" style="--a:${(i / 14) * 360}deg;--d:${0.2 + Math.random() * 0.5}s;--r:${0.8 + Math.random() * 0.5}"></i>`).join('');
    el.innerHTML = `<i class="rays"></i>${sparks}<div class="plate"><span data-t="${text}">${text}</span><i class="shine"></i></div>`;
    el.style.setProperty('--w', `${Math.min(window.innerWidth * 0.94, this.r.fieldRect.w * 0.95)}px`);
    el.style.top = `${this.r.fieldRect.y + this.r.fieldRect.h * 0.32}px`;
    el.style.setProperty('--fs', String(Math.min(1, 14 / text.length)));
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  private aimBalls = -1;
  /** Big animated "3 BALLS LEFT" at the top of the playfield. */
  ballsWarn(n: number) {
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
  }

  /** Red peg mod: a chip under the boss bar shows the mod won (for the next shot) and the one in force. */
  private modKey = '';
  private modChip() {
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
  }

  /** A red peg's mod takes effect for this turn. */
  private onModStart(m: RedMod) {
    const M = redMod(m);
    audio.play(M.good ? 'magic' : 'out', { volume: 0.5, rate: 1.2 });
    // after the turn banner (whose turn it is comes first)
    // after the turn banner (whose turn it is comes first), and after a boss's rage
    const wait = this.duel ? 900 : 0; // a boss's rage plate shows first: the plates queue up
    setTimeout(() => { if (!this.ended) this.banner(M.name, M.desc, false, `rage mod${M.good ? '' : ' bad'}`); }, wait);
    if (m === 'bloom' || m === 'shuffle') for (const p of this.game.pegs) if (p.kind === 'orange' && !p.lit && !p.removed) this.r.emit(p.x, p.y, 6, '#ffb070', { speed: 2, life: 0.6, size: 0.2, grav: 0, shape: 1 });
    this.updateHud();
  }

  /** Red peg: a ruby wheel of mods spins in over the field. */
  private redWheel(index: number, x: number, y: number) {
    // this fight's mods; each slice is as wide as its chance: the good ones share two thirds of the wheel
    const pool = this.game.redPool.map(redMod), nGood = pool.filter((m) => m.good).length;
    this.wheel(pool.map((m) => m.short), pool.map((m, k) => m.good ? ['#3fbf6a', '#2f9a58', '#5ad07a', '#28864c'][k % 4] : ['#d8344a', '#a8203a'][k % 2]),
      index, pool[index].name, 'Red Peg', 'red', pool.map((m) => m.good ? this.game.redGood / nGood : (1 - this.game.redGood) / (pool.length - nGood)));
    this.r.emit(x, y, 30, '#ff3a5a', { speed: 5, life: 0.8, shape: 1 });
  }

  /** Lucky Spin: a wheel of fortune spins in over the field and stops on the outcome. */
  private luckyWheel(index: number, x: number, y: number) {
    const COLS = ['#ff6a5a', '#ffd45a', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a', '#5affd0', '#ff7ab8', '#b8e86a', '#6ab0ff'];
    const SHORT: Record<string, string> = { twinspark: 'Twin Spark', rumble: 'Rumble', starfall: 'Starfall', farsight: 'Far Sight', arrow: 'Arrow', emberball: 'Emberball', vinechain: 'Vines', flippers: 'Flippers', freeball: 'Free Ball', jackpot: '25K!' };
    const label = (o: string) => o === 'freeball' ? 'Free Ball!' : o === 'jackpot' ? 'Jackpot!' : powerName(o as never);
    this.wheel(LUCKY_WHEEL.map((o) => SHORT[o] ?? o), LUCKY_WHEEL.map((_, k) => COLS[k % COLS.length]), index, label(LUCKY_WHEEL[index]), 'Lucky Spin', '');
    this.r.emit(x, y, 30, '#ffd45a', { speed: 5, life: 0.8, shape: 1 });
  }

  /** A wheel of fortune spins in over the field and stops on slice `index`. */
  private wheel(names: string[], cols: string[], index: number, result: string, title: string, cls: string, weights?: number[]) {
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
  }

  private flash(a: number) {
    const el = document.createElement('div');
    el.className = 'flash';
    el.style.setProperty('--a', String(a));
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 700);
  }

  private jackpot(text: string, wx: number, big: boolean, endY?: number) {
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
  }

  // ---------------- loop ----------------
  update(dt: number) {
    if (!this.running) return;
    const g = this.game;
    const online = this.duel?.online;
    if (!this.paused || online) {
      // keyboard aim
      const fine = this.keys.has('Shift') ? 0.15 : 1;
      if (!this.paused && !this.watching) {
        if (this.keys.has('ArrowLeft') || this.keys.has('a')) g.nudgeAim(dt * 0.9 * fine);
        if (this.keys.has('ArrowRight') || this.keys.has('d')) g.nudgeAim(-dt * 0.9 * fine);
      }
      const rp = this.extra.replay;
      const gdt = rp ? dt * rp.speed : dt;
      g.update(gdt);
      this.modChip();
      if (this.hpTags.length) this.placeHpTags();
      online?.link.frame(dt);
      (rp ?? this.extra.record)?.frame(gdt);
      if (rp) {
        const fill = this.els['h-rpfill'];
        if (fill) fill.style.width = `${Math.min(100, (rp.time / Math.max(1, rp.duration)) * 100)}%`;
        // a replay that stopped short of the end of the level (a challenge met, the player quit) closes by itself
        if (rp.over && g.state === 'aim' && !this.ended) { this.replayIdle += dt; if (this.replayIdle > 1.5) this.finish(false); }
      }
      // back at the cannon with only three balls to go: a big warning at the top of the field
      if (g.state === 'aim' && g.ballsLeft !== this.aimBalls) {
        if (this.aimBalls > 3 && g.ballsLeft === 3 && !this.ended && !this.challengeDone && !this.duel) this.ballsWarn(3);
        this.aimBalls = g.ballsLeft;
      }
      if (g.state === 'won' && !this.ended) {
        this.winTimer -= dt;
        this.fireworkT -= dt;
        if (this.fireworksLeft > 0 && this.fireworkT <= 0) {
          this.fireworksLeft--;
          this.fireworkT = 0.22;
          if (this.game.feverBowlHit >= 0 && this.fireworksLeft % 2 === 0) this.launchRocket((Math.floor(Math.random() * 5) + 0.5) * (FIELD_W / 5));
          else {
            this.r.firework(2 + Math.random() * (FIELD_W - 4), 7 + Math.random() * 7);
            audio.play(Math.random() < 0.5 ? 'firework1' : 'firework2', { volume: 0.45, rate: 0.9 + Math.random() * 0.3, minGap: 0.05 });
          }
        }
        if (g.ballBonusLeft > 0) {
          this.bonusT -= dt;
          if (this.bonusT <= 0) { this.bonusT = 0.3; this.cashBall(); }
        }
        if (this.winTimer <= 0) this.finish(true);
      }
      // a challenge met mid-level ends the run once the current shot has played out
      if (this.challengeDone && !this.ended && g.state !== 'won' && g.state !== 'lost') {
        this.challengeEndT -= dt;
        if (this.challengeEndT <= 0 && g.state === 'aim') this.finish(false);
      }
    }
    // bowl labels follow camera
    for (const el of this.bowlLabels) {
      const p = this.r.worldToScreen((el as any)._wx, 0.62);
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.fontSize = `${Math.max(12, this.r.fieldRect.scale * this.r.camZoom * ((el as any)._big ? 0.78 : 0.56))}px`;
    }
    if (this.rockets.length && (!this.paused || this.online)) this.stepRockets(dt);
    if (g.state !== 'aim') this.updateHudLight();
    if (this.challenge && !this.ended && ++this.chalTick % 10 === 0) this.checkChallenge();
    if (g.state === 'aim' && this.els['h-fire']?.classList.contains('flip')) { this.els['h-fire'].classList.remove('flip'); this.els['h-fire'].textContent = 'FIRE'; }
    const extended = g.chargePower === 'farsight' && g.powerCharges > 0;
    const showGuide = g.state === 'aim' && (this.settings.aimGuide || extended) && !this.watching && !g.fogged;
    this.r.render(dt, { aiming: showGuide, guide: showGuide ? g.trajectory(extended) : [], guideExtended: extended });
  }

  /** Flip gauge: on the bottom rail while the flippers are up (or charged for the next shot),
   *  one paddle per flip left; a used one flashes and goes dark. */
  private flipsShown = -1;
  private updateFlips(used = false) {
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
  }

  private replayIdle = 0;
  private hudTick = 0;
  private updateHudLight() {
    this.updateFlips();
    if (++this.hudTick % 6 === 0) this.updateHud();
    const fire = this.els['h-fire'];
    if (fire) {
      const flip = this.flipping();
      const label = flip ? `FLIP ${this.game.flipsLeft}` : 'FIRE';
      if (fire.classList.contains('flip') !== flip || fire.textContent !== label) { fire.classList.toggle('flip', flip); fire.textContent = label; }
      fire.classList.toggle('spent', flip && this.game.flipsLeft <= 0);
    }
  }

  destroy() {
    this.running = false;
    this.hideTip();
    this.r.topExtra = { port: 0, land: 0 };
    const c = this.r.renderer.domElement;
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('resize', this.onResize);
    clearTimeout(this.resizeLate);
    this.hud.innerHTML = '';
    this.hud.classList.add('hidden');
    this.fx.innerHTML = '';
    audio.setMusicRate(1);
    audio.setDuck(1);
  }
}

export { CANNON, FIELD_H, THREE };
