// Audio manager: sample-based SFX via Web Audio, streamed music via <audio> elements.
// Music: Kevin MacLeod (incompetech.com, CC-BY 4.0); Grand Finale: Beethoven 9/IV, Horenstein 1956 (public domain). SFX: CC0 (built from VSCO 2 CE samples). See CREDITS.md.

import { cancelFrame, nextFrame } from './background';
import { HERO_THEMES, MUSIC, PLAYLIST, TITLE_MUSIC, type MusicName } from './music';

const NOTES = Array.from({ length: 16 }, (_, i) => `note${String(i).padStart(2, '0')}` as const);
const SFX = [
  ...NOTES, 'tap', 'pop', 'drop', 'swell', 'gong', 'boom', 'fire', 'bowl', 'out',
  'cannon', 'spell', 'gem', 'magic', 'click', 'hover', 'spring', 'firework1', 'firework2',
  'win', 'fail', 'freeball', 'ice', 'flip', 'flipland', 'coin', 'till', 'sink', 'glow',
] as const;
export type SfxName = (typeof SFX)[number];

class AudioManager {
  ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private musicEl: HTMLAudioElement | null = null;
  private musicName: MusicName | null = null;
  private fadeTimer = 0;
  musicVolume = 0.6;
  sfxVolume = 0.8;
  private duck = 1;
  // The Grand Finale ode plays through Web Audio: it starts without a user gesture (mid-shot), which mobile
  // browsers refuse for a fresh <audio> element, but an AudioContext unlocked earlier may play any time.
  private odeBuf: AudioBuffer | null = null;
  private odeSrc: AudioBufferSourceNode | null = null;
  private odeGain: GainNode | null = null;
  // Music runs through Web Audio too: mobile browsers often ignore <audio>.volume, so the slider
  // drives a gain node. `rel` is each element's own gain (fades, ducking) on top of musicVolume.
  private musicGain: GainNode | null = null;
  private elGain = new WeakMap<HTMLAudioElement, GainNode>();
  private rel = new WeakMap<HTMLAudioElement, number>();
  private lastPlay = new Map<string, number>();
  /** last level / menu track started (the Grand Finale ode does not count), so a shuffle never repeats it */
  private lastTrack: MusicName | null = null;
  /** the tracks levels have played since all of them were new, in order (not saved: a reload starts over) */
  private heard = new Set<MusicName>();
  /** what the last level and the coming one belong to (levelOf) */
  private series = '';
  private nextSeries = '';
  /** the hero themes the Hero Trail has begun a level with (not saved) */
  private trailThemes = new Set<MusicName>();
  /** tracks the shuffle leaves out while there are others */
  private spare = new Set<MusicName>();
  private context: 'menu' | 'level' = 'menu';
  /** last title track the menu started, so the menu takes them in turn */
  private lastTitle: MusicName | null = null;
  private base = import.meta.env.BASE_URL;

