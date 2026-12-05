// Boss stages: a big peg with hit points in the middle of the field. Every ball contact hurts it (an Emberball
// three times), every orange peg lit sends a spark for two more, and each third of its health lost makes it rage.
// They end a Wildwood Run and are the maps of the online co-op.

import { arc, clean, line, mirror, ring, LEVELS, STAR_GOALS, type BossDef, type LevelDef, type Motion, type PegDef } from './levels';

type Theme = LevelDef['theme'];

interface BossMap {
  key: string;
  name: string;
  subtitle: string;
  heroId: string;
  theme: Theme;
  boss: BossDef;
  at: { x: number; y: number; motion?: Motion };
  orangeCount: number;
  pegs: () => PegDef[];
}

const MAPS: BossMap[] = [
  {
    key: 'thornking', name: "Thornking's Hollow", subtitle: 'The old king of brambles wakes', heroId: 'thistle',
    theme: { bg: 'warden', sky1: [0.2, 0.35, 0.2], sky2: [0.7, 0.85, 0.5], hill: [0.2, 0.35, 0.15], accent: [0.8, 1.0, 0.6], moon: 0, variant: 3 },
    boss: { name: 'The Thornking', hp: 30, r: 1.05, color: [0.42, 0.9, 0.32], rage: ['shields'] },
    at: { x: 10, y: 10.2, motion: { type: 'slide', dx: 4, dy: 0, period: 9 } },
    orangeCount: 12,
    pegs: () => [
      ...ring(4.2, 5.6, 1.6, 10), ...ring(15.8, 5.6, 1.6, 10),
      ...arc(10, 2.4, 4.6, Math.PI * 0.14, Math.PI * 0.86, 9, 'brick'),
      ...ring(10, 5.8, 1.15, 8, 'round', { type: 'orbit', cx: 10, cy: 5.8, speed: 0.6 }),
      ...line(1.4, 8.6, 1.4, 12.6, 5), ...mirror(line(1.4, 8.6, 1.4, 12.6, 5)),
      ...line(3, 8.2, 8, 8.2, 6), ...mirror(line(3, 8.2, 8, 8.2, 6)),
      ...line(2.2, 2.2, 4.4, 1.2, 3, 'brick'), ...mirror(line(2.2, 2.2, 4.4, 1.2, 3, 'brick')),
    ],
  },
  {
    key: 'wyrm', name: "Lantern Wyrm's Den", subtitle: 'It circles its hoard of light', heroId: 'lumi',
    theme: { bg: 'cavern', sky1: [0.05, 0.04, 0.14], sky2: [0.35, 0.2, 0.55], hill: [0.08, 0.1, 0.12], accent: [1.0, 0.8, 0.5], moon: 1, variant: 5 },
    boss: { name: 'The Lantern Wyrm', hp: 32, r: 0.95, color: [1.0, 0.62, 0.22], rage: ['regrow', 'oranges'] },
    at: { x: 10, y: 10.5, motion: { type: 'orbit', cx: 10, cy: 7.5, speed: 0.32 } },
    orangeCount: 12,
    pegs: () => [
      ...ring(10, 7.5, 1.25, 8), { x: 10, y: 7.5, shape: 'round' },
      ...ring(10, 7.5, 4.7, 24),
      ...arc(10, 7.5, 5.8, Math.PI * 1.1, Math.PI * 1.9, 8, 'brick'),
      ...line(1.3, 3, 1.3, 12, 7), ...mirror(line(1.3, 3, 1.3, 12, 7)),
      ...line(3, 13, 6.5, 12.2, 4), ...mirror(line(3, 13, 6.5, 12.2, 4)),
    ],
  },
  {
    key: 'colossus', name: 'Frost Colossus', subtitle: 'A giant of ice that will not thaw', heroId: 'nyx',
    theme: { bg: 'frostmill', sky1: [0.35, 0.45, 0.8], sky2: [0.85, 0.92, 1.0], hill: [0.3, 0.45, 0.7], accent: [0.8, 0.95, 1.0], moon: 1, variant: 6 },
    boss: { name: 'The Frost Colossus', hp: 38, r: 1.3, color: [0.55, 0.85, 1.0], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 8.6 },
    orangeCount: 13,
    pegs: () => [
      ...ring(10, 8.6, 2.2, 16),
      ...ring(10, 8.6, 3.3, 18, 'brick', { type: 'orbit', cx: 10, cy: 8.6, speed: 0.25 }),
      ...arc(10, 8.6, 4.6, Math.PI * 1.05, Math.PI * 1.95, 12),
      ...line(1.5, 4, 1.5, 12.5, 7, 'round', { type: 'slide', dx: 0.8, dy: 0, period: 5 }),
      ...mirror(line(1.5, 4, 1.5, 12.5, 7, 'round', { type: 'slide', dx: 0.8, dy: 0, period: 5, phase: Math.PI })),
      ...line(4, 1.6, 7, 1.6, 4), ...mirror(line(4, 1.6, 7, 1.6, 4)),
    ],
  },
  {
    key: 'hydra', name: 'Mire Hydra', subtitle: 'Three heads, one bog, no mercy', heroId: 'bog',
    theme: { bg: 'lagoon', sky1: [0.08, 0.3, 0.35], sky2: [0.45, 0.8, 0.65], hill: [0.08, 0.3, 0.22], accent: [0.6, 1.0, 0.7], moon: 1, variant: 4 },
    boss: { name: 'The Mire Hydra', hp: 34, r: 1.0, color: [0.35, 0.95, 0.75], rage: ['oranges', 'shields'] },
    at: { x: 10, y: 8.4, motion: { type: 'slide', dx: 3.2, dy: 1.6, period: 7 } },
    orangeCount: 12,
    pegs: () => {
      const p: PegDef[] = [];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) p.push({ x: 2 + c * 2 + (r % 2), y: 2 + r * 1.3, shape: 'round' });
      p.push(...line(1.3, 8, 1.3, 12.8, 5), ...mirror(line(1.3, 8, 1.3, 12.8, 5)));
      p.push(...arc(10, 13.4, 6.5, Math.PI * 1.2, Math.PI * 1.36, 3, 'brick'), ...mirror(arc(10, 13.4, 6.5, Math.PI * 1.2, Math.PI * 1.36, 3, 'brick')));
      p.push(...ring(3.6, 10.2, 1.0, 6), ...ring(16.4, 10.2, 1.0, 6));
      return p;
    },
  },
];

