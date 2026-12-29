// The Rival Trail: all eleven heroes, one after the other, each played by the computer. A match is a duel of two rounds
// with a house rule for both players; a rival beaten opens the next. What a profile has reached is in its save
// (`SaveSlot.rivals`: hero id -> stars, 1 to 3, and the highest mastery tier won with three stars).

import type { Mods } from './game/mods';
import type { SaveSlot } from './storage';
import { MASTERY_MAX, MASTERY_NAMES } from './bosses';
import { STRENGTHS } from './rivals';
import { DUEL_BALLS } from './viewshared';

/** A rule that holds for both players of a match. `timer`: seconds per shot. `wheel`: another rule is drawn before
 *  each round. */
export interface HouseRule { id: string; short: string; slice: string; text: string; mods?: Partial<Mods>; timer?: number; wheel?: true }
export interface Station { hero: string; /** Hero Trail level (index) */ level: number; /** evens out what its character, power and house rule bring or cost it: factor on the shots it thinks through (1) */ think?: number; quote: string; rule: HouseRule }

export const STATIONS: Station[] = [
  { hero: 'thistle', level: 0, think: 1.25, quote: 'The longest way to a peg is the most beautiful one.',
    rule: { id: 'long', short: 'Long Shots count double', slice: 'Long Shots', text: 'Fly far between two orange pegs: every Long Shot pays twice.', mods: { trickMult: { longShot: 2 } } } },
  { hero: 'lumi', level: 1, quote: 'No hurry. Let it dance.',
    rule: { id: 'slow', short: 'Balls fall slower', slice: 'Slow Balls', text: 'Every ball falls as if through water, and touches more on its way.', mods: { gravity: 0.8 } } },
  { hero: 'mossbeard', level: 5, quote: 'What grows green helps whoever finds it first.',
    rule: { id: 'green', short: 'One more green peg', slice: 'Green Peg', text: 'Three green pegs instead of two: one more power for whoever hits it.', mods: { extraGreen: 1 } } },
  { hero: 'grumble', level: 3, think: 1.25, quote: 'So many pegs. I like it.',
    rule: { id: 'bomb', short: 'Two bomb pegs', slice: 'Bomb Pegs', text: 'Two bomb pegs lie on the field. They light everything around them.', mods: { bomb: 2 } } },
  { hero: 'bog', level: 4, think: 1.5, quote: 'Patience. The bucket always comes back.',
    rule: { id: 'wide', short: 'Wider bucket', slice: 'Wide Bucket', text: 'The bucket is wider: more balls come back, for both of you.', mods: { bucketScale: 1.4 } } },
  { hero: 'fennick', level: 11, think: 1.5, quote: 'A wall is only a target you have not used yet.',
    rule: { id: 'bank', short: 'Bank Shots count double', slice: 'Bank Shots', text: 'Off the wall and into an orange peg: every Bank Shot pays twice.', mods: { trickMult: { bankShot: 2 } } } },
  { hero: 'nyx', level: 6, quote: 'Every orange peg you leave me is mine.',
    rule: { id: 'orange', short: 'Orange pegs count double', slice: 'Orange Pegs', text: 'Every orange peg pays twice, so plan your round around them.', mods: { orangeMult: 2 } } },
  { hero: 'starmane', level: 10, think: 0.75, quote: 'Two jewels in the sky tonight. One of them is yours, perhaps.',
    rule: { id: 'purple', short: 'Two purple pegs', slice: 'Purple Pegs', text: 'Two purple pegs wander over the field instead of one.', mods: { extraPurple: 1 } } },
  { hero: 'ember', level: 13, quote: 'Think later. Shoot now!',
    rule: { id: 'timer', short: '10 seconds per shot', slice: '10 Seconds', text: 'After ten seconds the ball leaves by itself, wherever you aim.', timer: 10 } },
  { hero: 'brine', level: 15, quote: 'Heavy sea today. Hold on to your bucket!',
    rule: { id: 'fast', short: 'Bucket twice as fast', slice: 'Fast Bucket', text: 'The bucket races from wall to wall at twice its speed.', mods: { bucketSpeed: 2 } } },
  { hero: 'roxy', level: 16, quote: 'I never know what comes next. Isn\'t that wonderful?',
    rule: { id: 'wheel', short: 'Wheel spin before each round', slice: '', text: 'Before each round the wheel picks the rule of one of the other ten rivals.', wheel: true } },
];
/** the rules Roxy's wheel can stop at */
export const WHEEL_RULES = STATIONS.map((s) => s.rule).filter((r) => !r.wheel);
/** the rule a round is played by: the station's own, or one drawn by the wheel (never the last round's again) */
export function roundRule(s: Station, last?: HouseRule): HouseRule {
  if (!s.rule.wheel) return s.rule;
  const pool = WHEEL_RULES.filter((r) => r !== last);
  return pool[Math.floor(Math.random() * pool.length)];
}

