// Settings and save slots, persisted in localStorage (with safe fallbacks).
import { STAR_GOALS } from './levels';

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
  /** when the start screen's install hint was last closed (ms) */
  installHint?: number;
  /** the ball trail chosen in build 203, before the choice moved into the save (`SaveSlot.ballTrail`). Only
   *  read, never written any more: a profile that has not chosen a trail of its own wears this one if it has it unlocked. */
  ballTrail?: string;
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
  stageId: number;
  heroId: string;
  seed: number;
  score: number;
  balls: number;
  removedPegs: number[];
  orangeIds: number[];
  greenIds: number[];
  powerCharges: number;
  /** Captain's Wheel: the power the charges belong to */
  spunPower?: string;
  /** shield pegs whose shield is already broken */
  brokenShields?: number[];
  shotIndex: number;
  time: number;
  /** Number of pegs in the layout when saved; a mismatch means the level changed and the save is dropped. */
  pegCount?: number;
  /** the mode the level was played in (older saves: Adventure) */
  mode?: 'herotrail' | 'quick';
}

/** Best score and stars per level (or co-op map) index. */
export interface Records {
  best: Record<number, number>;
  stars: Record<number, number>;
}
/** One day of the Daily Challenge: best score, tries, whether a try won. */
export interface DayRec { best: number; tries: number; won: boolean }

/** The structure of a save slot. Older saves are migrated when they are loaded or imported. */
export const SAVE_VERSION = 11;

/**
 * A player's save: everything is grouped by mode, plus the achievements, the lifetime statistics and the
 * one-time hints already shown. The Daily Challenge and Wildwood Run live in it too, so an export carries them.
 */
export interface SaveSlot {
  v: typeof SAVE_VERSION;
  name: string;
  created: number;
  updated: number;
  /** Hero Trail: best score and stars per level, the highest level open (index), levels cleared, levels Aced (`aced`), a level saved mid-play */
  herotrail: Records & { unlocked: number; cleared: Record<number, boolean>; aced: Record<number, boolean>; inProgress: LevelSnapshot | null };
  /** Quick Play: its own best scores and stars (they never count for the Hero Trail) */
  quick: Records;
  /** challenge id -> time completed */
  challenges: Record<string, number>;
  /** Endless: best score and most waves cleared in one run */
  endless: { best: number; waves: number };
  /** Duel: best single-round score per level (either player) */
  duel: { best: Record<number, number> };
  /** Co-op: best team score and stars per map; the last map open (index); maps won (also with a friend further along);
   *  per map the highest mastery tier won with three stars (0 = the map as it is) */
  coop: Records & { open: number; won: number[]; mastery: Record<number, number> };
  /** Daily Challenge: date (YYYY-MM-DD) -> that day's record */
  daily: Record<string, DayRec>;
  /** Wildwood Run: seeds, skill tree, records and the run in progress (see wildwood.ts) */
  wild: Record<string, unknown>;
  /** achievement id -> time unlocked */
  achievements: Record<string, number>;
  /** lifetime statistics over every mode */
  stats: Totals;
  /** one-time hints already shown: hero id -> time their power was first explained */
  seen: { powers: Record<string, number> };
  /** the ball trail this profile chose in the settings (src/balltrails.ts; since build 204, optional: without it the
   *  Standard trail, or the one chosen in the settings of build 203). Worn only while the profile has it unlocked; a
   *  trail this build does not know stays stored as it is. Older builds keep the field (they write the save back as read). */
  ballTrail?: string;
  /** every ball trail this profile ever unlocked (ids; since structure 10). Only added to, see noteTrails in
   *  src/balltrails.ts: which reward unlocks which trail may change between builds, an unlocked trail stays. */
  trails: string[];
  /** Rival Trail: the stars won from each rival (hero id -> 1 to 3; since structure 10) and the highest mastery tier won with
   *  three stars (hero id -> 0, Normal, to 3; since structure 11) */
  rivals: { stars: Record<string, number>; mastery: Record<string, number> };
}

