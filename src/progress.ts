// Stars, achievements and challenges: definitions and the bookkeeping after each run.
import { LEVELS, STAR_GOALS, type LevelDef } from './levels';
import { HEROES } from './heroes';
import type { SaveSlot } from './storage';
import type { Game } from './game/Game';

export type RunStats = Game['stats'];

interface RunResult {
  level: number;
  hero: string;
  won: boolean;
  score: number;
  /** every peg was hit before the Grand Finale */
  aced: boolean;
  stats: RunStats;
  challenge?: { id: string; done: boolean };
  /** an Endless run that just ended (level is -1 then) */
  endless?: { waves: number; score: number };
  /** the mode it was played in (default: Hero Trail) */
  mode?: PlayMode;
}

/** Every mode the statistics count: solo levels, Endless waves, the Daily Challenge, Wildwood Run levels, duels, co-op fights and matches against rivals (Rival Trail, Wildwood Run). */
export type PlayMode = 'herotrail' | 'quick' | 'challenge' | 'endless' | 'daily' | 'wild' | 'duel' | 'coop' | 'rivals';
export const MODE_NAMES: [PlayMode, string][] = [['herotrail', 'Hero Trail'], ['quick', 'Quick Play'], ['challenge', 'Challenges'], ['endless', 'Endless waves'],
  ['daily', 'Daily Challenge'], ['wild', 'Wildwood Run levels'], ['duel', 'Duels'], ['coop', 'Co-op fights'], ['rivals', 'Rival matches']];

/** One player's shots, pegs and tricks from any mode, added to the profile's totals. */
export function addStats(p: SaveSlot, s: RunStats, hero: string, won: boolean) {
  const t = p.stats;
  t.pegs += s.pegsHit; t.longShots += s.longShots; t.bucket += s.bucket; t.coinWins += s.coinWins;
  t.purple += s.purple; t.powers += s.powers; t.bankShots += s.bankShots; t.freeBalls += s.freeBalls;
  t.shots += s.shots; t.shields += s.shields ?? 0; t.perfect += s.perfect ?? 0;
  t.rushes += s.rushes ?? 0; t.whirls += s.whirls ?? 0;
  t.bestShot = Math.max(t.bestShot, s.biggestShot); t.bestCombo = Math.max(t.bestCombo, s.maxCombo);
  t.heroRuns[hero] = (t.heroRuns[hero] ?? 0) + 1;
  if (won && !t.heroWins.includes(hero)) t.heroWins.push(hero);
}
/** A game (level, wave, fight or duel) played in a mode, won or not. */
export function countGame(p: SaveSlot, mode: PlayMode, won: boolean) {
  const t = p.stats, m = (t.modes[mode] ??= { played: 0, won: 0 });
  m.played++; t.runs++;
  if (won) { m.won++; t.wins++; }
}

// ---------------- stars ----------------
/** Stars come from the score alone (the level has to be cleared). */
export function starsFor(L: LevelDef, score: number, won: boolean, shots = 0) {
  if (won && shots === 1) return 3; // a one-ball clear is always worth every star
  return won ? L.stars.filter((t) => score >= t).length : 0;
}
export const totalStars = (p: SaveSlot) => Object.values(p.herotrail.stars).reduce((a, b) => a + b, 0);

// ---------------- challenges ----------------
type GoalType = 'combo' | 'shotScore' | 'longShots' | 'bucket' | 'coinWin' | 'jackpot' | 'purple' | 'powers' | 'bankShots' | 'win' | 'aced' | 'freeBalls' | 'shields';

export interface Challenge {
  id: string;
  name: string;
  desc: string;
  level: number;
  hero: string;
  /** override the level's number of balls */
  balls?: number;
  /** green pegs on top of the level's, from build `since` on (replays recorded before keep the level's own) */
  green?: { n: number; since: number };
  goal: GoalType;
  n: number;
}