/** the stars a profile has from a rival (0: not beaten yet) */
export function rivalStars(p: SaveSlot | null, hero: string): number {
  const n = (p?.rivals?.stars as Record<string, unknown> | undefined)?.[hero];
  return typeof n === 'number' && n >= 1 ? Math.min(3, Math.floor(n)) : 0;
}
export const allRivalsBeaten = (p: SaveSlot | null) => STATIONS.every((s) => rivalStars(p, s.hero) > 0);
/** the highest mastery tier won with three stars against a rival (0: Hard, -1: none) */
export function rivalMasteryDone(p: SaveSlot | null, hero: string): number {
  const n = (p?.rivals?.mastery as Record<string, unknown> | undefined)?.[hero];
  return typeof n === 'number' && n >= 0 ? Math.min(MASTERY_MAX, Math.floor(n)) : -1;
}
/** the highest mastery tier open against a rival: three stars on Hard open the first, three stars on a tier the next */
export const rivalMasteryOpen = (p: SaveSlot | null, hero: string) => Math.min(MASTERY_MAX, rivalMasteryDone(p, hero) + 1);
/** station i can be played: the first, every rival beaten and the one after them */
export const stationOpen = (p: SaveSlot | null, i: number) => i === 0 || rivalStars(p, STATIONS[i].hero) > 0 || rivalStars(p, STATIONS[i - 1].hero) > 0;
/** What a match can be played at: Easy, Medium and Hard, always open, then Mastery I to III. `shots`: how many a rival
 *  thinks through; `extra`: balls it has more than the player each round; `star`: the third star asks for so many times
 *  its points (below 2 in a match with both rounds won). Every rival is about equally strong at the same level (measured in
 *  the rival lab, mode `trail`): only the level makes a match harder. */
export interface TrailLevel { name: string; shots: number; extra: number; star: number }
export const TRAIL_LEVELS: TrailLevel[] = [
  ...STRENGTHS.map(({ name, shots }, i) => ({ name, shots, extra: 0, star: i < 2 ? 2 : 1.5 })),
  { name: MASTERY_NAMES[1], shots: 20, extra: 0, star: 1.25 },
  { name: MASTERY_NAMES[2], shots: 24, extra: 1, star: 1.1 },
  { name: MASTERY_NAMES[3], shots: 28, extra: 1, star: 1.1 },
];
/** the mastery tier of a level (0: Easy to Hard) and the level of a mastery tier (0: Hard) */
export const tierOf = (level: number) => Math.max(0, level - HARD);
export const HARD = STRENGTHS.length - 1;
export const trailShots = (s: Station, level: number) => Math.round(TRAIL_LEVELS[level].shots * (s.think ?? 1));
/** balls per round of [player, rival] at a mastery tier (a replay knows the tier) */
export const trailBalls = (tier: number): [number, number] => [DUEL_BALLS, DUEL_BALLS + (TRAIL_LEVELS[HARD + tier]?.extra ?? 0)];
/** Stars of a match from both rounds' points [player, rival]: 1 the match won, 2 both rounds won, 3 so many times the
 *  rival's points as the level asks for. */
export function matchStars(rounds: [number, number][], level = 0): number {
  const me = rounds.reduce((a, r) => a + r[0], 0), rival = rounds.reduce((a, r) => a + r[1], 0), { star } = TRAIL_LEVELS[level];
  if (me <= rival) return 0;
  const both = rounds.every((r) => r[0] > r[1]);
  return me >= star * rival && (both || star >= 2) ? 3 : both ? 2 : 1;
}
