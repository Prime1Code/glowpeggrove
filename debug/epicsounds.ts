// Choices for Epic's sound when its card turns face up, to compare on the test pages (debug/relicreveal.html,
// debug/epicsound.html). All from the game's own sounds; the game plays J (src/relicreveal.ts, epicSound).
// Each: its name, the sound as the card lies face up, and whether the swell plays while the card charges.

import { audio, type SfxName } from '../src/audio';

const run = (notes: SfxName[], gap: number, vol: number) => () => notes.forEach((n, i) => audio.play(n, { volume: vol - i * 0.015, delay: i * gap, minGap: 0 }));
const harp: SfxName[] = ['note05', 'note07', 'note08', 'note10', 'note12', 'note13', 'note15'];

export const EPIC: [string, () => unknown, boolean][] = [
  ['A: magic + swell', () => audio.play('magic', { volume: 0.5 }), true],
  ['B: magic, ohne swell', () => audio.play('magic', { volume: 0.5 }), false],
  ['C: spell + swell', () => audio.play('spell', { volume: 0.5 }), true],
  ['D: spell, ohne swell', () => audio.play('spell', { volume: 0.55 }), false],
  ['E: Glockenspiel-Glissando + swell', () => audio.play('firework1', { volume: 0.45 }), true],
  ['F: Harfenlauf aufwärts + swell', run(harp, 0.045, 0.3), true],
  ['G: Harfenlauf aufwärts, ohne swell', run(harp, 0.045, 0.3), false],
  ['H: win (Klavier, Harfe, Glocken), ohne swell', () => audio.play('win', { volume: 0.45 }), false],
  ['I: gem tief + swell', () => audio.play('gem', { volume: 0.55, rate: 0.8 }), true],
  ['J: nur swell, kein eigener Ton (im Spiel)', () => undefined, true],
  ['K: freeball, ohne swell', () => audio.play('freeball', { volume: 0.5 }), false],
];
/** the sounds these choices need, to wait for before the first reveal */
export const EPIC_SFX: SfxName[] = ['flip', 'flipland', 'swell', 'magic', 'spell', 'firework1', 'win', 'gem', 'freeball', ...harp];

/** the choice the game plays */
export const EPIC_GAME = EPIC.findIndex(([t]) => t.includes('(im Spiel)'));
