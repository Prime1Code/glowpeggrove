// Boss levels: a big peg with hit points in the middle of the field. Every ball contact hurts it once (an Emberball
// too), every orange peg lit sends a spark for two more, and each third of its health lost makes it rage.
// They end a Wildwood Run and are the maps of co-op. Their fields are level files (src/data/levels, 100–… and 200–…).

import { ALL_LEVELS, LEVELS, type LevelDef } from './levels';
import { LevelFile } from './levelfile';

/** boss hit points added per mastery tier */
export const MASTERY_HP = 6;
/** hit points of the first co-op map's boss, and how many more each further map brings */
export const COOP_HP = 60, COOP_HP_STEP = 4;
/** each of two bosses on one map gets this many more per mastery tier */
export const MASTERY_HP_TWIN = 5;
/** A co-op boss's hit points: 60 on the first map, +4 on each further map, +6 per mastery tier; two bosses share the
 *  map's Normal hit points and each gets +5 per mastery tier. */
export function coopHp(map: number, masteryTier: number, bosses = 1) {
  const base = COOP_HP + COOP_HP_STEP * map;
  return bosses > 1 ? Math.round(base / bosses) + MASTERY_HP_TWIN * masteryTier : base + MASTERY_HP * masteryTier;
}

/** Wildwood Run finales (the run's own balls are used). */
export const BOSS_LEVELS: LevelDef[] = LevelFile.range(ALL_LEVELS, 100);
/** Co-op maps: tougher bosses; each player brings their own balls (twice as many against two bosses). */
export const COOP_LEVELS: LevelDef[] = LevelFile.range(ALL_LEVELS, 200);

/** Whether a level has a boss. */
export function isBossLevel(l: LevelDef) {
  return l.pegs.some((p) => p.boss);
}

/** Any level by id: Hero Trail levels (0…), Wildwood bosses (100…), co-op maps (200…). */
export function levelById(id: number): LevelDef {
  if (id >= 200) return COOP_LEVELS[id - 200] ?? COOP_LEVELS[0];
  if (id >= 100) return BOSS_LEVELS[id - 100] ?? BOSS_LEVELS[0];
  return LEVELS[id] ?? LEVELS[0];
}

// ---------------- co-op mastery ----------------
// Three stars on a co-op map open its mastery tiers, one after the other (three stars on a tier open the next).
// Each tier: more hit points, and every boss also uses a skill on its own every few shots (every 4th at tier I, then
// one shot sooner per mastery tier, at most every 2nd shot), one red peg more per fight (on every map, its wheel
// fairer: two good mods in three), and from tier II one green peg more.
export const MASTERY_MAX = 3;
export const MASTERY_NAMES = ['Normal', 'Mastery I', 'Mastery II', 'Mastery III'];
/** a mastery boss acts on its own every this many shots */
export const masteryEvery = (m: number) => Math.max(2, 5 - m);
const mastered = new Map<string, LevelDef>();
/** A co-op map at a mastery tier (the same object each time, so per-tier caches keep working). */
export function coopLevel(id: number, m = 0): LevelDef {
  const L = levelById(id);
  if (id < 200 || m <= 0) return L;
  m = Math.min(MASTERY_MAX, m);
  const key = `${id}:${m}`;
  let out = mastered.get(key);
  if (!out) {
    const pegs = L.pegs.map((p) => {
      if (!p.boss) return p;
      return { ...p, boss: { ...p.boss, hp: coopHp(id - 200, m, L.pegs.filter((q) => q.boss).length), every: masteryEvery(m) } };
    });
    out = { ...L, pegs, stars: L.masteryStars?.[m - 1] ?? L.stars, red: (L.red ?? 0) + m, green: m >= 2 ? 1 : 0, masteryTier: m };
    mastered.set(key, out);
  }
  return out;
}
