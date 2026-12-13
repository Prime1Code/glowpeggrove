// Level files: every level is a JSON file in src/data/levels (Hero Trail 000–099, Wildwood bosses 100–199, Co-op
// maps 200–299). LevelFile reads one (checking every field, with the file's name and the field in each error) and
// writes one in the same layout each time: the level's fields one per line, one peg per line. Numbers are kept to
// the last digit, so a level plays (and its replays play back) exactly as before it was a file.

import type { BossDef, LevelDef, Motion, PegDef } from './levels';

/** the version of the level file layout */
export const LEVEL_FORMAT = 1;

const THEMES = ['meadow', 'fairy', 'ember', 'quarry', 'lagoon', 'cavern', 'falls', 'peaks', 'grotto', 'frost', 'pines', 'isles', 'colosseum', 'canyon', 'summit', 'reef', 'windmill', 'warden', 'manor', 'frostmill'] as const;

/** the fields of a level file, in the order they are written */
const LEVEL_KEYS = ['format', 'id', 'name', 'subtitle', 'heroId', 'theme', 'orangeCount', 'balls', 'stars', 'masteryStars', 'red', 'green', 'pegs'] as const;
const THEME_KEYS = ['bg', 'sky1', 'sky2', 'hill', 'accent', 'moon', 'variant'] as const;
const PEG_KEYS = ['x', 'y', 'shape', 'angle', 'len', 'bend', 'motion', 'shield', 'boss'] as const;
const ORBIT_KEYS = ['type', 'cx', 'cy', 'speed'] as const;
const SLIDE_KEYS = ['type', 'dx', 'dy', 'period', 'phase'] as const;
const BOSS_KEYS = ['name', 'hp', 'r', 'color', 'every'] as const;

/** A level file could not be read: `where` names the file and the field. */
export class LevelFileError extends Error {
  constructor(readonly where: string, msg: string) {
    super(`${where}: ${msg}`);
  }
}

type Obj = Record<string, unknown>;

export class LevelFile {
  /** Reads a level from a file's text (or its parsed JSON). `name` is the file's name, for the errors. */
  static read(src: string | unknown, name = 'level'): LevelDef {
    let data: unknown = src;
    if (typeof src === 'string') {
      try { data = JSON.parse(src); } catch (e) { throw new LevelFileError(name, `not JSON (${(e as Error).message})`); }
    }
    return new Reader(name).level(data);
  }

  /** Reads all level files (name → text or parsed JSON) and sorts them by id. Ids must be unique. */
  static readAll(files: Record<string, unknown>): LevelDef[] {
    const out = Object.entries(files).map(([name, src]) => LevelFile.read(src, name));
    out.sort((a, b) => a.id - b.id);
    for (let i = 1; i < out.length; i++) if (out[i].id === out[i - 1].id) throw new LevelFileError('levels', `two files have the id ${out[i].id}`);
    return out;
  }

  /** The levels whose ids run from `from` (Hero Trail 0, Wildwood bosses 100, Co-op 200), without a gap. */
  static range(levels: LevelDef[], from: number): LevelDef[] {
    const out = levels.filter((l) => l.id >= from && l.id < from + 100);
    out.forEach((l, i) => { if (l.id !== from + i) throw new LevelFileError('levels', `level ${from + i} is missing (the ids from ${from} must run without a gap)`); });
    return out;
  }

  /** The file's text for a level (what `read` reads back as the same level). */
  static write(level: LevelDef): string {
    new Reader(`level ${level.id}`).level({ format: LEVEL_FORMAT, ...level });
    const lines: string[] = [];
    const L = level as unknown as Obj;
    for (const k of LEVEL_KEYS) {
      if (k === 'format') { lines.push(`  "format": ${LEVEL_FORMAT}`); continue; }
      if (L[k] === undefined) continue;
      if (k === 'pegs') {
        const pegs = level.pegs.map((p) => `    ${json(p, PEG_KEYS)}`);
        lines.push(`  "pegs": [\n${pegs.join(',\n')}\n  ]`);
      } else lines.push(`  ${JSON.stringify(k)}: ${k === 'theme' ? json(level.theme, THEME_KEYS) : json(L[k])}`);
    }
    return `{\n${lines.join(',\n')}\n}\n`;
  }

