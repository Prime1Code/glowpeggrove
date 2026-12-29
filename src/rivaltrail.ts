// The Rival Trail: all eleven heroes, one after the other, each played by the computer. A match is a duel of two rounds
// with a house rule for both players; a rival beaten opens the next. What a profile has reached is in its save
// (`SaveSlot.rivals`: hero id -> stars, 1 to 3, and the highest mastery tier won with three stars).

import type { Mods } from './game/mods';
import type { SaveSlot } from './storage';
import { MASTERY_MAX } from './bosses';
import { DUEL_BALLS } from './viewshared';

/** A rule that holds for both players of a match. `timer`: seconds per shot. `wheel`: another rule is drawn before
 *  each round. */
export interface HouseRule { id: string; short: string; slice: string; text: string; mods?: Partial<Mods>; timer?: number; wheel?: true }
export interface Station { hero: string; /** Hero Trail level (index) */ level: number; /** points in both rounds together for the third star, the same on every mastery tier (measured in the rival lab, mode `goal`) */ goal: number; /** evens out what its character, power and house rule bring or cost it: factor on the shots it thinks through (1) */ think?: number; quote: string; rule: HouseRule }

export const STATIONS: Station[] = [
  { hero: 'thistle', level: 0, goal: 20000, think: 1.25, quote: 'The longest way to a peg is the most beautiful one.',
    rule: { id: 'long', short: 'Long Shots count double', slice: 'Long Shots', text: 'Fly far between two orange pegs: every Long Shot pays twice.', mods: { trickMult: { longShot: 2 } } } },
  { hero: 'lumi', level: 1, goal: 25000, quote: 'No hurry. Let it dance.',
    rule: { id: 'slow', short: 'Balls fall slower', slice: 'Slow Balls', text: 'Every ball falls as if through water, and touches more on its way.', mods: { gravity: 0.8 } } },
  { hero: 'mossbeard', level: 5, goal: 30000, quote: 'What grows green helps whoever finds it first.',
    rule: { id: 'green', short: 'One more green peg', slice: 'Green Peg', text: 'Three green pegs instead of two: one more power for whoever hits it.', mods: { extraGreen: 1 } } },
  { hero: 'grumble', level: 3, goal: 20000, think: 1.25, quote: 'So many pegs. I like it.',
    rule: { id: 'bomb', short: 'Two bomb pegs', slice: 'Bomb Pegs', text: 'Two bomb pegs lie on the field. They light everything around them.', mods: { bomb: 2 } } },
  { hero: 'bog', level: 4, goal: 30000, think: 1.5, quote: 'Patience. The bucket always comes back.',
    rule: { id: 'wide', short: 'Wider bucket', slice: 'Wide Bucket', text: 'The bucket is wider: more balls come back, for both of you.', mods: { bucketScale: 1.4 } } },
  { hero: 'fennick', level: 11, goal: 30000, think: 1.5, quote: 'A wall is only a target you have not used yet.',
    rule: { id: 'bank', short: 'Bank Shots count double', slice: 'Bank Shots', text: 'Off the wall and into an orange peg: every Bank Shot pays twice.', mods: { trickMult: { bankShot: 2 } } } },
  { hero: 'nyx', level: 6, goal: 25000, quote: 'Every orange peg you leave me is mine.',
    rule: { id: 'orange', short: 'Orange pegs count double', slice: 'Orange Pegs', text: 'Every orange peg pays twice, so plan your round around them.', mods: { orangeMult: 2 } } },
  { hero: 'starmane', level: 10, goal: 30000, think: 0.75, quote: 'Two jewels in the sky tonight. One of them is yours, perhaps.',
    rule: { id: 'purple', short: 'Two purple pegs', slice: 'Purple Pegs', text: 'Two purple pegs wander over the field instead of one.', mods: { extraPurple: 1 } } },
  { hero: 'ember', level: 13, goal: 30000, quote: 'Think later. Shoot now!',
    rule: { id: 'timer', short: '10 seconds per shot', slice: '10 Seconds', text: 'After ten seconds the ball leaves by itself, wherever you aim.', timer: 10 } },
  { hero: 'brine', level: 15, goal: 25000, quote: 'Heavy sea today. Hold on to your bucket!',
    rule: { id: 'fast', short: 'Bucket twice as fast', slice: 'Fast Bucket', text: 'The bucket races from wall to wall at twice its speed.', mods: { bucketSpeed: 2 } } },
  { hero: 'roxy', level: 16, goal: 25000, quote: 'I never know what comes next. Isn\'t that wonderful?',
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
/** the highest mastery tier won with three stars against a rival (0: Normal, -1: none). Three stars count as
 *  Normal won, whatever build they are from. */
export function rivalMasteryDone(p: SaveSlot | null, hero: string): number {
  const n = (p?.rivals?.mastery as Record<string, unknown> | undefined)?.[hero];
  return typeof n === 'number' && n >= 0 ? Math.min(MASTERY_MAX, Math.floor(n)) : rivalStars(p, hero) >= 3 ? 0 : -1;
}
/** the highest mastery tier open against a rival: three stars on Normal open the first, three stars on a tier the next */
export const rivalMasteryOpen = (p: SaveSlot | null, hero: string) => Math.min(MASTERY_MAX, rivalMasteryDone(p, hero) + 1);
/** station i can be played: the first, every rival beaten and the one after them */
export const stationOpen = (p: SaveSlot | null, i: number) => i === 0 || rivalStars(p, STATIONS[i].hero) > 0 || rivalStars(p, STATIONS[i - 1].hero) > 0;
/** What a match is played at, by mastery tier: 0 is Normal, the only one until the rival is beaten with three stars.
 *  `shots`: how many a rival thinks through; `extra`: balls it has more than the player each round. Every rival is about
 *  equally strong on the same tier (measured in the rival lab, mode `trail`): only the tier makes a match harder. */
export const TRAIL_TIERS: { shots: number; extra: number }[] = [
  { shots: 8, extra: 0 },
  { shots: 20, extra: 0 },
  { shots: 24, extra: 1 },
  { shots: 28, extra: 1 },
];
export const trailShots = (s: Station, tier: number) => Math.round(TRAIL_TIERS[tier].shots * (s.think ?? 1));
/** balls per round of [player, rival] at a mastery tier */
export const trailBalls = (tier: number): [number, number] => [DUEL_BALLS, DUEL_BALLS + (TRAIL_TIERS[tier]?.extra ?? 0)];
/** Stars of a match from both rounds' points [player, rival]: 1 the match won, 2 both rounds won, 3 won with the station's
 *  `goal` or more (both rounds together). */
export function matchStars(rounds: [number, number][], goal: number): number {
  const me = rounds.reduce((a, r) => a + r[0], 0), rival = rounds.reduce((a, r) => a + r[1], 0);
  if (me <= rival) return 0;
  return me >= goal ? 3 : rounds.every((r) => r[0] > r[1]) ? 2 : 1;
}