export const CHALLENGES: Challenge[] = [
  { id: 'bank', name: 'Wall Bounce', desc: 'Bank 3 shots off a side wall straight into an orange peg.', level: 0, hero: 'thistle', goal: 'bankShots', n: 3 },
  { id: 'chain', name: 'Chain Reaction', desc: 'Hit 12 pegs with a single ball.', level: 1, hero: 'lumi', goal: 'combo', n: 12 },
  { id: 'coin', name: 'Heads or Tails', desc: 'Miss every peg on purpose, then win the lucky coin toss.', level: 0, hero: 'thistle', goal: 'coinWin', n: 1 },
  { id: 'purple', name: 'Violet Streak', desc: 'Hit the purple peg 3 times.', level: 2, hero: 'ember', goal: 'purple', n: 3 },
  { id: 'bucket', name: 'Bucket Juggler', desc: 'Catch 3 balls in the moving bucket.', level: 3, hero: 'grumble', goal: 'bucket', n: 3 },
  { id: 'bigshot', name: 'Big Shot', desc: 'Score 25,000 points with a single ball.', level: 2, hero: 'ember', goal: 'shotScore', n: 25000 },
  { id: 'long', name: 'Long Shot', desc: 'Hit an orange peg, then fly far across the field straight to another one.', level: 4, hero: 'bog', goal: 'longShots', n: 1 },
  { id: 'power', name: 'Quattro Power', desc: 'Trigger your hero power 4 times. This level has 4 green pegs.', level: 5, hero: 'mossbeard', green: { n: 2, since: 206 }, goal: 'powers', n: 4 },
  { id: 'free', name: 'Free Spirit', desc: 'Earn 3 free balls.', level: 3, hero: 'grumble', goal: 'freeBalls', n: 3 },
  { id: 'sprint', name: 'Eight Ball Sprint', desc: 'Clear the level with only 8 balls.', level: 1, hero: 'lumi', balls: 8, goal: 'win', n: 1 },
  { id: 'jackpot', name: 'Jackpot!', desc: 'Clear the level and land the Grand Finale ball in the 100K bowl.', level: 0, hero: 'thistle', goal: 'jackpot', n: 1 },
  { id: 'cascade', name: 'Cascade', desc: 'Hit 10 pegs with a single ball in the falls.', level: 6, hero: 'lumi', goal: 'combo', n: 10 },
  { id: 'cloudhop', name: 'Cloud Hopper', desc: 'Catch 2 balls in the moving bucket.', level: 7, hero: 'grumble', goal: 'bucket', n: 2 },
  { id: 'heart', name: 'Crystal Heart', desc: 'Hit the purple peg twice.', level: 8, hero: 'ember', goal: 'purple', n: 2 },
  { id: 'icebreaker', name: 'Ice Breaker', desc: 'Score 30,000 points with a single ball.', level: 9, hero: 'thistle', goal: 'shotScore', n: 30000 },
  { id: 'wish', name: 'Make a Wish', desc: 'Call down Starfall twice.', level: 10, hero: 'starmane', goal: 'powers', n: 2 },
  { id: 'volley', name: 'Arrow Volley', desc: 'Loose the Piercing Arrow 3 times. This level has 3 green pegs.', level: 11, hero: 'fennick', green: { n: 1, since: 207 }, goal: 'powers', n: 3 },
  { id: 'shadows', name: 'Into the Shadows', desc: 'Earn 2 free balls in the drowned arena.', level: 12, hero: 'nyx', goal: 'freeBalls', n: 2 },
  { id: 'ricochet', name: 'Canyon Ricochet', desc: 'Bank 2 shots off the canyon walls into orange pegs.', level: 13, hero: 'ember', goal: 'bankShots', n: 2 },
  { id: 'crown', name: 'Nine Ball Crown', desc: 'Clear the summit with only 9 balls.', level: 14, hero: 'starmane', balls: 9, goal: 'win', n: 1 },
  { id: 'spotless', name: 'Spotless', desc: 'Clear the level and hit every single peg.', level: 0, hero: 'thistle', goal: 'aced', n: 1 },
  { id: 'flipside', name: 'Flip Side', desc: 'Earn 2 free balls on the reef.', level: 15, hero: 'brine', goal: 'freeBalls', n: 2 },
  { id: 'lucky', name: 'Lucky Streak', desc: 'Spin the wheel of fortune 3 times. This level has 3 green pegs.', level: 16, hero: 'roxy', green: { n: 1, since: 207 }, goal: 'powers', n: 3 },
  { id: 'shatter', name: 'Shatterproof', desc: 'Shatter 15 crystal shields.', level: 17, hero: 'roxy', goal: 'shields', n: 15 },
];
export const challengeById = (id: string) => CHALLENGES.find((c) => c.id === id);