interface Totals {
  pegs: number; longShots: number; bucket: number; coinWins: number; purple: number; powers: number;
  bankShots: number; freeBalls: number; wins: number; jackpotStages: number[]; heroWins: string[];
  /** games played (won or lost), balls shot, best single shot and combo, shields broken, Aced bonus points (`perfect`, the saved name: 50,000 per Aced game) */
  runs: number; shots: number; bestShot: number; bestCombo: number; shields: number; perfect: number;
  /** Orange Rush and Whirlwind steps reached */
  rushes: number; whirls: number;
  /** games played per hero id */
  heroRuns: Record<string, number>;
  /** games played and won per mode (counted since version 98) */
  modes: Record<string, { played: number; won: number }>;
}
const emptyTotals = (): Totals => ({ pegs: 0, longShots: 0, bucket: 0, coinWins: 0, purple: 0, powers: 0, bankShots: 0, freeBalls: 0, wins: 0, jackpotStages: [], heroWins: [],
  runs: 0, shots: 0, bestShot: 0, bestCombo: 0, shields: 0, perfect: 0, rushes: 0, whirls: 0, heroRuns: {}, modes: {} });

export function newSlot(name: string): SaveSlot {
  const now = Date.now();
  return {
    v: SAVE_VERSION, name, created: now, updated: now,
    herotrail: { best: {}, stars: {}, unlocked: 0, cleared: {}, aced: {}, inProgress: null },
    quick: { best: {}, stars: {} },
    challenges: {},
    endless: { best: 0, waves: 0 },
    duel: { best: {} },
    coop: { best: {}, stars: {}, open: 0, won: [], mastery: {} },
    daily: {},
    wild: {},
    achievements: {},
    stats: emptyTotals(),
    seen: { powers: {} },
    trails: [],
    rivals: { stars: {}, mastery: {} },
  };
}

/** Hero Trail total: the best scores of all levels added up. */
export const totalScore = (s: SaveSlot) => Object.values(s.herotrail.best).reduce((a, b) => a + b, 0);

/** Saves migrated from before version 98 without Quick Play records of their own got a copy of the Hero Trail's best
 *  scores and stars as their Quick Play records (until build 160). Such copies are taken out once, when a save of
 *  structure 2 to 5 is brought to structure 6 (see loadSlot): a Quick Play entry whose score and stars are exactly the
 *  Hero Trail's for the same level. Every other Quick Play record stays. Never run on a save of the current structure:
 *  there an equal score is a record of the player's own (builds 160 and 161 ran this on every load and so could take
 *  out such a record). */
function dropQuickCopies(s: SaveSlot): SaveSlot {
  const q = s.quick, t = s.herotrail;
  if (!q || typeof q.best !== 'object' || !q.best || typeof q.stars !== 'object' || !q.stars) return s;
  if (!t || typeof t.best !== 'object' || !t.best || typeof t.stars !== 'object' || !t.stars) return s;
  for (const k of Object.keys(q.best)) {
    const i = Number(k);
    if (t.best[i] === undefined || q.best[i] !== t.best[i] || (q.stars[i] ?? 0) !== (t.stars[i] ?? 0)) continue;
    delete q.best[i];
    delete q.stars[i];
  }
  return s;
}

/** Fill in parts a save of the current structure may lack (e.g. a hand-edited file), so the game can rely on them.
 *  It only adds what is missing: it never takes anything out (it runs on every load, import and Restore). */
function normalizeSlot(s: SaveSlot): SaveSlot {
  const d = newSlot(s.name);
  s.created ??= d.created;
  s.updated ??= d.updated;
  s.herotrail = { ...d.herotrail, ...(s.herotrail ?? {}) };
  s.quick = { ...d.quick, ...(s.quick ?? {}) };
  s.challenges ??= {};
  s.endless = { ...d.endless, ...(s.endless ?? {}) };
  s.duel = { ...d.duel, ...(s.duel ?? {}) };
  s.coop = { ...d.coop, ...(s.coop ?? {}) };
  s.daily ??= {};
  s.wild ??= {};
  s.achievements ??= {};
  s.stats = { ...emptyTotals(), ...(s.stats ?? {}) };
  s.seen = { ...d.seen, ...(s.seen ?? {}) };
  s.trails ??= [];
  s.rivals = { ...d.rivals, ...(s.rivals ?? {}) };
  if (!s.rivals.stars || typeof s.rivals.stars !== 'object') s.rivals.stars = {};
  if (!s.rivals.mastery || typeof s.rivals.mastery !== 'object') s.rivals.mastery = {};
  return s;
}

