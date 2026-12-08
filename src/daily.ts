// Daily challenge: the same stage, hero, peg layout and rule of the day for everybody, picked from the date (UTC).

import { LEVELS } from './levels';
import { HEROES } from './heroes';
import type { Mods } from './game/mods';
import { saveProfile, type SaveSlot, type DayRec } from './storage';

export interface DailyRule { id: string; name: string; desc: string; mods: Partial<Mods>; balls?: number }

export const DAILY_RULES: DailyRule[] = [
  { id: 'feather', name: 'Featherfall', desc: 'Low gravity: long, floaty shots.', mods: { gravity: 0.72 } },
  { id: 'heavy', name: 'Stone Rain', desc: 'Heavy gravity: the ball drops like a rock.', mods: { gravity: 1.3 } },
  { id: 'goldrush', name: 'Gold Rush', desc: 'Six gold pegs worth 250 each.', mods: { gold: 6 } },
  { id: 'powder', name: 'Powder Keg', desc: 'Four bomb pegs blast everything around them.', mods: { bomb: 4 } },
  { id: 'ember', name: 'Ember Hour', desc: 'Every third ball is an Emberball.', mods: { emberEvery: 3 } },
  { id: 'lazy', name: 'Lazy River', desc: 'The bucket barely moves.', mods: { bucketSpeed: 0.45 } },
  { id: 'racing', name: 'Racing Bucket', desc: 'The bucket races from side to side.', mods: { bucketSpeed: 1.9 } },
  { id: 'crystal', name: 'Crystal Day', desc: 'Ten more pegs wear crystal shields.', mods: { shieldExtra: 10 } },
  { id: 'frost', name: 'Hoarfrost', desc: 'Five ice pegs: two hits each, 300 points.', mods: { ice: 5 } },
  { id: 'portals', name: 'Fox Gates', desc: 'Three pairs of portal pegs.', mods: { portal: 3 } },
  { id: 'bloom', name: 'Bonus Bloom', desc: 'The bonus peg scores triple.', mods: { purpleMult: 3 } },
  { id: 'grove', name: 'Orange Grove', desc: 'Five more orange pegs, each worth 150.', mods: { extraOrange: 5, orangeMult: 1.5 } },
  { id: 'thrift', name: 'Thrift', desc: 'Only 7 balls, but every orange peg is worth double.', mods: { orangeMult: 2 }, balls: 7 },
  { id: 'lucky', name: 'Lucky Day', desc: 'A shot that misses everything always wins its coin toss.', mods: { luckyCoin: true } },
];

/** FNV-1a over a string: the day's seed. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export const todayUTC = () => new Date().toISOString().slice(0, 10);
export const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export interface DailySetup { date: string; seed: number; level: number; hero: string; rule: DailyRule; balls: number }

export function dailyFor(date = todayUTC()): DailySetup {
  const h = hash(`glowpeg-daily-${date}`);
  const level = h % LEVELS.length;
  const hero = HEROES[(h >>> 8) % HEROES.length].id;
  const rule = DAILY_RULES[(h >>> 16) % DAILY_RULES.length];
  return { date, seed: hash(`seed-${date}`) % 1e9, level, hero, rule, balls: rule.balls ?? LEVELS[level].balls };
}

// ---------------- records ----------------
// a profile keeps its days in its save; playing without one keeps them in the browser
type DailyBook = Record<string, { days: Record<string, DayRec> }>;
const KEY = 'glowpeg.nc.daily.v1';
const read = (): DailyBook => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
const write = (b: DailyBook) => { try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* storage full or blocked */ } };
export const profileKey = (p: SaveSlot | null) => (p ? `${p.name}|${p.created}` : 'guest');
const daysOf = (p: SaveSlot | null): Record<string, DayRec> => (p ? p.daily : read().guest?.days ?? {});

export function dailyRecord(p: SaveSlot | null, date = todayUTC()): DayRec | null {
  return daysOf(p)[date] ?? null;
}
/** Days in a row with at least one finished try, up to today (or yesterday, if today is still open). */
export function dailyStreak(p: SaveSlot | null) {
  const days = daysOf(p);
  let d = new Date(`${todayUTC()}T12:00:00Z`), n = 0;
  if (!days[todayUTC()]) d = new Date(d.getTime() - 86400000);
  while (days[d.toISOString().slice(0, 10)]) { n++; d = new Date(d.getTime() - 86400000); }
  return n;
}
/** Record a finished try; returns whether it is the day's new best. */
export function recordDaily(p: SaveSlot | null, date: string, score: number, won: boolean) {
  const b = read();
  const days = p ? p.daily : (b.guest ??= { days: {} }).days;
  const r = (days[date] ??= { best: 0, tries: 0, won: false });
  r.tries++;
  r.won ||= won;
  const best = score > r.best;
  if (best) r.best = score;
  if (p) saveProfile(); else write(b);
  return best;
}
