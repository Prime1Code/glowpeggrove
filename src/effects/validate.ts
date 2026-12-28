// Checks a relic, skill, Mastery or ball trail file (as the relic editor exports it) before it goes into src/data. Used by
// tools/import-effects.mjs; returns the problems found (none: the file can be taken as it is).

import { CLONE_DIRECTIONS, PEG_KINDS, TRICK_IDS } from '../game/mods';
import { HEROES } from '../heroes';
import { BOOST_POWERS, EFFECT_KEYS, FACTOR_TARGETS, INSTANT_OF, LEVEL_KINDS, LEVEL_TRIGGERS, REWARD_GIFTS, type Effect, type Trigger } from './types';
import { DATA_VERSIONS } from './catalog';
import { TRAIL_REWARDS } from '../balltrails';
import { TRAIL_IDS } from '../render/trailfx';

export type DataKind = keyof typeof DATA_VERSIONS;
export const FORMATS: Record<DataKind, string> = { relics: 'glowpeg-relics', skills: 'glowpeg-skills', mastery: 'glowpeg-mastery', trails: 'glowpeg-trails' };
const TRICKS: readonly string[] = [...TRICK_IDS, 'any'];
const KINDS: readonly string[] = LEVEL_KINDS;
const POWERS: readonly string[] = HEROES.map((h) => h.power);
const DIRECTIONS: readonly string[] = CLONE_DIRECTIONS;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

/** The problems of one effect block (`at`: where it is, for the message). */
export function effectProblems(e: unknown, at: string): string[] {
  const out: string[] = [];
  if (!isObj(e) || typeof e.key !== 'string') return [`${at}: an effect without a key`];
  const x = e as unknown as Effect, bad = (m: string) => out.push(`${at}: ${x.key}: ${m}`);
  if (!(EFFECT_KEYS as readonly string[]).includes(x.key)) return [`${at}: unknown effect "${x.key}"`];
  for (const k of ['n', 'mult', 'pct', 'at', 'perLevel', 'step', 'points', 'degree', 'every', 'chance', 'orN', 'orPct'] as const) if (k in x && !num(x[k])) bad(`${k} is not a number`);
  if (x.color !== undefined && x.color !== 'any' && !(PEG_KINDS as readonly string[]).includes(x.color)) bad(`unknown colour "${x.color}"`);
  if (x.power !== undefined && !POWERS.includes(x.power)) bad(`unknown power "${x.power}"`);
  switch (x.key) {
    case 'reward': {
      const gifts = REWARD_GIFTS[x.when as Trigger];
      if (!gifts) { bad(`unknown trigger "${x.when}"`); break; }
      if (!x.give || !gifts.includes(x.give)) bad(`"${x.when}" cannot give "${x.give}" (only ${gifts.join(', ')})`);
      else if (x.give === 'charges' && !(INSTANT_OF[x.when as Trigger] ?? []).includes(x.instant ?? 'none')) bad(`"${x.when}" has no instead-of-charges "${x.instant}"`);
      if (x.give === 'coins' && x.pct !== undefined && x.when !== 'levelWon') bad('a share of the coins is only for a won level');
      if (x.trick !== undefined && !TRICKS.includes(x.trick)) bad(`unknown trick "${x.trick}"`);
      if (x.kinds !== undefined && (!Array.isArray(x.kinds) || x.kinds.some((k) => !KINDS.includes(k)))) bad('kinds must name stage, elite or boss');
      if (x.give === 'clones' && x.direction !== undefined && !DIRECTIONS.includes(x.direction)) bad(`unknown direction "${x.direction}"`);
      // (Rising Sap's and Lucky Shot's gifts switch something on for the shot: no number)
      if ((x.give !== 'coins' || x.pct === undefined) && x.give !== 'surge' && x.give !== 'double') { if (!num(x.n)) bad('n is missing'); }
      const inLevel = (LEVEL_TRIGGERS as readonly string[]).includes(x.when as string);
      if (x.chance !== undefined && (!inLevel || !num(x.chance) || x.chance < 0 || x.chance > 100)) bad('chance must be 0 to 100, only for a reward inside a level');
      if (x.power !== undefined) bad('"power" is set by the relic\'s "fits" (Nur für Kraft), not in the effect');
      if (x.orGive !== undefined) {
        if (!inLevel || !gifts.includes(x.orGive) || x.orGive === x.give) bad(`"${x.when}" cannot give "${x.orGive}" instead`);
        if (x.orPct !== undefined && (x.orPct < 0 || x.orPct > 100)) bad('orPct must be 0 to 100');
      }
      if (x.give === 'balls' && inLevel && x.n === 0) bad('n must not be 0');
      if ((x.give === 'boss' || x.give === 'buddy') && num(x.n) && (!Number.isInteger(x.n) || x.n! < 1)) bad('n must be a whole number from 1');
      if (x.every !== undefined && (!inLevel || !Number.isInteger(x.every) || x.every < 1)) bad('every must be a whole number from 1, only for a reward inside a level');
      break;
    }
    case 'pegs':
      if (x.per !== 'level' && x.per !== 'shot') bad('per must be level or shot');
      if (!x.color || x.color === 'any') bad('a colour is needed');
      if (x.chance !== undefined && (x.color !== 'orange' || x.per !== 'level' || !num(x.chance) || x.chance < 0 || x.chance > 100)) bad('chance must be 0 to 100, only for orange pegs per level');
      break;
    case 'magnet':
      if (!num(x.pct) || x.pct! <= 0 || x.pct! > 100) bad('pct must be above 0, at most 100');
      break;
    case 'factor':
      if (!x.target || !FACTOR_TARGETS.includes(x.target)) bad(`unknown target "${x.target}"`);
      if (!num(x.mult)) bad('mult is missing');
      if (x.target === 'trickPoints' && x.trick !== undefined && !TRICKS.includes(x.trick)) bad(`unknown trick "${x.trick}"`);
      break;
    case 'powerBoost':
      if (!BOOST_POWERS.includes(x.power as never)) bad(`only ${BOOST_POWERS.join(', ')} can be strengthened`);
      break;
    case 'choiceChance':
      if (!num(x.chance) || x.chance! < 0 || x.chance! > 100) bad('chance must be 0 to 100');
      if (x.n !== undefined && (!Number.isInteger(x.n) || x.n < 1)) bad('n must be a whole number from 1');
      break;
    case 'coinToss':
      if (!num(x.pct) || x.pct! > 100 || x.pct! < -100 || (x.pct! < 0 && x.pct !== -100)) bad('pct must be −100 or 0 to 100');
      break;
  }
  return out;
}