  /** The file name for a level: its id (three digits) and its name, e.g. `000-mossy-meadow.json`. */
  static fileName(level: LevelDef): string {
    const slug = level.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return `${String(level.id).padStart(3, '0')}-${slug}.json`;
  }
}

/** JSON on one line, with an object's keys in the given order (nested pegs' motion and boss in theirs). */
function json(v: unknown, keys?: readonly string[]): string {
  if (Array.isArray(v)) return `[${v.map((x) => json(x)).join(', ')}]`;
  if (v && typeof v === 'object') {
    const o = v as Obj;
    const order = keys ?? ('type' in o ? (o.type === 'orbit' ? ORBIT_KEYS : SLIDE_KEYS) : 'hp' in o ? BOSS_KEYS : Object.keys(o));
    const parts = order.filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}: ${json(o[k])}`);
    return `{ ${parts.join(', ')} }`;
  }
  return JSON.stringify(v);
}

/** Checks a level's data field by field and builds the LevelDef (only the known fields, none left undefined). */
class Reader {
  constructor(private file: string) {}

  private fail(where: string, msg: string): never {
    throw new LevelFileError(where ? `${this.file} ${where}` : this.file, msg);
  }
  private obj(v: unknown, where: string, keys: readonly string[]): Obj {
    if (!v || typeof v !== 'object' || Array.isArray(v)) this.fail(where, 'must be an object');
    const o = v as Obj;
    for (const k of Object.keys(o)) if (!keys.includes(k)) this.fail(where, `unknown field "${k}" (known: ${keys.join(', ')})`);
    return o;
  }
  private num(v: unknown, where: string, opt: { int?: boolean; min?: number; max?: number } = {}): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) this.fail(where, 'must be a number');
    if (opt.int && !Number.isInteger(v)) this.fail(where, 'must be a whole number');
    if (opt.min !== undefined && v < opt.min) this.fail(where, `must be at least ${opt.min}`);
    if (opt.max !== undefined && v > opt.max) this.fail(where, `must be at most ${opt.max}`);
    return v;
  }
  private str(v: unknown, where: string): string {
    if (typeof v !== 'string') this.fail(where, 'must be a text');
    return v;
  }
  private nums<N extends number>(v: unknown, where: string, n: N, opt: { int?: boolean; min?: number; max?: number } = {}): number[] {
    if (!Array.isArray(v) || v.length !== n) this.fail(where, `must be a list of ${n} numbers`);
    return v.map((x, i) => this.num(x, `${where}[${i}]`, opt));
  }

  level(v: unknown): LevelDef {
    const o = this.obj(v, '', LEVEL_KEYS);
    if (o.format !== LEVEL_FORMAT) this.fail('format', `must be ${LEVEL_FORMAT} (this build reads level files of format ${LEVEL_FORMAT})`);
    const t = this.obj(o.theme, 'theme', THEME_KEYS);
    if (!THEMES.includes(t.bg as typeof THEMES[number])) this.fail('theme.bg', `must be one of ${THEMES.join(', ')}`);
    const colour = (k: string) => this.nums(t[k], `theme.${k}`, 3, { min: 0, max: 1 }) as [number, number, number];
    const out: LevelDef = {
      id: this.num(o.id, 'id', { int: true, min: 0 }),
      name: this.str(o.name, 'name'),
      subtitle: this.str(o.subtitle, 'subtitle'),
      heroId: this.str(o.heroId, 'heroId'),
      theme: { bg: t.bg as LevelDef['theme']['bg'], sky1: colour('sky1'), sky2: colour('sky2'), hill: colour('hill'), accent: colour('accent'), moon: this.num(t.moon, 'theme.moon'), variant: this.num(t.variant, 'theme.variant', { int: true, min: 0 }) },
      orangeCount: this.num(o.orangeCount, 'orangeCount', { int: true, min: 0 }),
      balls: this.num(o.balls, 'balls', { int: true, min: 1 }),
      stars: this.nums(o.stars, 'stars', 3, { min: 0 }) as [number, number, number],
      pegs: [],
    };
    if (o.masteryStars !== undefined) {
      if (!Array.isArray(o.masteryStars)) this.fail('masteryStars', 'must be a list of star goals ([1★, 2★, 3★] per mastery tier)');
      out.masteryStars = o.masteryStars.map((s, i) => this.nums(s, `masteryStars[${i}]`, 3, { min: 0 }) as [number, number, number]);
    }
    if (o.red !== undefined) out.red = this.num(o.red, 'red', { int: true, min: 0 });
    if (o.green !== undefined) out.green = this.num(o.green, 'green', { int: true, min: 0 });
    if (!Array.isArray(o.pegs) || !o.pegs.length) this.fail('pegs', 'must be a list of pegs');
    out.pegs = o.pegs.map((p, i) => this.peg(p, `pegs[${i}]`));
    return out;
  }

  private peg(v: unknown, w: string): PegDef {
    const o = this.obj(v, w, PEG_KEYS);
    if (o.shape !== 'round' && o.shape !== 'brick') this.fail(`${w}.shape`, 'must be "round" or "brick"');
    const p: PegDef = { x: this.num(o.x, `${w}.x`), y: this.num(o.y, `${w}.y`), shape: o.shape };
    if (o.angle !== undefined) p.angle = this.num(o.angle, `${w}.angle`);
    if (o.len !== undefined) p.len = this.num(o.len, `${w}.len`, { min: 0 });
    if (o.bend !== undefined) p.bend = this.num(o.bend, `${w}.bend`);
    if (o.motion !== undefined) p.motion = this.motion(o.motion, `${w}.motion`);
    if (o.shield !== undefined) {
      if (typeof o.shield !== 'boolean') this.fail(`${w}.shield`, 'must be true or false');
      p.shield = o.shield;
    }
    if (o.boss !== undefined) p.boss = this.boss(o.boss, `${w}.boss`);
    return p;
  }

  private motion(v: unknown, w: string): Motion {
    const type = (v as Obj | null)?.type;
    if (type === 'orbit') {
      const o = this.obj(v, w, ORBIT_KEYS);
      return { type, cx: this.num(o.cx, `${w}.cx`), cy: this.num(o.cy, `${w}.cy`), speed: this.num(o.speed, `${w}.speed`) };
    }
    if (type === 'slide') {
      const o = this.obj(v, w, SLIDE_KEYS);
      const m: Motion = { type, dx: this.num(o.dx, `${w}.dx`), dy: this.num(o.dy, `${w}.dy`), period: this.num(o.period, `${w}.period`, { min: 0 }) };
      if (o.phase !== undefined) m.phase = this.num(o.phase, `${w}.phase`);
      return m;
    }
    return this.fail(`${w}.type`, 'must be "orbit" or "slide"');
  }

  private boss(v: unknown, w: string): BossDef {
    const o = this.obj(v, w, BOSS_KEYS);
    const b: BossDef = { name: this.str(o.name, `${w}.name`), hp: this.num(o.hp, `${w}.hp`, { min: 1 }), r: this.num(o.r, `${w}.r`, { min: 0 }), color: this.nums(o.color, `${w}.color`, 3, { min: 0, max: 1 }) as [number, number, number] };
    if (o.every !== undefined) b.every = this.num(o.every, `${w}.every`, { int: true, min: 1 });
    return b;
  }
}
