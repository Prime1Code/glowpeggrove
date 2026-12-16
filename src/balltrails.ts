// Ball trails: one for each Mastery tier won in Wildwood (tier I unlocks the first, …), worn on the player's balls in
// every mode. Chosen in the settings (`ballTrail`); without one, or with one not unlocked, the balls wear the Standard
// trail. The trails' look is in src/render/trailfx.ts.
import type { SaveSlot } from './storage';
import { loadWild, MASTERY_TIERS } from './wildwood';
import type { TrailId } from './render/trailfx';

export interface BallTrail { id: TrailId; name: string; glyph: string; desc: string }
export const BALL_TRAILS: BallTrail[] = [
  { id: 'firefly', name: 'Firefly', glyph: '💫', desc: 'A fine thread of lime light. Fireflies stay in the air behind the ball, rise slowly and blink.' },
  { id: 'bloom', name: 'Blossom Drift', glyph: '🌸', desc: 'A silky ribbon from blossom pink through rose to lilac. Petals come loose, tumble and sink.' },
  { id: 'gold', name: 'Sungold', glyph: '✨', desc: 'A ribbon of gold deepening to amber, a satin sheen sweeping over it, gold dust trickling behind.' },
  { id: 'aurora', name: 'Aurora Veil', glyph: '🌌', desc: 'A broad ribbon like the northern lights: teal through blue to violet, with a pink hem and waving rays.' },
  { id: 'star', name: 'Starlight Comet', glyph: '🌈', desc: "The Grand Finale's rainbow on every shot, with stars flashing in it." },
];
/** how many trails a profile has unlocked: one per Mastery tier won (none without a profile) */
export function trailsOpen(p: SaveSlot | null): number {
  if (!p) return 0;
  const won = loadWild(p).masteryWon;
  return typeof won === 'number' && Number.isFinite(won) ? Math.max(0, Math.min(BALL_TRAILS.length, Math.floor(won) + 1)) : 0;
}
/** what unlocks trail i, for its locked chip */
export const trailUnlockText = (i: number) => `Win Mastery ${['I', 'II', 'III', 'IV', 'V'][i]}${MASTERY_TIERS[i]?.title ? ` (${MASTERY_TIERS[i].title})` : ''} in a Wildwood run to unlock this ball trail.`;
/** the trail every ball wears unless another is chosen */
export const STANDARD_TRAIL: BallTrail = { id: 'standard', name: 'Standard', glyph: '⚪', desc: 'Soft pale-blue sparks behind the ball, as every ball has always had.' };
/** The trail the balls wear: the one chosen in the settings if this profile has unlocked it; else (none chosen, or one
 *  not or no longer open, such as one unlocked in another profile) the Standard trail. */
export function wornTrail(choice: string | undefined, p: SaveSlot | null): TrailId {
  const i = BALL_TRAILS.findIndex((t) => t.id === choice);
  return i >= 0 && i < trailsOpen(p) ? BALL_TRAILS[i].id : STANDARD_TRAIL.id;
}