  /** Must be called from a user gesture (browsers block autoplay). */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.ctx.destination);
      void this.loadAll();
    }
    if (this.musicEl) this.attach(this.musicEl);
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.musicEl && this.musicEl.paused) void this.musicEl.play().catch(() => {});
  }

  private async loadAll() {
    void fetch(`${this.base}audio/music/${MUSIC.ode}.mp3`).then((r) => r.arrayBuffer()).then((a) => this.ctx!.decodeAudioData(a)).then((b) => { this.odeBuf = b; }).catch((e) => console.warn('ode failed', e));
    await Promise.all(
      SFX.map(async (n) => {
        try {
          const res = await fetch(`${this.base}audio/sfx/${n}.mp3`);
          const arr = await res.arrayBuffer();
          const buf = await this.ctx!.decodeAudioData(arr);
          this.buffers.set(n, buf);
        } catch (e) {
          console.warn('sfx failed', n, e);
        }
      }),
    );
  }

  setVolumes(music: number, sfx: number) {
    this.musicVolume = music;
    this.sfxVolume = sfx;
    if (this.sfxGain) this.sfxGain.gain.value = sfx;
    if (this.musicGain) this.musicGain.gain.value = music;
    if (this.musicEl) this.setGain(this.musicEl, this.rel.get(this.musicEl) ?? 1);
  }

  /** Route a music element through the music gain node (once the AudioContext exists). */
  private attach(el: HTMLAudioElement) {
    if (!this.ctx || !this.musicGain || this.elGain.has(el)) return;
    try {
      const g = this.ctx.createGain();
      this.ctx.createMediaElementSource(el).connect(g).connect(this.musicGain);
      this.elGain.set(el, g);
      el.volume = 1;
      g.gain.value = this.rel.get(el) ?? 0;
    } catch (e) { console.warn('music routing failed', e); }
  }
  /** Set an element's own gain (0..1, before the music volume). */
  private setGain(el: HTMLAudioElement, v: number) {
    this.rel.set(el, v);
    const g = this.elGain.get(el);
    if (g) g.gain.value = v;
    else el.volume = Math.max(0, Math.min(1, this.musicVolume * v));
  }

  /** Play a sound; `delay` (seconds) starts it that much later on the audio clock, which keeps time even when the page
   *  is busy (a timer would fire late). Returns the playing source, so a sound set for later can still be stopped. */
  play(name: SfxName, opts: { rate?: number; volume?: number; detune?: number; minGap?: number; delay?: number } = {}): AudioBufferSourceNode | undefined {
    if (!this.ctx) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const now = this.ctx.currentTime + Math.max(0, opts.delay ?? 0);
    const gap = opts.minGap ?? 0.025;
    if ((this.lastPlay.get(name) ?? -1) > now - gap) return;
    this.lastPlay.set(name, now);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    if (opts.detune) src.detune.value = opts.detune;
    const g = this.ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    src.connect(g).connect(this.sfxGain);
    src.start(now);
    return src;
  }

  /** The opening bars of the Grand Finale's Ode to Joy as a fanfare (a Legendary relic turning face up): `seconds` long,
   *  fading out over its last 40 % (at most 1.5 s), with the music lowered meanwhile. Nothing if the ode is not loaded yet. */
  odeClip(seconds: number, volume = 1): AudioBufferSourceNode | undefined {
    if (!this.ctx || !this.odeBuf || this.odeSrc) return;
    const now = this.ctx.currentTime, src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    const out = Math.min(1.5, seconds * 0.4);
    src.buffer = this.odeBuf;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.08);
    g.gain.setValueAtTime(volume, now + seconds - out);
    g.gain.linearRampToValueAtTime(0, now + seconds);
    src.connect(g).connect(this.sfxGain);
    src.start(now, 0, seconds + 0.05);
    const before = this.duck;
    this.setDuck(0.2);
    src.onended = () => { if (this.duck === 0.2) this.setDuck(before); };
    return src;
  }

  /** Rising chime: the n-th peg hit in a shot plays one step higher. */
  /** Each note is its own recorded sample (C major pentatonic, C4..C7), so nothing is pitched far from where it was played. */
  pegHit(n: number, kind: string) {
    const i = Math.min(n, NOTES.length - 1);
    this.play(NOTES[i], { volume: 0.85, minGap: 0.01 });
    if (kind === 'orange') this.play(NOTES[Math.max(0, i - 5)], { volume: 0.35, minGap: 0.01 }); // octave below
    if (kind === 'purple') this.play('gem', { rate: 1.1, volume: 0.8 });
    if (kind === 'green') this.play('magic', { volume: 0.8 });
  }

  private stopOde(fadeMs = 600) {
    if (!this.odeSrc || !this.ctx || !this.odeGain) return;
    const now = this.ctx.currentTime, g = this.odeGain.gain, src = this.odeSrc;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + fadeMs / 1000);
    src.stop(now + fadeMs / 1000 + 0.05);
    this.odeSrc = null; this.odeGain = null;
  }

  private fadeOutEl(el: HTMLAudioElement, fadeMs: number) {
    const v0 = this.rel.get(el) ?? 1, start = performance.now();
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / fadeMs);
      this.setGain(el, v0 * (1 - t));
      if (t < 1) nextFrame(tick); else { el.pause(); el.src = ''; }
    };
    tick();
  }

  playMusic(name: MusicName, fadeMs = 800) {
    if (name === 'ode' && this.ctx && this.odeBuf) {
      if (this.odeSrc) return;
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      cancelFrame(this.fadeTimer);
      if (this.musicEl) this.fadeOutEl(this.musicEl, fadeMs);
      this.musicEl = null;
      this.musicName = 'ode';
      this.duck = 1;
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = this.odeBuf; src.loop = true;
      const now = this.ctx.currentTime;
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + fadeMs / 1000);
      src.connect(g).connect(this.musicGain ?? this.ctx.destination);
      src.start();
      this.odeSrc = src; this.odeGain = g;
      return;
    }
    this.stopOde();
    if (this.musicName === name && this.musicEl) {
      if (this.musicEl.paused) void this.musicEl.play().catch(() => {});
      return;
    }
    const old = this.musicEl;
    if (name === 'ode') this.duck = 1;
    const el = new Audio(`${this.base}audio/music/${MUSIC[name]}.mp3`);
    // tracks do not loop: when one ends, the menu plays the other title track and a level shuffles
    // the next one in (never the same one twice in a row)
    el.addEventListener('ended', () => { if (this.musicEl === el) { if (this.context === 'menu') this.playTitle(400); else this.shuffle(400); } });
    if (name !== 'ode') { this.lastTrack = name; if (this.context === 'level') { this.heard.delete(name); this.heard.add(name); } }
    this.setGain(el, 0);
    this.attach(el);
    this.musicEl = el;
    this.musicName = name;
    void el.play().catch(() => {});
    const start = performance.now();
    cancelFrame(this.fadeTimer);
    const oldVol = old ? this.rel.get(old) ?? 1 : 0;
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / fadeMs);
      this.setGain(el, this.duck * t);
      if (old) this.setGain(old, oldVol * (1 - t));
      if (t < 1) this.fadeTimer = nextFrame(tick);
      else if (old) { old.pause(); old.src = ''; }
    };
    tick();
  }

  /** A random playlist track that no level has played yet; once all have been played, they all count as new again
   *  (except the last one). Never the track that is playing or was played last. */
  shuffle(fadeMs = 800) {
    const fresh = () => PLAYLIST.filter((n) => !this.heard.has(n) && n !== this.lastTrack && n !== this.musicName);
    let pool = fresh();
    if (!pool.length) { this.heard = new Set([...this.heard].slice(-1)); pool = fresh(); }
    const best = pool.filter((n) => !this.spare.has(n));
    if (best.length) pool = best;
    this.playMusic(pool[Math.floor(Math.random() * pool.length)], fadeMs);
  }
  /** Before a level: what it belongs to, a mode or one run of it (`wild:<seed>`). See playLevel. */
  levelOf(series: string) { this.nextSeries = series; }
  /** Music for a new level. The first level of a mode (or of a Wildwood Run) begins with its hero's theme; on the Hero
   *  Trail every level does whose hero had none there yet. All others begin with a track not played yet (see shuffle). */
  playLevel(theme?: MusicName) {
    this.context = 'level';
    const first = this.nextSeries !== this.series;
    this.series = this.nextSeries;
    const trail = this.series === 'herotrail';
    // on the trail the random tracks are no hero's theme (as long as there are others), so the next hero's is not used up
    this.spare = trail ? new Set(Object.values(HERO_THEMES)) : new Set();
    if (theme && (trail ? !this.trailThemes.has(theme) : first)) {
      if (trail) this.trailThemes.add(theme);
      this.playMusic(theme);
    } else this.shuffle();
  }
  /** Menu music: the title music, unless menu music is already playing. */
  playMenu() {
    if (this.context === 'menu' && this.musicEl && this.musicName !== 'ode') { if (this.musicEl.paused) void this.musicEl.play().catch(() => {}); return; }
    this.context = 'menu';
    this.playTitle();
  }
  /** The next title track in turn; one that just played in a level (both are in the level playlist too) is skipped. */
  private playTitle(fadeMs = 800) {
    const next = TITLE_MUSIC.indexOf(this.lastTitle!) + 1;
    const order = TITLE_MUSIC.map((_, i) => TITLE_MUSIC[(next + i) % TITLE_MUSIC.length]);
    const name = order.find((n) => n !== this.lastTrack) ?? order[0];
    this.lastTitle = name;
    this.playMusic(name, fadeMs);
  }

  stopMusic() {
    this.stopOde(200);
    if (this.musicEl) { this.musicEl.pause(); this.musicEl = null; this.musicName = null; }
  }

  /** Lower music temporarily (e.g. during the Grand Finale). */
  setDuck(v: number) {
    if (this.musicName === 'ode') v = 1;
    this.duck = v;
    if (this.musicEl) this.setGain(this.musicEl, v);
  }

  /** Slow-motion also slows music down a bit for drama. */
  setMusicRate(r: number) {
    if (this.musicEl && this.musicName !== 'ode') {
      (this.musicEl as any).preservesPitch = false;
      this.musicEl.playbackRate = r;
    }
  }
}

export const audio = new AudioManager();