/** The problems of a ball trail file: every trail the game can draw once, with name, icon and text, and every reward
 *  with one trail of its own (or none). */
function trailProblems(list: unknown[], rewards: unknown): string[] {
  const out: string[] = [], look = TRAIL_IDS.filter((id) => id !== 'standard') as string[], ids: string[] = [], names: string[] = [];
  list.forEach((x, i) => {
    if (!isObj(x)) { out.push(`trails ${i + 1}: not an object`); return; }
    const at = String(x.id ?? `trails ${i + 1}`);
    if (!look.includes(x.id as string)) out.push(`${at}: the game has no such ball trail`);
    if (ids.includes(x.id as string)) out.push(`${at}: the id is there twice`);
    ids.push(x.id as string);
    for (const k of ['name', 'glyph', 'desc']) if (typeof x[k] !== 'string' || !(x[k] as string).trim()) out.push(`${at}: no ${k}`);
    if (names.includes(x.name as string)) out.push(`${at}: the name "${String(x.name)}" is there twice`);
    names.push(x.name as string);
  });
  for (const id of look) if (!ids.includes(id)) out.push(`the ball trail "${id}" is missing`);
  if (!isObj(rewards)) return [...out, 'rewards missing'];
  const known = TRAIL_REWARDS.map((r) => r.id), given: unknown[] = [];
  for (const k of Object.keys(rewards)) if (!known.includes(k)) out.push(`unknown reward "${k}"`);
  for (const k of known) {
    const id = rewards[k];
    if (id === undefined) out.push(`the reward "${k}" is missing (null: no trail)`);
    else if (id !== null && !ids.includes(id as string)) out.push(`${k}: unknown ball trail "${String(id)}"`);
    else if (id !== null && given.includes(id)) out.push(`${k}: "${String(id)}" already belongs to another reward`);
    given.push(id);
  }
  return out;
}

/** The problems of a whole file of this kind. */
export function dataProblems(kind: DataKind, d: unknown): string[] {
  const out: string[] = [];
  if (!isObj(d)) return ['not a JSON object'];
  if (d.format !== FORMATS[kind]) return [`format "${String(d.format)}" is not "${FORMATS[kind]}"`];
  if (d.version !== DATA_VERSIONS[kind]) return [`version ${String(d.version)}: this build reads version ${DATA_VERSIONS[kind]}`];
  const list = d[kind];
  if (!Array.isArray(list) || !list.length) return [`no ${kind} in it`];
  if (kind === 'trails') return trailProblems(list, d.rewards);
  const effects = (x: Obj, at: string) => {
    if (!Array.isArray(x.effects)) { out.push(`${at}: effects is not a list`); return; }
    x.effects.forEach((e, i) => out.push(...effectProblems(e, `${at} effect ${i + 1}`)));
  };
  const ids = new Set<string>();
  list.forEach((x, i) => {
    if (!isObj(x)) { out.push(`${kind} ${i + 1}: not an object`); return; }
    const at = String(x.id ?? x.name ?? `${kind} ${i + 1}`);
    if (typeof x.name !== 'string' || !x.name) out.push(`${at}: no name`);
    if (kind !== 'mastery') {
      if (typeof x.id !== 'string' || !x.id) out.push(`${at}: no id`);
      else if (ids.has(x.id)) out.push(`${at}: the id is there twice`); else ids.add(x.id);
    }
    if (kind === 'relics') {
      if (!num(x.rarity) || (x.rarity as number) < 1 || (x.rarity as number) > 5) out.push(`${at}: rarity must be 1 to 5`);
      if (x.fits !== undefined && x.fits !== 'charged' && !POWERS.includes(x.fits as string)) out.push(`${at}: fits "${String(x.fits)}" is no power`);
    }
    if (kind === 'skills' && (!num(x.branch) || !num(x.slot) || !Array.isArray(x.needs))) out.push(`${at}: branch, slot or needs missing`);
    if (kind === 'mastery' && !num(x.bonus)) out.push(`${at}: no bonus`);
    effects(x, at);
  });
  if (kind === 'skills') for (const x of list as Obj[]) for (const n of (x.needs as string[]) ?? []) if (!ids.has(n)) out.push(`${String(x.id)}: needs "${n}", which is not in the file`);
  if (kind === 'relics' && !isObj(d.settings)) out.push('settings missing');
  if (kind === 'skills' && !Array.isArray(d.branches)) out.push('branches missing');
  return out;
}
