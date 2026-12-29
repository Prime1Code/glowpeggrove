import type { TrailId } from './render/trailfx';
import * as THREE from 'three';
import { Game } from './game/Game';
import { CANNON, redMod, type GameEvents, type Peg, type DuelSide, type RedMod, type SideCurse } from './game/rules';
import { Renderer } from './render/Renderer';
import { HERO_THEMES } from './music';
import { PEG_COLORS } from './render/materials';
import { FIELD_H, FIELD_W, type LevelDef } from './levels';
import { audio } from './audio';
import type { LevelSnapshot, Settings } from './storage';
import { type Challenge } from './progress';
import type { OnlineDuel } from './net/online';
import type { Mods } from './game/mods';
import type { LevelPayout, LevelRewards } from './game/rewards';
import type { ReplayPlayer, ReplayRecorder } from './replay';
import { hudMethods } from './gamehud';
import { fxMethods } from './gamefx';
import { addMethods } from './methods';
import { RivalTurn, type RivalSeat } from './rivalturn';
import { esc, DUEL_BALLS, DUEL_COLORS } from './viewshared';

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
  /** Wildwood Run: the player's rewards to settle after the level (see LevelRewards); co-op: each side's */
  rewards?: LevelPayout;
  sideRewards?: LevelPayout[];
  /** a boss level: hit points left */
  boss?: { hp: number; max: number; name: string };
}

const payout = (r: LevelRewards, stats: Game['stats']): LevelPayout => ({ trickCoins: r.trickCoins(), cleared: r.cleared(stats) });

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
  /** online duel: the link to the other device, this device's side and the round's shared seed; `trail` the ball trail
   *  the other player wears (their balls show it, this player's own balls the trail chosen here) */
  online?: { link: OnlineDuel; me: number; seed: number; trail?: () => TrailId };
  /** co-op: both players fight one boss together, with this many balls each (Wildwood co-op: each their own number
   *  of balls and their own rule changes) */
  coop?: { balls: number | [number, number]; mods?: [Partial<Mods>, Partial<Mods>]; curses?: [SideCurse, SideCurse] };
  /** one side is played by the computer */
  rival?: RivalSeat;
  /** a duel with each side's own number of balls and rule changes (a rival on the Wildwood trail) */
  own?: { balls: [number, number]; mods?: [Partial<Mods>, Partial<Mods>]; curses?: [SideCurse, SideCurse] };
  /** a house rule: this many seconds per shot (the ball leaves by itself when they are over) */
  timer?: number;
  /** said when the round begins, instead of the hero's name (a house rule) */
  note?: string;
  /** a wheel spins before the round begins: its slices and where it stops */
  wheel?: { names: string[]; index: number; result: string; title: string };
}
/** seconds the wheel before a round takes */
const WHEEL_TIME = 3.4;

/** Endless mode: this level is one wave of a longer run. */
export interface EndlessRun {
  wave: number;
  score: number;
  balls: number;
}

interface GameViewCallbacks {
  onEnd(result: GameResult): void;
  onPause(): void;
  /** the hero badge was tapped: explain the active hero's power */
  onHeroInfo(): void;
  onCheckpoint(snap: LevelSnapshot): void;
  /** a hero's power goes off: true when the game should explain it now (Hero Trail only, once per profile and hero) */
  powerIntro?(heroId: string): boolean;
  /** a replay: leave it */
  onReplayExit?(): void;
  /** a boss level: the boss fell (the Grand Finale starts) */
  bossDown?(): void;
}


export class GameView {
  game: Game;
  hud = document.getElementById('hud')!;
  fx = document.getElementById('fx')!;
  els: Record<string, HTMLElement> = {};
  private running = true;
  paused = false;
  lastMult = 1;
  /** online duel: how often this device's replay had to be corrected (0 when both devices compute alike) */
  resyncs = 0;
  /** the level is over (the results screen takes over) */
  ended = false;
  /** Duel: whose turn the HUD last showed */
  private duelTurn = 0;
  /** the computer's turns (null: nobody is played by the computer) */
  cpu: RivalTurn | null = null;
  /** seconds until the round begins (the wheel before it still spins) */
  private hold = 0;
  /** the shot timer: seconds left, and the shot they belong to */
  private clock = 0;
  private clockShot = -1;
  private keys = new Set<string>();
  private pointerDown = false;
  private bowlLabels: HTMLElement[] = [];
  private winTimer = 0;
  /** score popups on the screen: middle, half width, height, since when (ms) and for how long */
  popups: { x: number; y: number; half: number; h: number; big: boolean; born: number; ms: number }[] = [];
  private fireworksLeft = 0;
  private fireworkT = 0;
  private bonusT = 0;
  bonusN = 0;
  tally: HTMLElement | null = null;
  rockets: { x: number; y: number; vx: number; vy: number; t: number; fuse: number; c: string }[] = [];
  private lastCheckpoint: LevelSnapshot | null = null;
  challengeDone = false;
  challengeEndT = 0;
  private chalTick = 0;

