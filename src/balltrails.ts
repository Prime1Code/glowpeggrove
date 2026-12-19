// Ball trails: one for each Mastery tier won in Wildwood (tier I unlocks the first, …), worn on the player's balls in
// every mode. Chosen in the settings and kept in the profile's save (`SaveSlot.ballTrail`, since build 204; build 203
// kept it in the settings, `Settings.ballTrail`, which is still read for a profile without a choice of its own); without
// one, or with one not unlocked, the balls wear the Standard trail. The trails' look is in src/render/trailfx.ts.
import type { SaveSlot } from './storage';
import { loadWild, MASTERY_TIERS } from './wildwood';
import type { TrailId } from './render/trailfx';

export interface BallTrail { id: TrailId; name: string; glyph: string; desc: string }
export const BALL_TRAILS: BallTrail[] = [
  { id: 'firefly', name: 'Firefly', glyph: '💫', desc: 'A fine thread of lime light. Fireflies stay in the air behind the ball, rise slowly and blink.' },
  { id: 'bloom', name: 'Blossom Drift', glyph: '🌸', desc: 'A silky ribbon from blossom pink through rose to lilac. Petals come loose, tumble and sink.' },
  { id: 'aurora', name: 'Aurora Veil', glyph: '🌌', desc: 'A broad ribbon like the northern lights: teal through blue to violet, with a pink hem and waving rays.' },
  { id: 'gold', name: 'Sungold', glyph: '✨', desc: 'A ribbon of gold deepening to amber, a satin sheen sweeping over it, gold dust trickling behind.' },
  { id: 'star', name: 'Starlight Comet', glyph: '🌈', desc: "The Grand Finale's rainbow on every shot, with stars flashing in it." },
];
/** how many trails a profile has unlocked: one per Mastery tier won (none without a profile) */
export function trailsOpen(p: SaveSlot | null): number {
  return p ? trailsFor(loadWild(p).masteryWon) : 0;
}
/** how many trails `masteryWon` (the highest Mastery tier won: 1 = Mastery I, … 5 = Mastery V; 0 or none: none) unlocks */
export function trailsFor(won: unknown): number {
  return typeof won === 'number' && Number.isFinite(won) ? Math.max(0, Math.min(BALL_TRAILS.length, Math.floor(won))) : 0;
}
/** what unlocks trail i, for its locked chip */
export const trailUnlockText = (i: number) => `Win Mastery ${['I', 'II', 'III', 'IV', 'V'][i]}${MASTERY_TIERS[i]?.title ? ` (${MASTERY_TIERS[i].title})` : ''} in a Wildwood run to unlock this ball trail.`;
/** the trail every ball wears unless another is chosen */
export const STANDARD_TRAIL: BallTrail = { id: 'standard', name: 'Standard', glyph: '⚪', desc: 'Soft pale-blue sparks behind the ball, as every ball has always had.' };
/** The trail the balls wear: the one this profile chose (or, without a choice of its own, the one build 203 kept in the
 *  settings, `legacy`) if the profile has unlocked it; else (none chosen, or one not or no longer open) the Standard trail. */
export function wornTrail(p: SaveSlot | null, legacy?: string): TrailId {
  const choice = typeof p?.ballTrail === 'string' ? p.ballTrail : legacy;
  const i = BALL_TRAILS.findIndex((t) => t.id === choice);
  return i >= 0 && i < trailsOpen(p) ? BALL_TRAILS[i].id : STANDARD_TRAIL.id;
}
/** A trail id that came from elsewhere (the other player's hello, online): one of the trails, else the Standard trail.
 *  (Whether it is unlocked is the other player's own build's business, as for their own balls.) */
export function trailFromPeer(id: unknown): TrailId {
  return BALL_TRAILS.find((t) => t.id === id)?.id ?? STANDARD_TRAIL.id;
}