/** Any save, of the current structure or an older one, made ready for the game; null if it is not a save at all. */
export function loadSlot(raw: unknown): SaveSlot | null {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.name !== 'string') return null;
  // each step brings a save one structure further, so every older save goes through every later step once
  let before208 = false;
  // (structure 11 only adds `rivals.mastery`, which normalizeSlot fills in; without an entry three stars count as Normal won)
  const to11 = (x: SaveSlot) => { x.v = SAVE_VERSION; return normalizeSlot(x); };
  const to10 = (x: SaveSlot) => to11(migrateTrails(x as unknown as Obj, before208));
  const to9 = (x: SaveSlot) => to10(migrateForkShot(x as unknown as Obj));
  const to8 = (x: SaveSlot) => to9(migrateMastery(x as unknown as Obj));
  const to7 = (x: SaveSlot) => { before208 = true; return to8(migrateMasteryWon(x as unknown as Obj)); };
  if (o.v === SAVE_VERSION) return normalizeSlot(o as unknown as SaveSlot);
  if (o.v === 10) return to11(o as unknown as SaveSlot);
  if (o.v === 9) return to10(o as unknown as SaveSlot);
  if (o.v === 8) return to9(o as unknown as SaveSlot);
  if (o.v === 7) return to8(o as unknown as SaveSlot);
  if (o.v === 6) return to7(o as unknown as SaveSlot);
  if (o.v === 5) return to7(dropQuickCopies(migrateShrine(o)));
  if (o.v === 2 || o.v === 3 || o.v === 4) return to7(dropQuickCopies(migrateShrine(migrateNames(o) as unknown as Obj)));
  if (isLegacySlot(o)) return to7(migrateShrine(migrateNames(migrateLegacy(o as unknown as LegacySlot) as unknown as Obj) as unknown as Obj));
  return null;
}

// ---------------- migration of saves from before version 126 ----------------
// The code uses the game's own names: the Adventure became the Hero Trail (version 124, save structure 3), the
// Wildwood's heat became mastery (124), a floor became a Progress step and motes became coins (125, structure 4),
// a level became a stage (126, structure 5: the stage saved mid-play and the stages on a Wildwood map; the game says
// Level again since build 161, but these saved names stay `stage` / `stageId`).
// Every rename is safe to run on a save that already has the new name.
type Obj = Record<string, unknown>;
const rename = (o: Obj | undefined | null, from: string, to: string) => {
  if (o && typeof o === 'object' && from in o) { if (!(to in o)) o[to] = o[from]; delete o[from]; }
};
function migrateNames(o: Obj): SaveSlot {
  rename(o, 'adventure', 'herotrail');
  const trail = o.herotrail as { inProgress?: Obj | null } | undefined;
  if (trail?.inProgress?.mode === 'adventure') trail.inProgress.mode = 'herotrail';
  rename(trail?.inProgress, 'levelId', 'stageId');
  rename((o.stats as Obj | undefined)?.modes as Obj | undefined, 'adventure', 'herotrail');
  const wild = o.wild as Obj | undefined, run = wild?.run as Obj | undefined;
  rename(wild, 'heat', 'mastery');
  rename(wild, 'heatWon', 'masteryWon');
  rename(wild, 'bestFloor', 'bestProgress');
  rename(run, 'heat', 'mastery');
  rename(run, 'floor', 'progress');
  rename(run, 'motes', 'coins');
  if (Array.isArray(run?.map)) for (const row of run.map as unknown[]) if (Array.isArray(row)) for (const node of row as Obj[]) rename(node, 'level', 'stage');
  o.v = SAVE_VERSION;
  return o as unknown as SaveSlot;
}

