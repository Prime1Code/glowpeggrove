// Audio manager: sample-based SFX via Web Audio, streamed music via <audio> elements.
// Music: Scott Buckley (scottbuckley.com.au, CC-BY 4.0); fever: Beethoven 9/IV, Horenstein 1956 (public domain). SFX: CC0 (VSCO 2 CE piano/harp/bell-tree samples, OpenGameArt). See CREDITS.md.

const SFX = [
  'ding', 'bell', 'glass', 'cannon', 'firework1', 'firework2', 'explode', 'spell', 'fire', 'gem',
  'coins', 'magic', 'click', 'hover', 'gong', 'plop', 'spring', 'shatter', 'creature', 'whoosh',
  'win', 'fail', 'freeball', 'extreme', 'victory',
] as const;
export type SfxName = (typeof SFX)[number];

export const MUSIC = {
  menu: 'menu',
  meadow: 'meadow',
  fairy: 'fairy',
  ember: 'ember',
  glade: 'glade',
  lagoon: 'lagoon',
  glimmer: 'glimmer',
  ode: 'ode',
} as const;
export type MusicName = keyof typeof MUSIC;

// Major pentatonic-ish ascending scale (semitones) used for the rising peg-hit chime.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];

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
  private lastPlay = new Map<string, number>();
  private base = import.meta.env.BASE_URL;

  /** Must be called from a user gesture (browsers block autoplay). */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);
      void this.loadAll();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.musicEl && this.musicEl.paused) void this.musicEl.play().catch(() => {});
  }

  private async loadAll() {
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
    if (this.musicEl) this.musicEl.volume = Math.min(1, music * this.duck);
  }

  play(name: SfxName, opts: { rate?: number; volume?: number; detune?: number; minGap?: number } = {}) {
    if (!this.ctx) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const now = this.ctx.currentTime;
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
    src.start();
  }

  /** Rising chime: the n-th peg hit in a shot plays one step higher. */
  pegHit(n: number, kind: string) {
    const step = Math.min(29, SCALE[Math.min(n, SCALE.length - 1)] + Math.max(0, n - SCALE.length + 1) * 2);
    const rate = Math.pow(2, (step - 5) / 12);
    this.play('ding', { rate, volume: 0.9, minGap: 0.01 });
    if (kind === 'orange') this.play('bell', { rate: rate * 0.5, volume: 0.25, minGap: 0.01 });
    if (kind === 'purple') this.play('gem', { rate: 1.1, volume: 0.8 });
    if (kind === 'green') this.play('magic', { volume: 0.8 });
  }

  playMusic(name: MusicName, fadeMs = 800) {
    if (this.musicName === name && this.musicEl) {
      if (this.musicEl.paused) void this.musicEl.play().catch(() => {});
      return;
    }
    const old = this.musicEl;
    if (name === 'ode') this.duck = 1;
    const el = new Audio(`${this.base}audio/music/${MUSIC[name]}.mp3`);
    el.loop = true;
    el.volume = 0;
    this.musicEl = el;
    this.musicName = name;
    void el.play().catch(() => {});
    const start = performance.now();
    cancelAnimationFrame(this.fadeTimer);
    const oldVol = old ? old.volume : 0;
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / fadeMs);
      el.volume = Math.min(1, this.musicVolume * this.duck * t);
      if (old) old.volume = Math.max(0, oldVol * (1 - t));
      if (t < 1) this.fadeTimer = requestAnimationFrame(tick);
      else if (old) { old.pause(); old.src = ''; }
    };
    tick();
  }

  stopMusic() {
    if (this.musicEl) { this.musicEl.pause(); this.musicEl = null; this.musicName = null; }
  }

  /** Lower music temporarily (e.g. during the fever finale). */
  setDuck(v: number) {
    if (this.musicName === 'ode') v = 1;
    this.duck = v;
    if (this.musicEl) this.musicEl.volume = Math.min(1, this.musicVolume * v);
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