/** The level as a challenge plays it (its balls, extra green pegs), in the given build (a replay: the build it was recorded in). */
export function challengeLevel(L: LevelDef, c: Challenge | null | undefined, build: number): LevelDef {
  if (!c) return L;
  let out = c.balls ? { ...L, balls: c.balls } : L;
  if (c.green && build >= c.green.since) out = { ...out, green: (L.green ?? 0) + c.green.n };
  return out;
}

/** Current progress towards a challenge goal from the live run. */
export function goalProgress(c: Challenge, s: RunStats, live: { shotScore: number; won: boolean; aced: boolean }) {
  switch (c.goal) {
    case 'combo': return s.maxCombo;
    case 'shotScore': return Math.max(s.biggestShot, live.shotScore);
    case 'longShots': return s.longShots;
    case 'bucket': return s.bucket;
    case 'coinWin': return s.coinWins;
    case 'purple': return s.purple;
    case 'powers': return s.powers;
    case 'bankShots': return s.bankShots;
    case 'freeBalls': return s.freeBalls;
    case 'jackpot': return live.won && s.bowl >= 100000 ? 1 : 0;
    case 'win': return live.won ? 1 : 0;
    case 'aced': return live.won && live.aced ? 1 : 0;
    case 'shields': return s.shields;
  }
}
export const goalLabel = (c: Challenge, v: number) => c.goal === 'shotScore' ? `${Math.min(v, c.n).toLocaleString()} / ${c.n.toLocaleString()}` : `${Math.min(v, c.n)} / ${c.n}`;

// ---------------- achievements ----------------
export interface Achievement {
  id: string;
  name: string;
  desc: string;
  /** level index for level achievements, undefined for grove-wide ones */
  level?: number;
  /** whether this run (with the totals already updated) unlocks it */
  check(p: SaveSlot, r: RunResult): boolean;
  /** progress for counter achievements: [current, goal] */
  progress?(p: SaveSlot): [number, number];
}

const lv = (i: number) => LEVELS[i].name;
const won = (r: RunResult, i: number) => r.won && r.level === i;