// ---------------- migration of saves from before version 159 (structure 6) ----------------
// The Wildwood spring is the shrine since build 133; since build 159 (structure 6) the save says so too: the skill
// 'springsong' (Spring Song) is 'shrineblessing' (Shrine Blessing), and 'spring' stops on a map are 'shrine' stops.
// Safe to run on a save that already has the new names; anything it does not recognise is left as it is.
function migrateShrine(o: Obj): SaveSlot {
  const wild = o.wild as Obj | undefined;
  const ids = (l: unknown) => { if (Array.isArray(l)) for (let i = 0; i < l.length; i++) if (l[i] === 'springsong') l[i] = 'shrineblessing'; };
  const runOf = (r: unknown) => {
    if (!r || typeof r !== 'object') return;
    const run = r as Obj;
    ids(run.skills);
    if (Array.isArray(run.map)) for (const row of run.map as unknown[]) if (Array.isArray(row)) for (const node of row as Obj[]) if (node && node.kind === 'spring') node.kind = 'shrine';
  };
  if (wild && typeof wild === 'object') {
    ids(wild.tree);
    runOf(wild.run);
    runOf((wild.coopRun as Obj | undefined)?.run);
  }
  o.v = SAVE_VERSION;
  return o as unknown as SaveSlot;
}

// ---------------- migration of saves from before build 208 (structure 7) ----------------
// The Wildwood book's `masteryWon` (the highest Mastery tier a run was won on) was an index until structure 6
// (0 = Mastery I, -1 none); since build 208 (structure 7) it is the tier's number (1 = Mastery I, 0 none), as the game
// says it. Runs exactly once per save: only when a save of an older structure is brought to 7 (never on a save of
// structure 7, where adding again would open a tier not won). Anything that is not a number is left as it is.
function migrateMasteryWon(o: Obj): SaveSlot {
  const wild = o.wild as Obj | undefined;
  if (wild && typeof wild === 'object' && typeof wild.masteryWon === 'number' && Number.isFinite(wild.masteryWon)) wild.masteryWon = Math.max(0, wild.masteryWon + 1);
  o.v = SAVE_VERSION;
  return o as unknown as SaveSlot;
}

// ---------------- migration of saves from before build 209 (structure 8) ----------------
// The Mastery tier chosen for new runs (`wild.mastery`) and the tier of a run (`wild.run.mastery`, and of the Wildwood
// co-op run, `wild.coopRun.run.mastery`) were an index until structure 7 (0 = Mastery I, -1 off); since build 209
// (structure 8) they are the tier's number (1 = Mastery I, 0 off), as `masteryWon` since structure 7. Runs exactly once
// per save, only when a save of an older structure is brought to 8. Anything that is not a number is left as it is.
function migrateMastery(o: Obj): SaveSlot {
  const wild = o.wild as Obj | undefined;
  const up = (x: unknown) => {
    if (x && typeof x === 'object' && typeof (x as Obj).mastery === 'number' && Number.isFinite((x as Obj).mastery)) (x as Obj).mastery = Math.max(0, ((x as Obj).mastery as number) + 1);
  };
  if (wild && typeof wild === 'object') {
    up(wild);
    up(wild.run);
    up((wild.coopRun as Obj | undefined)?.run);
  }
  o.v = SAVE_VERSION;
  return o as unknown as SaveSlot;
}

// ---------------- migration of saves from before build 234 (structure 9) ----------------
// The skill Last Light became Fork Shot in build 234; since structure 9 the save says so too: the skill id 'lastlight'
// is 'forkshot' in the Skill Tree (`wild.tree`), in the run (`wild.run.skills`) and in the Wildwood co-op run
// (`wild.coopRun.run.skills`). Safe to run on a save that already has the new id; anything else is left as it is.
function migrateForkShot(o: Obj): SaveSlot {
  const wild = o.wild as Obj | undefined;
  const ids = (l: unknown) => { if (Array.isArray(l)) for (let i = 0; i < l.length; i++) if (l[i] === 'lastlight') l[i] = 'forkshot'; };
  const runOf = (r: unknown) => { if (r && typeof r === 'object') ids((r as Obj).skills); };
  if (wild && typeof wild === 'object') {
    ids(wild.tree);
    runOf(wild.run);
    runOf((wild.coopRun as Obj | undefined)?.run);
  }
  o.v = SAVE_VERSION;
  return o as unknown as SaveSlot;
}

