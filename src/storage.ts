// Settings + save slots, persisted in localStorage (with safe fallbacks).
import { STAR_GOALS } from './levels';

/** bump when STAR_GOALS change so saved stars are recounted */
const STARS_VERSION = 2;

export interface Settings {
  musicVolume: number;
  /** the music volume before the menu's music button muted it (restored when it is turned back on) */
  musicLast?: number;
  sfxVolume: number;
  quality: 'low' | 'medium' | 'high';
  bloom: boolean;
  antialias: boolean;
  screenShake: boolean;
  slowMo: boolean;
  aimGuide: boolean;
  colorblind: boolean;
  /** show the frame rate in a corner */
  showFps: boolean;
  /** frame rate cap: 30, 60 or 120 frames per second */
  fpsLimit: 30 | 60 | 120;
}

export const defaultSettings: Settings = {
  musicVolume: 0.55,
  sfxVolume: 0.8,
  quality: 'high',
  bloom: true,
  antialias: true,
  screenShake: true,
  slowMo: true,
  aimGuide: true,
  colorblind: false,
  showFps: false,
  fpsLimit: 60,
};

/** Snapshot of a level in progress, so a player can save & quit mid-level. */
export interface LevelSnapshot {
  levelId: number;
  heroId: string;
  seed: number;
  score: number;
  balls: number;
  removedPegs: number[];
  orangeIds: number[];
  greenIds: number[];
  powerCharges: number;
  /** Lucky Spin: the power the charges belong to */
  spunPower?: string;
  /** shield pegs whose shield is already broken */
  brokenShields?: number[];
  shotIndex: number;
  time: number;
  /** Number of pegs in the layout when saved; a mismatch means the level changed and the save is dropped. */
  pegCount?: number;
  /** the mode the stage was played in (older saves: Adventure) */
  mode?: 'adventure' | 'quick';
}

/** Best score and stars per stage index, kept separately for each mode. */
export interface StageRecords {
  highscores: Record<number, number>;
  stars: Record<number, number>;
}

export interface SaveSlot {
  name: string;
  created: number;
  updated: number;
  unlocked: number; // highest unlocked level index (0-based)
  /** Adventure records: best score per stage (stars below); `cleared` and `unlocked` are Adventure progress too */
  highscores: Record<number, number>;
  cleared: Record<number, boolean>;
  aced: Record<number, boolean>; // cleared all pegs
  /** best star rating per stage (0-3) */
  stars: Record<number, number>;
  /** version of the star goals the stars were earned under */
  starsV?: number;
  /** achievement id -> time unlocked */
  ach: Record<string, number>;
  /** challenge id -> time completed */
  challenges: Record<string, number>;
  /** lifetime counters for the achievements */
  totals: Totals;
  totalScore: number;
  inProgress: LevelSnapshot | null;
  /** Endless mode records: best score and most waves cleared in one run */
  endless?: { best: number; waves: number };
  /** Quick Play records (its own best scores and stars, they never count for the Adventure) */
  quick?: StageRecords;
  /** hero id -> time their power was first explained (the one-time card on the first green peg) */
  powerTips?: Record<string, number>;
  /** Duel records: best single-round score per stage (either player) */
  duel?: { highscores: Record<number, number> };
  /** co-op boss maps open one by one: the index of the last one open (0 = only the first) */
  coopUnlocked?: number;
  /** co-op maps won (indexes), also ones won with a friend further along; every map before coopUnlocked counts as won */
  coopWon?: number[];
  /** co-op records: best team score and stars per map (index 0 = the first map) */
  coop?: StageRecords;
  /** co-op mastery: per map (index), the highest mastery level won with three stars (0 = the map as it is) */
  coopMastery?: Record<number, number>;
}