const SIGNATURE: Omit<Achievement, 'level'>[] = [
  { id: 'sig-0', name: 'Meadow Sprint', desc: `Clear ${lv(0)} with at most 6 shots.`, check: (_, r) => won(r, 0) && r.stats.shots <= 6 },
  { id: 'sig-1', name: 'Ring Dancer', desc: `Hit 15 pegs with one ball in ${lv(1)}.`, check: (_, r) => r.level === 1 && r.stats.maxCombo >= 15 },
  { id: 'sig-2', name: 'Lantern Lighter', desc: `Hit the purple peg 3 times in one visit to ${lv(2)}.`, check: (_, r) => r.level === 2 && r.stats.purple >= 3 },
  { id: 'sig-3', name: 'Bucket Bouncer', desc: `Catch 3 balls in the bucket in one visit to ${lv(3)}.`, check: (_, r) => r.level === 3 && r.stats.bucket >= 3 },
  { id: 'sig-4', name: 'Lagoon Long Shot', desc: `Make 2 long shots in one visit to ${lv(4)}.`, check: (_, r) => r.level === 4 && r.stats.longShots >= 2 },
  { id: 'sig-5', name: 'Firefly Frenzy', desc: `Score 40,000 with a single ball in ${lv(5)}.`, check: (_, r) => r.level === 5 && r.stats.biggestShot >= 40000 },
  { id: 'sig-6', name: 'Moonlit Ricochet', desc: `Make 3 bank shots in one visit to ${lv(6)}.`, check: (_, r) => r.level === 6 && r.stats.bankShots >= 3 },
  { id: 'sig-7', name: 'Head in the Clouds', desc: `Earn 3 free balls in one visit to ${lv(7)}.`, check: (_, r) => r.level === 7 && r.stats.freeBalls >= 3 },
  { id: 'sig-8', name: 'Gem Cutter', desc: `Hit 12 pegs with one ball in ${lv(8)}.`, check: (_, r) => r.level === 8 && r.stats.maxCombo >= 12 },
  { id: 'sig-9', name: 'Thaw', desc: `Clear ${lv(9)} with at least 4 balls to spare.`, check: (_, r) => won(r, 9) && r.stats.ballBonus >= 4 * 10000 },
  { id: 'sig-10', name: 'Wishing Star', desc: `Trigger a hero power twice in one visit to ${lv(10)}.`, check: (_, r) => r.level === 10 && r.stats.powers >= 2 },
  { id: 'sig-11', name: 'Bullseye', desc: `Make a long shot in ${lv(11)}.`, check: (_, r) => r.level === 11 && r.stats.longShots >= 1 },
  { id: 'sig-12', name: 'Gladiator', desc: `Hit 15 pegs with one ball in ${lv(12)}.`, check: (_, r) => r.level === 12 && r.stats.maxCombo >= 15 },
  { id: 'sig-13', name: 'Rockslide', desc: `Score 50,000 with a single ball in ${lv(13)}.`, check: (_, r) => r.level === 13 && r.stats.biggestShot >= 50000 },
  { id: 'sig-14', name: 'Crown of the Grove', desc: `Earn all 3 stars in ${lv(14)}.`, check: (_, r) => won(r, 14) && r.score >= STAR_GOALS[2] },
  { id: 'sig-15', name: 'Reef Runner', desc: `Catch 2 balls in the bucket in one visit to ${lv(15)}.`, check: (_, r) => r.level === 15 && r.stats.bucket >= 2 },
  { id: 'sig-16', name: 'Windfall', desc: `Score 40,000 with a single ball in ${lv(16)}.`, check: (_, r) => r.level === 16 && r.stats.biggestShot >= 40000 },
  { id: 'sig-17', name: 'Shieldbreaker', desc: `Shatter 25 crystal shields in one visit to ${lv(17)}.`, check: (_, r) => r.level === 17 && (r.stats.shields ?? 0) >= 25 },
  { id: 'sig-18', name: 'Toadstool Topper', desc: `Clear ${lv(18)} with at most 7 balls.`, check: (_, r) => won(r, 18) && r.stats.shots <= 7 },
  { id: 'sig-19', name: 'Thaw', desc: `Shatter 12 ice shields in one visit to ${lv(19)}.`, check: (_, r) => r.level === 19 && (r.stats.shields ?? 0) >= 12 },
];

const levelAch: Achievement[] = LEVELS.flatMap((_, i) => [
  { id: `sweep-${i}`, level: i, name: 'Aced', desc: `Hit every peg in ${lv(i)}.`, check: (_p: SaveSlot, r: RunResult) => won(r, i) && r.aced },
  { id: `jackpot-${i}`, level: i, name: 'Jackpot', desc: `Land the Grand Finale ball in the 100K bowl in ${lv(i)}.`, check: (_p: SaveSlot, r: RunResult) => won(r, i) && r.stats.bowl >= 100000 },
  { ...SIGNATURE[i], level: i },
]);

const count = (n: number, get: (p: SaveSlot) => number) => ({
  check: (p: SaveSlot) => get(p) >= n,
  progress: (p: SaveSlot): [number, number] => [Math.min(n, get(p)), n],
});