// ---------------- migration of saves from before build 267 (structure 10) ----------------
// Until structure 9 the save did not say which ball trails were unlocked: the game worked it out from `masteryWon` (Mastery
// I to V: Firefly, Blossom Drift, Aurora Veil, Sungold, Starlight Comet). Build 267 deals the trails out anew (Firefly
// belongs to the Hero Trail), so what a profile had is written down here once, by the old rule, before any new one counts:
//   - the trails of every Mastery tier won;
//   - Sungold for a save from before build 208 with Mastery III won (there III unlocked Sungold, IV Aurora Veil);
//   - the trail it chose: only an unlocked one could be chosen (Sungold chosen before build 208 stays, too).
// Only adds; `ballTrail` and `masteryWon` are left as they are.
const TRAILS_UNTIL_266 = ['firefly', 'bloom', 'aurora', 'gold', 'star'];
function migrateTrails(o: Obj, before208: boolean): SaveSlot {
  const won = (o.wild as Obj | undefined)?.masteryWon, n = typeof won === 'number' && Number.isFinite(won) ? Math.max(0, Math.floor(won)) : 0;
  const had = [...(Array.isArray(o.trails) ? o.trails : []), ...TRAILS_UNTIL_266.slice(0, n)];
  if (before208 && n === 3) had.push('gold');
  if (TRAILS_UNTIL_266.includes(o.ballTrail as string)) had.push(o.ballTrail);
  o.trails = [...new Set(had)];
  o.v = SAVE_VERSION;
  return o as unknown as SaveSlot;
}

// ---------------- migration of saves from before version 98 ----------------
// Saves then had no version and kept every mode's records side by side at the top of the save; the Daily Challenge
// and Wildwood Run were kept apart in their own storage. This runs only when such a save is found.

/** bump when STAR_GOALS changed so saved stars were recounted (the old structure's own versioning) */
const LEGACY_STARS_VERSION = 2;
interface LegacySlot {
  name: string; created: number; updated: number; unlocked: number;
  highscores?: Record<number, number>; cleared?: Record<number, boolean>; aced?: Record<number, boolean>; stars?: Record<number, number>; starsV?: number;
  ach?: Record<string, number>; challenges?: Record<string, number>; totals?: Partial<Totals>; totalScore?: number; inProgress?: LevelSnapshot | null;
  endless?: { best: number; waves: number }; quick?: { highscores: Record<number, number>; stars: Record<number, number> };
  powerTips?: Record<string, number>; duel?: { highscores: Record<number, number> };
  coopUnlocked?: number; coopWon?: number[]; coop?: { highscores: Record<number, number>; stars: Record<number, number> }; coopMastery?: Record<number, number>;
}
const isLegacySlot = (o: Record<string, unknown>) => o.v === undefined && typeof o.unlocked === 'number';

function migrateLegacy(o: LegacySlot): SaveSlot {
  const s = newSlot(o.name);
  s.created = o.created ?? s.created;
  s.updated = o.updated ?? s.updated;
  const cleared = o.cleared ?? {}, best = o.highscores ?? {};
  // saves from before stars: the old 'every peg' flag was set on every win, so it is reset
  let stars = o.stars, aced = o.stars ? (o.aced ?? {}) : {};
  if (!stars || (o.starsV ?? 0) < LEGACY_STARS_VERSION) {
    // star goals changed: stars from the best score of each cleared level
    stars = {};
    for (const k of Object.keys(cleared)) if (cleared[Number(k)]) stars[Number(k)] = STAR_GOALS.filter((t) => (best[Number(k)] ?? 0) >= t).length;
  }
  let unlocked = o.unlocked ?? 0;
  // levels added later: clearing a level always unlocks the one after it
  for (const k of Object.keys(cleared)) if (cleared[Number(k)]) unlocked = Math.max(unlocked, Number(k) + 1);
  s.herotrail = { best: { ...best }, stars, unlocked, cleared: { ...cleared }, aced: { ...aced }, inProgress: o.inProgress ?? null };
  // Quick Play scores were once mixed into the Adventure's: they stay there (Hero Trail), Quick Play starts empty
  s.quick = o.quick ? { best: { ...o.quick.highscores }, stars: { ...o.quick.stars } } : { best: {}, stars: {} };
  s.challenges = { ...(o.challenges ?? {}) };
  s.endless = { best: o.endless?.best ?? 0, waves: o.endless?.waves ?? 0 };
  s.duel = { best: { ...(o.duel?.highscores ?? {}) } };
  s.coop = { best: { ...(o.coop?.highscores ?? {}) }, stars: { ...(o.coop?.stars ?? {}) }, open: o.coopUnlocked ?? 0, won: [...(o.coopWon ?? [])], mastery: { ...(o.coopMastery ?? {}) } };
  s.achievements = { ...(o.ach ?? {}) };
  s.stats = { ...emptyTotals(), ...(o.totals ?? {}) };
  // games played were counted later than wins: at least every win was a game
  s.stats.runs = Math.max(s.stats.runs, s.stats.wins);
  s.seen = { powers: { ...(o.powerTips ?? {}) } };
  // the Daily Challenge and Wildwood Run records of this profile move into the save
  const key = `${o.name}|${o.created}`;
  const day = readKey<Record<string, unknown>>('glowpeg.nc.daily.v1', {})[key] as { days?: Record<string, DayRec> } | undefined;
  s.daily = { ...(day?.days ?? {}) };
  s.wild = { ...((readKey<Record<string, unknown>>('glowpeg.nc.wild.v1', {})[key] as Record<string, unknown> | undefined) ?? {}) };
  return s;
}

