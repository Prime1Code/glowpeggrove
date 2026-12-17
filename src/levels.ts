// Levels: what a level is, and the levels of the game, read from their files. World units: the field is 20 wide x 15
// tall, y points up, origin bottom-left.

import { LevelFile } from './levelfile';

export const FIELD_W = 20;
export const FIELD_H = 15;

export type Motion =
  | { type: 'orbit'; cx: number; cy: number; speed: number } // rad/s around a centre
  | { type: 'slide'; dx: number; dy: number; period: number; phase?: number }; // sinusoidal offset

export interface PegDef {
  x: number;
  y: number;
  shape: 'round' | 'brick';
  angle?: number; // brick rotation (rad)
  len?: number; // brick length
  bend?: number; // brick curvature radius (centre on the brick's local +y side if > 0); 0/undefined = straight
  motion?: Motion;
  /** crystal shield: the first ball contact only shatters the shield, a second one lights the peg */
  shield?: boolean;
  /** a boss: a big peg with hit points that is never lit; every ball contact hurts it (see bosses.ts) */
  boss?: BossDef;
}

/** A boss peg. `rage` is what it does each time it loses another third of its hit points. */
export interface BossDef {
  name: string;
  hp: number;
  /** radius (a normal peg has 0.24) */
  r: number;
  /** body colour (0..1) */
  color: [number, number, number];
  /** co-op mastery: besides raging at each third of its health, it uses a skill every so many shots */
  every?: number;
}

/** A boss skill: every boss has all of them and uses one per skill call (see BOSS_SKILLS in game/rules.ts). */
export type BossAbility = 'shields' | 'regrow' | 'armor' | 'shuffle' | 'heal'
  // curses on the next shot (mastery)
  | 'fog' | 'shrink' | 'racing' | 'leaky'
  // crystal shields on pegs all over the field (mastery)
  | 'crystals';

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  heroId: string;
  theme: { bg: 'meadow' | 'fairy' | 'ember' | 'quarry' | 'lagoon' | 'cavern' | 'falls' | 'peaks' | 'grotto' | 'frost' | 'pines' | 'isles' | 'colosseum' | 'canyon' | 'summit' | 'reef' | 'windmill' | 'warden' | 'manor' | 'frostmill'; sky1: [number, number, number]; sky2: [number, number, number]; hill: [number, number, number]; accent: [number, number, number]; moon: number; variant: number };
  orangeCount: number;
  balls: number;
  /** score needed for 1, 2 and 3 stars (the level must be cleared) */
  stars: [number, number, number];
  pegs: PegDef[];
  /** co-op: red pegs on the level (one at a time; each gives the next shot a mod) */
  red?: number;
  /** green pegs on top of the usual two (co-op mastery, some challenges) */
  green?: number;
  /** co-op mastery tier (0 = the map as it is) */
  masteryTier?: number;
  /** co-op: score needed for 1, 2 and 3 stars at Mastery I, II and III */
  masteryStars?: [number, number, number][];
}

/** Score needed for 1, 2 and 3 stars, the same on every level. */
export const STAR_GOALS: [number, number, number] = [60000, 130000, 220000];

// The levels themselves are files, one per level, in src/data/levels (see LevelFile in levelfile.ts): Hero Trail
// 000–019, the Wildwood bosses 100–…, the Co-op maps 200–…. They are bundled with the game when it is built.
const files = import.meta.glob<unknown>('./data/levels/*.json', { eager: true, import: 'default' });
/** every level of the game, sorted by id */
export const ALL_LEVELS: LevelDef[] = LevelFile.readAll(files);
/** the Hero Trail */
export const LEVELS: LevelDef[] = LevelFile.range(ALL_LEVELS, 0);