export interface Totals {
  pegs: number; longShots: number; bucket: number; coinWins: number; purple: number; powers: number;
  bankShots: number; freeBalls: number; wins: number; jackpotStages: number[]; heroWins: string[];
  /** stages played (won or lost), balls shot, best single shot and combo, shields broken, perfect clears */
  runs: number; shots: number; bestShot: number; bestCombo: number; shields: number; perfect: number;
  /** Orange Rush and Whirlwind steps reached */
  rushes: number; whirls: number;
  /** stages played per hero id */
  heroRuns: Record<string, number>;
  /** games played and won per mode (counted since this was added) */
  modes: Record<string, { played: number; won: number }>;
}
export const emptyTotals = (): Totals => ({ pegs: 0, longShots: 0, bucket: 0, coinWins: 0, purple: 0, powers: 0, bankShots: 0, freeBalls: 0, wins: 0, jackpotStages: [], heroWins: [],
  runs: 0, shots: 0, bestShot: 0, bestCombo: 0, shields: 0, perfect: 0, rushes: 0, whirls: 0, heroRuns: {}, modes: {} });

/** Fill in fields added in later versions so older saves keep working. */
export function normalizeSlot(s: SaveSlot): SaveSlot {
  s.aced ??= {};
  s.ach ??= {};
  s.challenges ??= {};
  s.totals = { ...emptyTotals(), ...(s.totals ?? {}) };
  // games played were counted later than wins: at least every win was a game
  s.totals.runs = Math.max(s.totals.runs, s.totals.wins);
  if (!s.stars) s.aced = {}; // saves from before stars: the old 'every peg' flag was set on every win, so it is reset
  if ((s.starsV ?? 0) < STARS_VERSION) {
    // star goals changed: derive stars from the best score of each cleared stage
    s.stars = {};
    for (const k of Object.keys(s.cleared ?? {})) {
      const i = Number(k), best = s.highscores?.[i] ?? 0;
      if (s.cleared[i]) s.stars[i] = STAR_GOALS.filter((t) => best >= t).length;
    }
    s.starsV = STARS_VERSION;
  }
  // every mode keeps its own records. Saves from before the split had Quick Play scores mixed into the
  // Adventure ones; they cannot be told apart, so Quick Play starts with a copy of them.
  s.quick ??= { highscores: { ...(s.highscores ?? {}) }, stars: { ...(s.stars ?? {}) } };
  s.duel ??= { highscores: {} };
  // stages added later: clearing a stage always unlocks the one after it
  for (const k of Object.keys(s.cleared ?? {})) if (s.cleared[Number(k)]) s.unlocked = Math.max(s.unlocked ?? 0, Number(k) + 1);
  return s;
}

const SETTINGS_KEY = 'glowpeg.settings.v1';
const SLOTS_KEY = 'glowpeg.slots.v1';
const ACTIVE_KEY = 'glowpeg.active.v1';
export const SLOT_COUNT = 3;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable (private mode) – game still works for this session */
  }
}

export function loadSettings(): Settings {
  return { ...defaultSettings, ...read<Partial<Settings>>(SETTINGS_KEY, {}) };
}
export function saveSettings(s: Settings) {
  write(SETTINGS_KEY, s);
}

export function loadSlots(): (SaveSlot | null)[] {
  const s = read<(SaveSlot | null)[]>(SLOTS_KEY, []);
  return Array.from({ length: SLOT_COUNT }, (_, i) => (s[i] ? normalizeSlot(s[i]!) : null));
}
export function writeSlots(slots: (SaveSlot | null)[]) {
  write(SLOTS_KEY, slots);
}
export function newSlot(name: string): SaveSlot {
  const now = Date.now();
  return { name, created: now, updated: now, unlocked: 0, highscores: {}, cleared: {}, aced: {}, stars: {}, starsV: STARS_VERSION, ach: {}, challenges: {}, totals: emptyTotals(), totalScore: 0, inProgress: null, quick: { highscores: {}, stars: {} }, duel: { highscores: {} } };
}
export function getActiveIndex(): number {
  return read<number>(ACTIVE_KEY, -1);
}
export function setActiveIndex(i: number) {
  write(ACTIVE_KEY, i);
}

/** Export a slot as a downloadable JSON file. */
export function exportSlot(slot: SaveSlot) {
  const blob = new Blob([JSON.stringify(slot, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `glowpeg-save-${slot.name.replace(/\W+/g, '_')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function importSlotFile(): Promise<SaveSlot | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try {
        const data = JSON.parse(await f.text());
        if (typeof data?.name !== 'string' || typeof data?.unlocked !== 'number') return resolve(null);
        resolve(normalizeSlot({ ...newSlot(data.name), ...data }));
      } catch {
        resolve(null);
      }
    };
    input.click();
  });
}