// ---------------- storage keys ----------------
// The game keeps four keys: the settings, the saves (which profile is active and every save slot), the replays and
// the backups of the saves (see below).
const SETTINGS_KEY = 'glowpeg.settings';
const SAVES_KEY = 'glowpeg.saves';
export const SLOT_COUNT = 3;

/** Which profile is active and every save slot (empty slots are null). */
export interface Saves { active: number; slots: (SaveSlot | null)[] }

export function readKey<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
export function writeKey(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    /* storage unavailable (private mode) or full – game still works for this session */
    return false;
  }
}

export function loadSettings(): Settings {
  return { ...defaultSettings, ...(readKey<Partial<Settings> | null>(SETTINGS_KEY, null) ?? legacySettings()) };
}
export function saveSettings(s: Settings) {
  writeKey(SETTINGS_KEY, s);
}

export function loadSaves(): Saves {
  const o = readKey<{ active?: number; slots?: unknown[] } | null>(SAVES_KEY, null);
  if (!o) return legacySaves();
  const slots = Array.isArray(o.slots) ? o.slots : [];
  const out = { active: o.active ?? -1, slots: Array.from({ length: SLOT_COUNT }, (_, i) => readSlot(i, slots[i])) };
  // the active profile is one this build cannot read: it stays the active one for the version that can
  if (out.active >= 0 && unread[out.active]) keptActive = out.active;
  return out;
}
/** Store the saves; false if the browser would not keep them (storage full or blocked). */
export function writeSaves(s: Saves): boolean {
  return writeKey(SAVES_KEY, { active: s.active >= 0 ? s.active : keptActive, slots: s.slots.map((x, i) => x ?? unread[i]) });
}

// ---------------- saves this build cannot read ----------------
// A save written by a newer version of the game (or a damaged one) is never dropped: its slot shows as taken and
// the save is written back exactly as it was, until the player deliberately deletes it or puts another save there.
const unread: unknown[] = Array(SLOT_COUNT).fill(null);
let keptActive = -1;
function readSlot(i: number, raw: unknown): SaveSlot | null {
  if (!raw) return null;
  try {
    const s = loadSlot(raw);
    if (s) return s;
  } catch { /* damaged: kept below */ }
  unread[i] = raw;
  return null;
}
/** What keeps a slot taken although this build cannot load it: 'newer' (saved by a newer version), 'damaged' or null. */
export function unreadSlot(i: number): 'newer' | 'damaged' | null {
  const o = unread[i] as { v?: unknown } | null;
  if (!o) return null;
  return typeof o.v === 'number' && o.v > SAVE_VERSION ? 'newer' : 'damaged';
}
/** The player deleted the slot or put another save into it. */
export function releaseSlot(i: number) {
  unread[i] = null;
  if (keptActive === i) keptActive = -1;
}

