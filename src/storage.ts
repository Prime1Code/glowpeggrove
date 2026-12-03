// Settings + save slots, persisted in localStorage (with safe fallbacks).

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  quality: 'low' | 'medium' | 'high';
  bloom: boolean;
  screenShake: boolean;
  slowMo: boolean;
  aimGuide: boolean;
  colorblind: boolean;
}

export const defaultSettings: Settings = {
  musicVolume: 0.55,
  sfxVolume: 0.8,
  quality: 'high',
  bloom: true,
  screenShake: true,
  slowMo: true,
  aimGuide: true,
  colorblind: false,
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
  shotIndex: number;
  time: number;
  /** Number of pegs in the layout when saved; a mismatch means the level changed and the save is dropped. */
  pegCount?: number;
}

export interface SaveSlot {
  name: string;
  created: number;
  updated: number;
  unlocked: number; // highest unlocked level index (0-based)
  highscores: Record<number, number>;
  cleared: Record<number, boolean>;
  aced: Record<number, boolean>; // cleared all pegs
  totalScore: number;
  inProgress: LevelSnapshot | null;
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
  return Array.from({ length: SLOT_COUNT }, (_, i) => s[i] ?? null);
}
export function writeSlots(slots: (SaveSlot | null)[]) {
  write(SLOTS_KEY, slots);
}
export function newSlot(name: string): SaveSlot {
  const now = Date.now();
  return { name, created: now, updated: now, unlocked: 0, highscores: {}, cleared: {}, aced: {}, totalScore: 0, inProgress: null };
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
        resolve({ ...newSlot(data.name), ...data });
      } catch {
        resolve(null);
      }
    };
    input.click();
  });
}