  constructor(readonly r: Renderer, readonly level: LevelDef, private heroId: string, private settings: Settings, readonly cb: GameViewCallbacks, snapshot?: LevelSnapshot, readonly challenge?: Challenge, readonly endless?: EndlessRun, readonly duel?: DuelSetup, readonly extra: LevelExtras = {}) {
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
        this.freeBallBanner(reason);
        this.r.emit(x, y, 40, '#fff6a0', { speed: 5, life: 1, shape: 1 });
        this.updateHud();
      },
      power: (id, x, y) => this.onPower(id, x, y),
      popup: (text, x, y, color, big) => this.popup(text, x, y, color, big),
      grandFinale: (peg) => this.onFinale(peg),
      finaleBowl: (pts, bowl) => this.onFinaleBowl(pts, bowl),
      trickShot: (name, pts, x, y) => this.onTrickShot(name, pts, x, y),
      coinFlip: (win, clover) => this.coinFlip(win, clover),
      slowMo: (on, x, y) => {
        this.r.setSlowMo(on, x, y);
        audio.setMusicRate(on ? 0.8 : 1);
        if (on) audio.play('swell', { volume: 0.45 });
      },
      turnStart: () => {
        if (this.duel) this.duelGain();
        if (this.duel && this.game.duel && this.game.duel.turn !== this.duelTurn) this.announceTurn();
        if (this.duel?.online || this.cpu) this.updateWatch();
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
      pegsTurned: (list, why) => this.onPegsTurned(list, why),
      acedBonus: (pts) => {
        setTimeout(() => {
          if (this.ended) return;
          this.ribbonBanner('ACED!', 'clear');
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
          this.ribbonBanner(shots === 1 ? 'ONE-BALL WONDER!' : `SHARPSHOOTER · ${shots} BALLS`, 'clear');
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
    if (duel) { this.game.startDuel(duel.heroes, duel.own?.balls ?? duel.coop?.balls ?? DUEL_BALLS, duel.first, duel.own?.mods ?? duel.coop?.mods, duel.own?.curses ?? duel.coop?.curses); this.duelTurn = duel.first; }
    if (duel?.rival && !extra.replay) this.cpu = new RivalTurn(this.game, duel.rival);
    if (duel?.wheel && !extra.replay) this.hold = WHEEL_TIME;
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
    // online each device plays its own music: the theme of its own player's hero, whoever shoots first
    audio.playLevel(HERO_THEMES[duel?.online ? duel.heroes[duel.online.me] : this.game.hero.id]);
    audio.setDuck(1);
    audio.setMusicRate(1);
    this.lastCheckpoint = this.game.snapshot();
    if (!snapshot) this.cb.onCheckpoint(this.lastCheckpoint);
    if (challenge) setTimeout(() => { if (!this.ended) this.banner(challenge.name, challenge.desc); }, 400);
    if (endless) setTimeout(() => { if (!this.ended) this.banner(`Wave ${endless.wave}`, level.name); }, 400);
    const first = duel ? (duel.online && duel.first === duel.online.me) || duel.names[duel.first] === 'You' ? 'You shoot first' : `${esc(duel.names[duel.first])} shoots first` : '';
    const W = this.hold ? duel!.wheel! : null;
    if (W) setTimeout(() => { if (!this.ended) this.wheel(W.names, W.names.map((_, k) => ['#ff6a5a', '#ffd45a', '#7fd8ff', '#9aff6a', '#c88aff', '#ff9a4a', '#5affd0', '#ff7ab8', '#b8e86a', '#6ab0ff'][k % 10]), W.index, W.result, W.title, ''); }, 200);
    if (duel && !duel.coop && !extra.intro) setTimeout(() => { if (!this.ended) this.banner(`Round ${duel.round}`, `${first} · ${esc(duel.note ?? this.game.hero.name)}`); }, 400 + this.hold * 1000);
    const intro = extra.intro ?? (duel?.coop && this.game.boss ? [this.game.bossName, first] as [string, string] : null);
    if (intro) setTimeout(() => { if (!this.ended) this.banner(intro[0], intro[1]); }, 400);
    if (duel?.online || this.cpu) this.updateWatch();
    // pegs that relics and skills turned for this level (Blossom Seed, gold, bomb, ice and portal pegs ...) turn before the
    // player's eyes once the level is up (a fresh level only); Blossom Seed's name pops up over its pegs. A start banner
    // (Wildwood level, co-op, Daily, Endless wave, duel round) covers the field from 0.4 s to about 2.6 s: then the pegs
    // turn only as it fades out, so they are not hidden behind it
    const covered = !!(challenge || endless || (duel && !duel.coop) || intro);
    if (!snapshot && this.game.startTurns.length) this.showTurn(this.game.startTurns, this.game.bloomed ? `Blossom Seed! +${this.game.bloomed} orange` : '', covered ? 2.5 : 0.7);
    // entrance sparkle
    for (const p of this.game.pegs) if (!p.removed && Math.random() < 0.4) r.emit(p.x, p.y, 2, PEG_COLORS[p.kind], { speed: 1, life: 0.8, grav: 0, shape: 1 });
  }

  /** someone else is shooting (online the other player, or the computer), or the round has not begun yet: this player
   *  only watches */
  get watching() {
    return !!this.game.net?.watching || !!this.cpu?.on || this.hold > 0;
  }
  /** online duel: the game keeps running behind the pause menu (the other player is still playing) */
  get online() {
    return !!this.duel?.online;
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

  /** The relic chips' tooltips: on a tap, and with a mouse on hover (as on the Wildwood screens). The chips never
   *  take the focus, so the keys still aim and shoot. */
  tip: HTMLElement | null = null;
  tipFor: HTMLElement | null = null;
  hideTip = () => { this.tip?.remove(); this.tip = this.tipFor = null; };
  /** The duel bar (the players' badges) stays off the field, where it would hide the aim line: one row above the
   *  score plate, stacked when the row does not fit, and clamped to the screen. */
  duelHtml = '';
  tubeCap = 12;
  /** ball size in the tube (px): always the tube's full ball size; balls that do not fit stay hidden */
  tubeBall = 0;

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
        if (this.watching) return;
        if (this.flipping()) { this.flipKey = true; this.game.setFlip(true); } else if (!e.repeat) this.tryShoot();
      }
    } else {
      this.keys.delete(e.key);
      if ((e.key === ' ' || e.key === 'Enter') && this.flipKey) { this.flipKey = false; if (!this.flipPointer) this.game.setFlip(false); }
    }
  };
  flipPointer = false;
  private flipKey = false;
  /** While a ball is in play and the flippers are up, every press swings them. */
  flipping() {
    const g = this.game;
    return (g.state === 'shot' || g.state === 'finale') && g.flippersOn && g.flipperBodies.length > 0;
  }
  /** The page is hidden: what is held down now is let go elsewhere, and this page never hears of it. */
  letGo() {
    this.keys.clear();
    this.pointerDown = false;
    if (this.flipPointer || this.flipKey) { this.flipPointer = this.flipKey = false; this.game.setFlip(false); }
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

  tryShoot() {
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
      if (this.game.bossHp <= 0) this.ribbonBanner(`${B.def.name.replace(/^The /, '').toUpperCase()} FALLS!`, 'clear');
      else this.banner(`${esc(B.def.name)} falls!`, `${esc(this.game.boss!.def.name)} still stands`, true, 'rage');
      this.r.firework(B.peg.x, B.peg.y);
      this.r.shockwave(B.peg.x, B.peg.y, 3);
    }
    this.updateHud();
  }

  /** A boss's name and hit points, shown for 3 s just above it after a hit (it follows the boss as it moves);
   *  every further hit restarts the 3 s. */
  hpTags: { el: HTMLElement; i: number; until: number }[] = [];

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
  private onTrickShot(name: string, pts: number, x: number, y: number) {
    const whirl = /Whirl|Tornado|Hurricane/.test(name);
    // its own slot above the centre banners (multiplier, Grand Finale); a newer trick replaces it
    this.fx.querySelector('.banner.trick')?.remove();
    const el = document.createElement('div');
    el.className = 'banner rainbow trick';
    el.innerHTML = `${name}!<small>+${pts.toLocaleString('en-US')} trick</small>`;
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
        this.r.shockwave(x, y, 1.4 * this.game.mods.rumbleRadius);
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

  private onFinale(peg: Peg) {
    // Grand Finale: the choir bursts into "Freude, schöner Götterfunken".
    audio.play('gong', { volume: 0.6 });
    audio.playMusic('ode', 250);
    this.ribbonBanner('GRAND FINALE!');
    if (this.game.boss && this.game.boss.hp <= 0) this.cb.bossDown?.();
    this.r.setFinale(true, !this.game.duel || this.game.coop); // a duel has no Grand Finale bowls (co-op does)
    this.r.shockwave(peg.x, peg.y, 2);
    this.r.addShake(0.9);
    this.r.firework(peg.x, peg.y);
    this.r.emit(peg.x, peg.y, 120, '#ffffff', { speed: 10, life: 1.2, shape: 1, grav: 0, drag: 2 });
    this.bowlLabels.forEach((b) => b.remove());
    this.bowlLabels = [];
  }

  private onFinaleBowl(pts: number, bowl: number) {
    // the jackpot moment: flash, shockwave, gold fountain, rockets out of the bowl, a giant score
    audio.play('bowl', { volume: 0.9 });
    audio.play('gem', { volume: 0.6, rate: 0.7 });
    this.r.finaleBowlHit(bowl);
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
    const who = t === d.online?.me || d.names[t] === 'You' ? 'Your turn' : `${esc(d.names[t])}'s turn`;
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
      this.ribbonBanner('TARGET REACHED!', 'clear');
      this.flash(0.4);
    }
    const aced = this.game.pegs.every((p) => p.removed || p.lit);
    if (this.game.finaleBowlHit >= 0) setTimeout(() => { if (!this.ended && !this.challengeDone) this.ribbonBanner('LEVEL CLEAR!', 'clear'); }, 1300);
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
    const sides = this.duel ? g.duelSides : null;
    this.cb.onEnd({
      won, score: g.score, aced: g.aced && won, stats: g.stats, level: this.level.id, hero: this.heroId, balls: g.ballsLeft,
      challenge: this.challenge ? { id: this.challenge.id, done: this.challengeDone } : undefined,
      duel: sides ? sides.map((d) => ({ ...d, stats: { ...d.stats } })) : undefined,
      coins: g.coins, targetMet: g.targetMet, rewards: payout(g.rewards, g.stats),
      sideRewards: sides ? g.sideRewards.map((r, i) => payout(r, sides[i].stats)) : undefined,
      boss: g.boss ? { hp: g.bossHp, max: g.bossMax, name: g.bossName } : undefined,
    });
  }

  /** how long a boss news plate stays (ms), and when the last queued one is gone */
  plateUntil = 0;
  /** the free balls of this moment, waiting for their one banner (freeBallBanner) */
  freeBalls: string[] = [];

  private aimBalls = -1;

  /** Red peg mod: a chip under the boss bar shows the mod won (for the next shot) and the one in force. */
  modKey = '';

  /** A red peg's mod takes effect for this turn. */
  private onModStart(m: RedMod) {
    const M = redMod(m);
    audio.play(M.good ? 'magic' : 'out', { volume: 0.5, rate: 1.2 });
    // after the turn banner (whose turn it is comes first)
    // after the turn banner (whose turn it is comes first), and after a boss's rage
    const wait = this.duel ? 900 : 0; // a boss's rage plate shows first: the plates queue up
    setTimeout(() => { if (!this.ended) this.banner(M.name, M.desc, false, `rage mod${M.good ? '' : ' bad'}`); }, wait);
    this.updateHud();
  }

  /** Pegs changed colour at the start of a turn (the red wheel's Orange Bloom and Orange Shuffle, a boss's skill, relics
   *  and skills): they change before the player's eyes; the wheel's two also name themselves over the pegs (a boss's
   *  skill has its own plate). */
  private onPegsTurned(list: { peg: Peg; from: string }[], why: 'wheel' | 'boss' | 'relic') {
    const m = this.game.mod, n = list.filter((x) => x.peg.kind === 'orange' && x.from !== 'orange').length;
    const text = why === 'wheel' && m === 'bloom' ? `Orange Bloom! +${n} orange` : why === 'wheel' && m === 'shuffle' ? 'Orange Shuffle!' : '';
    // after the turn's plates (whose turn it is, a boss's rage)
    this.showTurn(list, text, this.duel || why === 'boss' ? 0.9 : 0.3);
  }

  /** Pegs turning colour: each shows the kind it had until `delay` seconds from now, then for a second swells and opens
   *  in its new colour with a puff of petals; the text pops up over them, with a soft chime. */
  private showTurn(list: { peg: Peg; from: string }[], text: string, delay: number) {
    this.r.turnPegs(list.map((x) => ({ id: x.peg.id, from: x.from })), delay);
    setTimeout(() => {
      if (this.ended) return;
      const ps = list.map((x) => x.peg), x = ps.reduce((a, p) => a + p.x, 0) / ps.length;
      // over the pegs (a shuffle all over the field: in the middle, above them)
      const y = ps.length > 4 ? ps.reduce((a, p) => a + p.y, 0) / ps.length + 1.2 : Math.max(...ps.map((p) => p.y)) + 1.1;
      if (text) this.popup(text, x, y, '#ffb0d8', true);
      audio.play('magic', { volume: 0.35, rate: 1.4, minGap: 0.2 });
    }, delay * 1000);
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
      if (this.hold > 0 && (this.hold -= dt) <= 0) { this.hold = 0; this.updateWatch(); }
      // the computer's turn: it thinks, then its shot can be shown faster
      const cpu = this.cpu, was = cpu?.thinking;
      if (cpu && this.hold <= 0) cpu.frame(dt);
      for (let k = 0, n = cpu?.pace ?? 1; k < n && (!k || cpu!.pace > 1); k++) {
        g.update(gdt);
        if (k) this.extra.record?.frame(gdt);
      }
      if (cpu && was !== cpu.thinking) this.updateWatch();
      if (this.duel?.timer) this.shotClock(dt);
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
          if (this.game.finaleBowlHit >= 0 && this.fireworksLeft % 2 === 0) this.launchRocket((Math.floor(Math.random() * 5) + 0.5) * (FIELD_W / 5));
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
    // watching a replay, the Far Sight path is part of the shot the player saw (the replay moves the aim as recorded);
    // the computer's Far Sight shows where the shot it likes best so far would go;
    // the plain guide is a setting of whoever watches and stays off there, as for any other watched shot
    const showGuide = g.state === 'aim' && !g.fogged && (this.watching ? extended && (!!this.extra.replay || !!this.cpu?.on) : this.settings.aimGuide || extended);
    this.r.render(dt, { aiming: showGuide, guide: showGuide ? g.trajectory(extended) : [], guideExtended: extended });
  }

  /** A house rule: so many seconds per shot. The count waits until the turn banner has gone; at zero the ball leaves. */
  private shotClock(dt: number) {
    const g = this.game, el = this.els['h-timer'], mine = g.state === 'aim' && !this.watching && !this.ended;
    if (mine) {
      if (this.clockShot !== g.shotIndex) { this.clockShot = g.shotIndex; this.clock = this.duel!.timer! + 1.5; }
      const before = Math.ceil(this.clock);
      this.clock -= dt;
      const n = Math.max(0, Math.ceil(this.clock));
      if (n !== before && n > 0 && n <= 3) audio.play('tap', { volume: 0.5, rate: 1.5 });
      if (el) { el.textContent = `⏱ ${Math.min(this.duel!.timer!, n)} s`; el.classList.toggle('bad', n <= 3); }
      if (this.clock <= 0) this.tryShoot();
    }
    if (el) el.hidden = !mine;
  }

  /** Flip gauge: on the bottom rail while the flippers are up (or charged for the next shot),
   *  one paddle per flip left; a used one flashes and goes dark. */
  flipsShown = -1;

  private replayIdle = 0;
  hudTick = 0;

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

// ---- the GameView's methods kept in files of their own ----
// The HUD and the effects on top of the field are objects of methods that work on the GameView as `this` (see
// src/methods.ts). Members those files use are not `private`.
type FxMethods = typeof fxMethods;
type HudMethods = typeof hudMethods;
export interface GameView extends HudMethods, FxMethods {}
addMethods(GameView, hudMethods);
addMethods(GameView, fxMethods);
