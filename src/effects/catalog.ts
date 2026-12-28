// The relics, skills and Mastery Tiers, read from their three data files at build time (no loading while the game
// runs). The files are what the relic editor (editor/index.html) exports; tools/import-effects.mjs takes an export
// into src/data after checking it, and `npm run editor` copies the files back into the editor.
//   src/data/relics.json   format 'glowpeg-relics'   the relics, their prices and how often each rarity is drawn
//   src/data/skills.json   format 'glowpeg-skills'   the skill tree: four branches, their skills
//   src/data/mastery.json  format 'glowpeg-mastery'  Mastery Tiers I to V
//   src/data/trails.json   format 'glowpeg-trails'   the ball trails and which reward unlocks which (read by src/balltrails.ts)

import { CHARGED_POWERS, LUCKY_WHEEL } from '../game/rules';
import type { PowerId } from '../heroes';
import type { Effect } from './types';
import RELIC_DATA from '../data/relics.json';
import SKILL_DATA from '../data/skills.json';
import MASTERY_DATA from '../data/mastery.json';

/** The data versions this build reads (the importer refuses others). */
/** Version 5 / 3 / 2 (build 200): rewards inside a level may have `chance` and `every`, and the trigger 'shot'.
 *  Version 6 / 4 / 3 (build 201): the trigger 'power', balls inside a level, a second gift (`orGive`); no `power` in effects.
 *  Relics version 8 (build 266): `settings.weights` are each rarity's share of the cards; before, a weight per relic. */
export const DATA_VERSIONS = { relics: 8, skills: 4, mastery: 3, trails: 1 } as const;

// ---------------- relics ----------------
interface RelicAvail {
  /** offered in runs without a Mastery Tier */
  normal: boolean;
  /** offered in runs on these Mastery Tiers (1 to 5) */
  mastery: number[];
  /** the chance (percent) that it is in the draw at all, each time relics are offered */
  chance: number;
}
export interface Relic {
  id: string;
  name: string;
  desc: string;
  /** 1 Common, 2 Uncommon, 3 Rare, 4 Epic, 5 Legendary (legendary relics come only from the Legendary roll) */
  rarity: 1 | 2 | 3 | 4 | 5;
  glyph: string;
  /** tiers of one relic share a family; a higher tier replaces a lower one */
  family?: string;
  tier?: number;
  effects?: Effect[];
  avail?: RelicAvail;
  /** only for a hero power (`fits` in the data: 'charged' or a power id): offered only to heroes it helps, and its
   *  rewards inside a level count only while that power is in force (relicEffects in wildwood.ts) */
  fits?: (power: PowerId) => boolean;
  /** the data's `fits` as it is */
  fitsPower?: string;
}
type RelicJson = Omit<Relic, 'fits' | 'rarity'> & { rarity: number; fits?: string };

const charged = (p: PowerId) => CHARGED_POWERS.includes(p) || p === 'luckyspin';
/** who a relic is for: heroes with charges ('charged'; Roxy too: a charge is a spin of her wheel), or one power by
 *  its id. Roxy (Captain's Wheel) is offered the relics of every power on her wheel: they count while the wheel has given
 *  her that power. */
const fitsOf = (f: string) => (f === 'charged' ? charged : (p: PowerId) => p === f || (p === 'luckyspin' && (LUCKY_WHEEL as string[]).includes(f)));

export const RELIC_SETTINGS = RELIC_DATA.settings as { weights: { normal: number[]; rare: number[] }; prices: number[]; legend: { stage: number; shrine: number } };
export const RELICS: Relic[] = (RELIC_DATA.relics as RelicJson[]).map((r): Relic => ({
  ...r, rarity: Math.min(5, Math.max(1, r.rarity)) as Relic['rarity'], fits: r.fits ? fitsOf(r.fits) : undefined, fitsPower: r.fits,
}));
/** A relic by id; undefined for an id no longer in the data (a save can still name one: it is kept there, but no longer counts). */
export const relicById = (id: string): Relic | undefined => RELICS.find((r) => r.id === id);

// ---------------- skills ----------------
// Four branches of eight skills grow from the Heartwood: two steps, a fork, a joint (either side of the fork
// leads to it), a second fork and a crown (again either side).
export interface Skill {
  id: string; name: string; desc: string;
  /** Seeds of Light */
  cost: number;
  /** its place in the tree: branch 0–3, slot 0–7 */
  branch: number; slot: number;
  /** the skills it grows from: all of them, or (any) one of them */
  needs: string[]; any?: boolean;
  /** works during a run: lit on the map it joins the run at once (the others count from the next run on) */
  now?: boolean;
  effects: Effect[];
}
export interface Branch { name: string; theme: string; peg: 'blue' | 'purple' | 'gold' | 'green'; hex: string; icon: string }
export const BRANCHES = SKILL_DATA.branches as Branch[];
export const SKILLS = SKILL_DATA.skills as Skill[];
export const skillById = (id: string) => SKILLS.find((s) => s.id === id);

// ---------------- Mastery Tiers ----------------
// Optional, harder runs for more Seeds; a tier also carries every tier below it.
export interface MasteryTier { name: string; title: string; desc: string; bonus: number; effects: Effect[] }
export const MASTERY_TIERS = MASTERY_DATA.mastery as MasteryTier[];