// ---------------- backups ----------------
// Before a new build writes the saves for the first time (and at least once a day), a copy of them as they were
// is kept; the last few copies stay, and the copy with the most progress always stays among them (so a lost
// profile is not pushed out by days of copies without it). Restore (in Save / Load) offers them.
const BACKUP_KEY = 'glowpeg.backups';
const BACKUP_MAX = 5;
/** a copy of the saves as stored: when it was taken, the build that took it, the saves (as stored, unparsed) */
export interface Backup { at: number; b: number; saves: string }
export function listBackups(): Backup[] {
  const l = readKey<Backup[]>(BACKUP_KEY, []);
  return Array.isArray(l) ? l.filter((x) => x && typeof x.saves === 'string') : [];
}
export function backupSaves(build: number) {
  let raw: string | null = null;
  try { raw = localStorage.getItem(SAVES_KEY); } catch { return; }
  if (!raw || !/"name"/.test(raw)) return; // nothing saved yet: no copy
  const list = listBackups(), last = list[0];
  if (last && (last.saves === raw || (last.b === build && Date.now() - last.at < 24 * 3600e3))) return;
  list.unshift({ at: Date.now(), b: build, saves: raw });
  // if storage is full, the oldest copies give way (the one with the most progress last)
  for (let n = Math.min(list.length, BACKUP_MAX); n > 0; n--) if (writeKey(BACKUP_KEY, keepBackups(list, n))) return;
}
/** The newest `n` copies, newest first; from two copies on, the one with the most progress (the newest of equals) is
 *  always among them. */
export function keepBackups(list: Backup[], n: number): Backup[] {
  if (list.length <= n) return list;
  // room for one copy only: the newest (the saves just before this build writes them)
  if (n <= 1) return list.slice(0, 1);
  let most = list[0], mostP = progressOf(most.saves);
  for (const b of list) { const p = progressOf(b.saves); if (p > mostP) { most = b; mostP = p; } }
  const out = list.filter((b) => b !== most).slice(0, n - 1);
  out.push(most);
  return out.sort((a, b) => b.at - a.at);
}
/** How much progress a stored copy of the saves holds, over all its profiles and in any structure the game ever
 *  wrote: levels cleared, achievements and games played. Anything it cannot read counts 0. */
function progressOf(raw: string): number {
  const size = (v: unknown) => (v && typeof v === 'object' ? Object.values(v).filter(Boolean).length : 0);
  try {
    const o = JSON.parse(raw) as { slots?: unknown } | unknown[] | null;
    const slots = Array.isArray(o) ? o : o && Array.isArray(o.slots) ? o.slots : [];
    let n = 0;
    for (const x of slots as (Obj | null)[]) {
      if (!x || typeof x !== 'object') continue;
      const trail = (x.herotrail ?? x.adventure ?? x) as Obj;
      const stats = (x.stats ?? x.totals) as Obj | undefined;
      n += size(trail.cleared) + size(x.achievements ?? x.ach) + (typeof stats?.runs === 'number' ? stats.runs : 0);
    }
    return n;
  } catch {
    return 0;
  }
}

// ---------------- migration of the storage keys from before version 99 ----------------
// Settings, the install hint, the saves and the active profile each had a key of their own (the saves once under two,
// for two structures). These are only read while the new keys do not exist yet; they are left as they are.
function legacySettings(): Partial<Settings> {
  const s = readKey<Partial<Settings>>('glowpeg.settings.v1', {});
  const hint = Number(readKey<number | string>('gg-install-hint-closed', 0)) || 0;
  return hint ? { ...s, installHint: hint } : s;
}
function legacySaves(): Saves {
  const s = readKey<unknown[] | null>('glowpeg.slots.v2', null) ?? readKey<unknown[]>('glowpeg.slots.v1', []);
  const list = Array.isArray(s) ? s : [];
  return { active: readKey<number>('glowpeg.active.v1', -1), slots: Array.from({ length: SLOT_COUNT }, (_, i) => readSlot(i, list[i])) };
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
        resolve(loadSlot(JSON.parse(await f.text())));
      } catch {
        resolve(null);
      }
    };
    input.click();
  });
}

/** Modules that change the active save (Daily Challenge, Wildwood Run) write it through the game's own save routine. */
let saver: (() => void) | null = null;
export const setSaver = (f: () => void) => { saver = f; };
export const saveProfile = () => saver?.();