const groveAch: Achievement[] = [
  { id: 'first-light', name: 'First Light', desc: 'Clear your first level.', ...count(1, (p) => Object.values(p.herotrail.cleared).filter(Boolean).length) },
  { id: 'grove-saved', name: 'Grove Saved', desc: `Clear all ${LEVELS.length} levels.`, ...count(LEVELS.length, (p) => LEVELS.filter((_, i) => p.herotrail.cleared[i]).length) },
  { id: 'rising-star', name: 'Rising Star', desc: 'Collect 10 stars.', ...count(10, totalStars) },
  { id: 'constellation', name: 'Constellation', desc: 'Earn all 3 stars on every level.', ...count(LEVELS.length * 3, totalStars) },
  { id: 'spotless-grove', name: 'Spotless Grove', desc: 'Get Aced on every level.', ...count(LEVELS.length, (p) => LEVELS.filter((_, i) => p.achievements[`sweep-${i}`] || p.herotrail.aced[i]).length) },
  { id: 'chain-20', name: 'Chain Lightning', desc: 'Hit 20 pegs with a single ball.', check: (_, r) => r.stats.maxCombo >= 20 },
  { id: 'big-75k', name: 'Big Shot', desc: 'Score 75,000 with a single ball.', check: (_, r) => r.stats.biggestShot >= 75000 },
  { id: 'eagle-eye', name: 'Eagle Eye', desc: 'Make 10 long shots.', ...count(10, (p) => p.stats.longShots) },
  { id: 'banker', name: 'Banker', desc: 'Make 25 bank shots off the walls.', ...count(25, (p) => p.stats.bankShots) },
  { id: 'bucket-brigade', name: 'Bucket Brigade', desc: 'Catch 25 balls in the bucket.', ...count(25, (p) => p.stats.bucket) },
  { id: 'lucky-charm', name: 'Lucky Charm', desc: 'Win 5 lucky coin tosses.', ...count(5, (p) => p.stats.coinWins) },
  { id: 'violet-hour', name: 'Violet Hour', desc: 'Hit 25 purple pegs.', ...count(25, (p) => p.stats.purple) },
  { id: 'power-player', name: 'Power Player', desc: 'Trigger 50 hero powers.', ...count(50, (p) => p.stats.powers) },
  { id: 'peg-popper', name: 'Peg Popper', desc: 'Hit 2,000 pegs.', ...count(2000, (p) => p.stats.pegs) },
  { id: 'jackpot-hunter', name: 'Jackpot Hunter', desc: 'Hit the 100K bowl in 3 different levels.', ...count(3, (p) => p.stats.jackpotStages.length) },
  { id: 'fellowship', name: 'Fellowship', desc: `Clear a level with each of the ${HEROES.length} heroes.`, ...count(HEROES.length, (p) => p.stats.heroWins.length) },
  { id: 'challenger', name: 'Challenger', desc: 'Complete a challenge.', ...count(1, (p) => Object.keys(p.challenges).length) },
  { id: 'champion', name: 'Challenge Champion', desc: 'Complete every challenge.', ...count(CHALLENGES.length, (p) => Object.keys(p.challenges).length) },
  { id: 'one-ball', name: 'One-Ball Wonder', desc: 'Clear a level with a single ball.', check: (_, r) => r.won && r.stats.shots === 1 },
  { id: 'thrifty', name: 'Sharpshooter', desc: 'Clear a level with 3 balls or fewer.', check: (_, r) => r.won && r.stats.shots > 0 && r.stats.shots <= 3 },
];

export const ACHIEVEMENTS: Achievement[] = [...groveAch, ...levelAch];

/** Fold a finished run into the profile; returns the achievements it unlocked. */
export function recordRun(p: SaveSlot, r: RunResult): Achievement[] {
  const t = p.stats, s = r.stats;
  addStats(p, s, r.hero, r.won);
  countGame(p, r.mode ?? 'herotrail', r.won);
  if (r.won) {
    if (s.bowl >= 100000 && !t.jackpotStages.includes(r.level)) t.jackpotStages.push(r.level);
    if (r.aced) p.herotrail.aced[r.level] = true;
  }
  if (r.challenge?.done && !p.challenges[r.challenge.id]) p.challenges[r.challenge.id] = Date.now();
  if (r.endless) {
    const e = p.endless;
    e.best = Math.max(e.best, r.endless.score);
    e.waves = Math.max(e.waves, r.endless.waves);
  }
  const fresh: Achievement[] = [];
  // two passes: grove-wide achievements can depend on level ones unlocked by this very run
  for (let pass = 0; pass < 2; pass++) {
    for (const a of ACHIEVEMENTS) {
      if (p.achievements[a.id]) continue;
      if (a.check(p, r)) { p.achievements[a.id] = Date.now(); fresh.push(a); }
    }
  }
  return fresh;
}

/** Unlock counter achievements the profile already qualifies for (e.g. progress made before they existed). */
export function syncAchievements(p: SaveSlot): Achievement[] {
  const fresh: Achievement[] = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const a of ACHIEVEMENTS) {
      if (p.achievements[a.id] || !a.progress) continue;
      const [c, n] = a.progress(p);
      if (c >= n) { p.achievements[a.id] = Date.now(); fresh.push(a); }
    }
  }
  return fresh;
}