function build(m: BossMap, id: number, hpScale: number, balls: number): LevelDef {
  const boss: PegDef = { x: m.at.x, y: m.at.y, shape: 'round', motion: m.at.motion, boss: { ...m.boss, hp: Math.round(m.boss.hp * hpScale) } };
  return {
    id, name: m.name, subtitle: m.subtitle, heroId: m.heroId, theme: m.theme,
    orangeCount: m.orangeCount, balls, stars: STAR_GOALS,
    // the boss goes first, so any peg in its way is the one left out
    pegs: clean([boss, ...m.pegs()]),
  };
}

/** Wildwood Run finales (the run's own balls are used). */
export const BOSS_LEVELS: LevelDef[] = MAPS.map((m, i) => build(m, 100 + i, 1, 12));
/** Online co-op maps: tougher bosses; each player brings their own balls. */
export const COOP_LEVELS: LevelDef[] = MAPS.map((m, i) => build(m, 200 + i, 1.5, 9));

/** Whether a stage has a boss. */
export function isBossLevel(l: LevelDef) {
  return l.pegs.some((p) => p.boss);
}

/** Any stage by id: adventure stages (0…), Wildwood bosses (100…), co-op maps (200…). */
export function levelById(id: number): LevelDef {
  if (id >= 200) return COOP_LEVELS[id - 200] ?? COOP_LEVELS[0];
  if (id >= 100) return BOSS_LEVELS[id - 100] ?? BOSS_LEVELS[0];
  return LEVELS[id] ?? LEVELS[0];
}
