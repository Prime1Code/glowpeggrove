// Ball trails: cosmetics worn on the player's balls in every mode, each unlocked by a reward. The trails and which reward
// unlocks which are data (src/data/trails.json, edited in the relic editor's tab Ball-Trails); their look is in
// src/render/trailfx.ts. The trail worn is chosen in the settings and kept in the profile's save (`SaveSlot.ballTrail`,
// since build 204; build 203 kept it in the settings, `Settings.ballTrail`, which is still read for a profile without a
// choice of its own); without one, or with one not unlocked, the balls wear the Standard trail.
//
// A trail once unlocked stays unlocked: the save lists it (`SaveSlot.trails`, since structure 10), whatever reward it
// belongs to later. noteTrails writes the list at every start and with every save, so each build notes what its own
// rewards unlocked before a later one deals them out differently.
import type { SaveSlot } from './storage';
import { LEVELS } from './levels';
import { loadWild, MASTERY_TIERS } from './wildwood';
import { allRivalsBeaten } from './rivaltrail';
import { esc } from './viewshared';
import TRAIL_DATA from './data/trails.json';
import type { TrailId } from './render/trailfx';

export interface BallTrail { id: TrailId; name: string; glyph: string; desc: string }
export const BALL_TRAILS = TRAIL_DATA.trails as BallTrail[];
export const trailById = (id: unknown): BallTrail | undefined => BALL_TRAILS.find((t) => t.id === id);

/** What unlocks a trail. `live`: false while the mode it belongs to is not in the game yet (its trail is not shown
 *  then). A new reward needs an entry here, in src/data/trails.json and a label in the editor (REWARD_DE). */
export interface TrailReward {
  id: string;
  /** on the trail's chip, and what to do for it (locked) */
  label: string; how: string;
  live: boolean;
  met: (p: SaveSlot) => boolean;
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const masteryWon = (p: SaveSlot) => { const n = loadWild(p).masteryWon as unknown; return typeof n === 'number' && Number.isFinite(n) ? n : 0; };
export const TRAIL_REWARDS: TrailReward[] = [
  ...ROMAN.map((r, i): TrailReward => ({
    id: `mastery${i + 1}`, label: `Mastery ${r}`, live: true, met: (p) => masteryWon(p) >= i + 1,
    how: `Win Mastery ${r}${MASTERY_TIERS[i]?.title ? ` (${MASTERY_TIERS[i].title})` : ''} in a Wildwood run to unlock this ball trail.`,
  })),
  { id: 'herotrail', label: 'Hero Trail', live: true, met: (p) => LEVELS.every((_, i) => p.herotrail.cleared[i]), how: `Clear all ${LEVELS.length} levels of the Hero Trail to unlock this ball trail.` },
  { id: 'rivals', label: 'Rival Trail', live: true, met: allRivalsBeaten, how: 'Beat all 11 rivals on the Rival Trail to unlock this ball trail.' },
];
/** the trail each reward unlocks (null: none) */
const GIVES = TRAIL_DATA.rewards as Record<string, string | null | undefined>;

const listed = (p: SaveSlot): unknown[] => (Array.isArray(p.trails) ? p.trails : []);
/** the trails this profile's rewards unlock as this build deals them out */
const earned = (p: SaveSlot): string[] => TRAIL_REWARDS.filter((r) => r.met(p)).map((r) => GIVES[r.id]).filter((id): id is string => !!trailById(id));
/** Every trail the profile has unlocked: the ones its save lists and the ones its rewards unlock now (none without a
 *  profile; an id this build does not know stays in the save, but is left out here). */
export function trailsOf(p: SaveSlot | null): Set<TrailId> {
  return new Set(p ? [...listed(p), ...earned(p)].filter((id): id is TrailId => !!trailById(id)) : []);
}
/** Puts the trails unlocked by now into the save's list. It only adds, never takes one out. */
export function noteTrails(p: SaveSlot) {
  const now = listed(p), more = earned(p).filter((id) => !now.includes(id));
  if (more.length || !Array.isArray(p.trails)) p.trails = [...now, ...more] as string[];
}
/** the result screens' line for each trail unlocked since `before` (trailsOf taken before the game was booked) */
export const newTrailsHTML = (before: Set<TrailId>, p: SaveSlot | null) => BALL_TRAILS.filter((t) => !before.has(t.id) && trailsOf(p).has(t.id))
  .map((t) => `<div class="run-log trail-new"><span class="tn-glyph">${t.glyph}</span> New ball trail cosmetic unlocked: <b>${esc(t.name)}</b>. Choose it in your Settings.</div>`).join('');

/** The last tile of a trail's selection screen: the ball trail waiting at its end. It goes once the trail is complete
 *  (or the ball trail was already unlocked some other way). `card`: the class of the tiles around it. */
export function trailHintHTML(p: SaveSlot | null, rewardId: string, text: string, card: 'level-card' | 'hero-card'): string {
  const r = TRAIL_REWARDS.find((x) => x.id === rewardId), t = trailById(GIVES[rewardId]);
  if (!p || !r?.live || !t || r.met(p) || trailsOf(p).has(t.id)) return '';
  const face = `<div class="rnd-face">${t.glyph}</div>`;
  return card === 'level-card'
    ? `<div class="level-card random" style="border-style:dashed;cursor:default" data-hint title="${esc(r.how)}">${face}<div class="name">${esc(t.name)}</div><div class="best">${esc(text)}</div></div>`
    : `<div class="hero-card random" style="outline:3px dashed #ffd45a;outline-offset:-3px;cursor:default" data-hint title="${esc(r.how)}">${face}<div><b>${esc(t.name)}</b><small>${esc(text)}</small></div></div>`;
}

/** The settings' chips, in the order of the rewards: the trail, whether it is open, its label and its text. Trails
 *  unlocked earlier that belong to no reward now come last; a trail neither unlocked nor to be had now is left out. */
export function trailChoices(p: SaveSlot | null): { trail: BallTrail; open: boolean; label: string; desc: string; rank: number }[] {
  const mine = trailsOf(p), out = [];
  for (const [i, r] of TRAIL_REWARDS.entries()) {
    const trail = trailById(GIVES[r.id]);
    if (!trail) continue;
    const open = mine.delete(trail.id);
    if (open || r.live) out.push({ trail, open, label: open ? r.label : `${r.label} · Locked`, desc: open ? trail.desc : r.how, rank: Math.min(5, i + 1) });
  }
  for (const trail of BALL_TRAILS) if (mine.has(trail.id)) out.push({ trail, open: true, label: 'Unlocked', desc: trail.desc, rank: 1 });
  return out;
}

/** the trail every ball wears unless another is chosen */
export const STANDARD_TRAIL: BallTrail = { id: 'standard', name: 'Standard', glyph: '⚪', desc: 'Soft pale-blue sparks behind the ball, as every ball has always had.' };
/** The trail the balls wear: the one this profile chose (or, without a choice of its own, the one build 203 kept in the
 *  settings, `legacy`) if the profile has unlocked it; else (none chosen, or one not open) the Standard trail. */
export function wornTrail(p: SaveSlot | null, legacy?: string): TrailId {
  const t = trailById(typeof p?.ballTrail === 'string' ? p.ballTrail : legacy);
  return t && trailsOf(p).has(t.id) ? t.id : STANDARD_TRAIL.id;
}
/** A trail id that came from elsewhere (the other player's hello, online): one of the trails, else the Standard trail.
 *  (Whether it is unlocked is the other player's own build's business, as for their own balls.) */
export const trailFromPeer = (id: unknown): TrailId => trailById(id)?.id ?? STANDARD_TRAIL.id;
