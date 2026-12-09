// Boss stages: a big peg with hit points in the middle of the field. Every ball contact hurts it once (an Emberball
// too), every orange peg lit sends a spark for two more, and each third of its health lost makes it rage.
// They end a Wildwood Run and are the maps of the online co-op.

import { arc, clean, lift, line, mirror, ring, LEVELS, STAR_GOALS, type BossDef, type LevelDef, type Motion, type PegDef } from './levels';

type Theme = LevelDef['theme'];

interface BossMap {
  key: string;
  name: string;
  subtitle: string;
  heroId: string;
  theme: Theme;
  boss: BossDef;
  at: { x: number; y: number; motion?: Motion };
  /** a second boss on the same field (a twin map) */
  twin?: { boss: BossDef; at: { x: number; y: number; motion?: Motion } };
  /** balls per player (co-op) when not the usual */
  balls?: number;
  orangeCount: number;
  /** orange pegs in the co-op version when more than in the Wildwood finale (maps whose boss outlasts its oranges) */
  coopOrange?: number;
  /** the co-op boss's hit points when not the usual 1.5 times the Wildwood ones */
  coopHp?: number;
  pegs: () => PegDef[];
  /** each co-op boss's hit points at Mastery I, II and III (otherwise MASTERY_HP more per level) */
  masteryHp?: [number, number, number];
  /** the team score needed for 1, 2 and 3 stars on Normal and at Mastery I, II and III */
  coopStars?: [number, number, number][];
  /** extra pegs in the co-op version only (the Wildwood finale keeps the plain map) */
  coopPegs?: () => PegDef[];
}

const MAPS: BossMap[] = [
  {
    key: 'thornking', name: "Thornking's Hollow", subtitle: 'The old king of brambles wakes', heroId: 'thistle',
    theme: { bg: 'warden', sky1: [0.2, 0.35, 0.2], sky2: [0.7, 0.85, 0.5], hill: [0.2, 0.35, 0.15], accent: [0.8, 1.0, 0.6], moon: 0, variant: 3 },
    boss: { name: 'The Thornking', hp: 30, r: 1.05, color: [0.42, 0.9, 0.32], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 10.2, motion: { type: 'slide', dx: 4, dy: 0, period: 9 } },
    orangeCount: 12, coopOrange: 23, coopHp: 60, masteryHp: [61, 61, 68],
    coopPegs: () => [
      // bramble crowns high in the corners, thorn posts beside the king's path, a hedge under the arch
      ...line(2.8, 12.8, 7.0, 13.4, 5), ...mirror(line(2.8, 12.8, 7.0, 13.4, 5)),
      ...line(3.0, 9.6, 3.0, 12.0, 3), ...mirror(line(3.0, 9.6, 3.0, 12.0, 3)),
      { x: 4.2, y: 5.6, shape: 'round' }, { x: 15.8, y: 5.6, shape: 'round' },
      ...arc(10, 1.2, 3.0, Math.PI * 0.25, Math.PI * 0.75, 5),
      // a flower under the arch, a hedge row above the king's path, posts low on the walls, stones by the bucket
      { x: 10, y: 5.2, shape: 'round' }, ...ring(10, 5.2, 0.9, 6, 'round', undefined, Math.PI / 2),
      ...line(4.2, 11.9, 8.2, 11.9, 4), ...mirror(line(4.2, 11.9, 8.2, 11.9, 4)),
      ...line(1.3, 3.8, 1.3, 7.2, 3), ...mirror(line(1.3, 3.8, 1.3, 7.2, 3)),
      ...line(5.2, 3.2, 6.6, 3.6, 2), ...mirror(line(5.2, 3.2, 6.6, 3.6, 2)),
    ],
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
    boss: { name: 'The Lantern Wyrm', hp: 32, r: 0.95, color: [1.0, 0.62, 0.22], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 10.5, motion: { type: 'orbit', cx: 10, cy: 7.5, speed: 0.32 } },
    orangeCount: 12, coopOrange: 17, coopHp: 62, masteryHp: [77, 79, 83],
    coopPegs: () => [
      // four hanging lanterns in the corners of the den
      ...[[3.3, 10.4], [3.3, 3.0]].flatMap(([x, y]) => { const l = [{ x, y, shape: 'round' as const }, ...ring(x, y, 0.85, 6, 'round', undefined, Math.PI / 2)]; return [...l, ...mirror(l)]; }),
    ],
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
    orangeCount: 13, coopOrange: 22, coopHp: 64, masteryHp: [75, 75, 78],
    coopPegs: () => [
      // snowflakes in the upper corners, icicles by the walls, a snowdrift under the giant
      ...[[4.2, 11.8]].flatMap(([x, y]) => { const f = [{ x, y, shape: 'round' as const }, ...ring(x, y, 0.85, 6)]; return [...f, ...mirror(f)]; }),
      ...line(3.6, 4.6, 3.6, 7.2, 3), ...mirror(line(3.6, 4.6, 3.6, 7.2, 3)),
      ...arc(10, -0.4, 3.4, Math.PI * 0.3, Math.PI * 0.7, 5),
    ],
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
    boss: { name: 'The Mire Hydra', hp: 34, r: 1.0, color: [0.35, 0.95, 0.75], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 8.4, motion: { type: 'slide', dx: 3.2, dy: 1.6, period: 7 } },
    orangeCount: 12, coopOrange: 21, coopHp: 65, masteryHp: [70, 70, 74],
    coopPegs: () => [
      // reeds along the top, lily pads in the rings, stepping stones beside the bog
      ...line(2.8, 12.6, 7.0, 13.2, 4), ...mirror(line(2.8, 12.6, 7.0, 13.2, 4)),
      { x: 3.6, y: 10.2, shape: 'round' }, { x: 16.4, y: 10.2, shape: 'round' },
      ...line(2.2, 7.3, 5.0, 7.3, 3), ...mirror(line(2.2, 7.3, 5.0, 7.3, 3)),
      ...line(4.6, 11.4, 6.2, 12.0, 2, 'brick'), ...mirror(line(4.6, 11.4, 6.2, 12.0, 2, 'brick')),
    ],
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

const TAU = Math.PI * 2;
/** A chain of pegs: round pegs linked by short bricks, the whole row swinging from side to side. */
function chain(y: number, x0: number, x1: number, links: number, motion: Motion, wave = 0): PegDef[] {
  const out: PegDef[] = [];
  const step = (x1 - x0) / links;
  for (let i = 0; i <= links; i++) {
    const x = x0 + i * step, yy = y + wave * Math.sin(i * 0.9);
    out.push({ x, y: yy, shape: 'round', motion });
    if (i < links) {
      const xn = x + step, yn = y + wave * Math.sin((i + 1) * 0.9);
      out.push({ x: (x + xn) / 2, y: (yy + yn) / 2, shape: 'brick', len: step - 0.62, angle: Math.atan2(yn - yy, step), motion });
    }
  }
  return out;
}

/** The co-op maps beyond the four Wildwood bosses (co-op only). */
const COOP_MAPS: BossMap[] = [
  {
    key: 'drake', name: "Ember Drake's Spire", subtitle: 'Its fire wheels round and round', heroId: 'ember',
    theme: { bg: 'ember', sky1: [0.25, 0.06, 0.05], sky2: [0.95, 0.45, 0.15], hill: [0.18, 0.08, 0.06], accent: [1.0, 0.6, 0.2], moon: 0, variant: 2 },
    boss: { name: 'The Ember Drake', hp: 36, r: 1.05, color: [1.0, 0.42, 0.22], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 7.6 },
    orangeCount: 15, coopOrange: 22, coopHp: 80, masteryHp: [95, 98, 98],
    coopPegs: () => [
      // fire bowls in the upper corners, embers rising by the walls
      ...[[4.4, 11.6]].flatMap(([x, y]) => { const b = [{ x, y, shape: 'round' as const }, ...ring(x, y, 0.9, 6, 'round', undefined, Math.PI / 2)]; return [...b, ...mirror(b)]; }),
      ...line(3.0, 4.8, 3.0, 9.6, 4), ...mirror(line(3.0, 4.8, 3.0, 9.6, 4)),
      // a crown of embers above the spiral
      ...arc(10, 7.6, 5.1, Math.PI * 0.14, Math.PI * 0.86, 9),
    ],
    pegs: () => {
      const p: PegDef[] = [];
      // three spiral arms wheeling round the drake
      for (let k = 0; k < 3; k++) for (let i = 0; i < 10; i++) {
        const a = (k * TAU) / 3 + i * 0.36, r = 1.75 + i * 0.27;
        p.push({ x: 10 + Math.cos(a) * r, y: 7.6 + Math.sin(a) * r, shape: 'round', motion: { type: 'orbit', cx: 10, cy: 7.6, speed: 0.34 } });
      }
      p.push(...arc(10, 7.6, 5.6, Math.PI * 1.12, Math.PI * 1.88, 11, 'brick'));
      p.push(...line(1.4, 3, 1.4, 12, 7), ...mirror(line(1.4, 3, 1.4, 12, 7)));
      p.push(...line(2.6, 1.4, 6, 1.4, 4), ...mirror(line(2.6, 1.4, 6, 1.4, 4)));
      return p;
    },
  },
  {
    key: 'roc', name: "Storm Roc's Eyrie", subtitle: 'It circles high above the nest', heroId: 'starmane',
    theme: { bg: 'summit', sky1: [0.3, 0.38, 0.6], sky2: [0.8, 0.86, 0.95], hill: [0.3, 0.34, 0.42], accent: [0.85, 0.9, 1.0], moon: 0, variant: 6 },
    boss: { name: 'The Storm Roc', hp: 38, r: 0.95, color: [0.55, 0.68, 1.0], rage: ['shields', 'regrow'] },
    at: { x: 13, y: 8, motion: { type: 'orbit', cx: 10, cy: 8, speed: 0.3 } },
    orangeCount: 15, coopOrange: 24, coopHp: 72, masteryHp: [77, 80, 80],
    coopPegs: () => [
      // clouds in the upper corners, gusts beside the roc's flight path, a second ring of eggs
      ...line(2.8, 12.2, 6.4, 12.2, 4), ...line(3.4, 13.0, 5.8, 13.0, 3),
      ...mirror([...line(2.8, 12.2, 6.4, 12.2, 4), ...line(3.4, 13.0, 5.8, 13.0, 3)]),
      ...line(4.7, 5.2, 4.7, 10.4, 4), ...mirror(line(4.7, 5.2, 4.7, 10.4, 4)),
      ...ring(10, 8, 1.65, 10, 'round', undefined, Math.PI / 10),
    ],
    pegs: () => [
      // the nest: woven brick arcs low in the field, with eggs (round pegs) in it
      ...arc(10, 6.2, 4.6, Math.PI * 1.15, Math.PI * 1.85, 10, 'brick'),
      ...arc(10, 6.6, 3.6, Math.PI * 1.18, Math.PI * 1.82, 8, 'brick'),
      ...line(7.2, 2.6, 12.8, 2.6, 6), ...line(8, 3.5, 12, 3.5, 5),
      { x: 10, y: 8, shape: 'round' }, ...ring(10, 8, 0.9, 6),
      // wind columns rising and falling at the sides
      ...line(1.6, 3, 1.6, 11, 6, 'round', { type: 'slide', dx: 0, dy: 0.9, period: 4 }),
      ...mirror(line(1.6, 3, 1.6, 11, 6, 'round', { type: 'slide', dx: 0, dy: 0.9, period: 4, phase: Math.PI })),
      ...line(3.2, 4.5, 3.2, 10.5, 5), ...mirror(line(3.2, 4.5, 3.2, 10.5, 5)),
      ...line(2.6, 1.3, 5.6, 1.3, 4), ...mirror(line(2.6, 1.3, 5.6, 1.3, 4)),
    ],
  },
  {
    key: 'queen', name: "Toadstool Queen's Ring", subtitle: 'Step into the fairy ring, if you dare', heroId: 'fennick',
    theme: { bg: 'fairy', sky1: [0.25, 0.18, 0.45], sky2: [0.95, 0.55, 0.6], hill: [0.18, 0.32, 0.3], accent: [1.0, 0.7, 0.95], moon: 1, variant: 1 },
    boss: { name: 'The Toadstool Queen', hp: 40, r: 1.0, color: [0.98, 0.45, 0.78], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 7.4 },
    orangeCount: 16, coopOrange: 23, coopHp: 79, masteryHp: [95, 95, 98],
    coopPegs: () => [
      // toadstool caps and stalks along the walls, a garland on top, a path of stones below
      ...arc(3.6, 6.4, 1.2, Math.PI * 0.12, Math.PI * 0.88, 5), ...mirror(arc(3.6, 6.4, 1.2, Math.PI * 0.12, Math.PI * 0.88, 5)),
      ...line(1.3, 4.4, 1.3, 8.8, 4), ...mirror(line(1.3, 4.4, 1.3, 8.8, 4)),
      ...line(5.2, 12.6, 7.4, 13.2, 3), ...mirror(line(5.2, 12.6, 7.4, 13.2, 3)),
      ...line(7.4, 2.2, 12.6, 2.2, 5),
    ],
    pegs: () => [
      // three rings, turning against each other
      ...ring(10, 7.4, 2.0, 10, 'round', { type: 'orbit', cx: 10, cy: 7.4, speed: 0.5 }),
      ...ring(10, 7.4, 3.0, 16, 'round', { type: 'orbit', cx: 10, cy: 7.4, speed: -0.34 }),
      ...ring(10, 7.4, 4.05, 17, 'brick', { type: 'orbit', cx: 10, cy: 7.4, speed: 0.2 }),
      // little rings in the corners
      ...ring(2.6, 2.6, 1.0, 7), ...ring(17.4, 2.6, 1.0, 7),
      ...ring(2.4, 10.4, 0.9, 6), ...ring(17.6, 10.4, 0.9, 6),
    ],
  },
  {
    key: 'golem', name: "Crystal Golem's Maze", subtitle: 'Walls of glass, and something in them', heroId: 'grumble',
    theme: { bg: 'quarry', sky1: [0.38, 0.5, 0.55], sky2: [0.85, 0.82, 0.68], hill: [0.35, 0.33, 0.28], accent: [0.8, 1.0, 0.5], moon: 0, variant: 3 },
    boss: { name: 'The Crystal Golem', hp: 42, r: 1.15, color: [0.72, 0.52, 1.0], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 9.8, motion: { type: 'slide', dx: 5.2, dy: 0, period: 10 } },
    orangeCount: 16, coopOrange: 23, coopHp: 77, masteryHp: [80, 80, 85],
    coopPegs: () => [
      // crystal clusters above the golem's walk and beside it
      ...line(3.0, 12.2, 7.6, 12.6, 4), ...mirror(line(3.0, 12.2, 7.6, 12.6, 4)),
      { x: 2.9, y: 9.9, shape: 'round' }, ...ring(2.9, 9.9, 0.75, 5, 'round', undefined, Math.PI / 2),
      ...mirror([{ x: 2.9, y: 9.9, shape: 'round' as const }, ...ring(2.9, 9.9, 0.75, 5, 'round', undefined, Math.PI / 2)]),
    ],
    pegs: () => {
      const p: PegDef[] = [];
      // maze walls: rows of bricks with a gap that moves from row to row, round pegs in the corridors
      const rows = [2.2, 4.0, 5.8, 7.6];
      rows.forEach((y, r) => {
        const gap = [14, 5, 12, 7][r];
        for (let x = 2.2; x <= 17.8; x += 1.3) if (Math.abs(x - gap) > 1.3) p.push({ x, y, shape: 'brick', len: 1.0, angle: 0 });
        if (r < rows.length - 1) for (let x = 3; x <= 17; x += 2) p.push({ x: x + (r % 2), y: y + 0.9, shape: 'round' });
      });
      p.push(...line(1.2, 3, 1.2, 12, 7), ...mirror(line(1.2, 3, 1.2, 12, 7)));
      return p;
    },
  },
  {
    key: 'chain', name: "Chainlord's Gorge", subtitle: 'Rows of chains, and a lord above them', heroId: 'roxy',
    theme: { bg: 'canyon', sky1: [0.5, 0.28, 0.2], sky2: [0.98, 0.7, 0.45], hill: [0.4, 0.22, 0.15], accent: [1.0, 0.75, 0.45], moon: 0, variant: 2 },
    boss: { name: 'The Chainlord', hp: 44, r: 1.0, color: [0.88, 0.52, 0.3], rage: ['shields', 'regrow'] },
    at: { x: 10, y: 10.3, motion: { type: 'slide', dx: 6.2, dy: 0, period: 9 } },
    orangeCount: 20, coopOrange: 22, coopHp: 77, masteryHp: [81, 81, 82],
    pegs: () => [
      // six chains, each swinging the other way from the one above it
      ...[1.6, 2.9, 4.2, 5.5, 6.8, 8.1].flatMap((y, i) =>
        chain(y, 2.6, 17.4, 9, { type: 'slide', dx: 1.25, dy: 0, period: 5.5 + (i % 3) * 0.8, phase: i % 2 ? Math.PI : 0 }, 0.18)),
      ...line(0.9, 2.5, 0.9, 11.5, 7), ...mirror(line(0.9, 2.5, 0.9, 11.5, 7)),
    ],
  },
  {
    key: 'twins', name: "The Twin Wardens' Court", subtitle: 'Sun and Moon, and twice the balls', heroId: 'mossbeard',
    theme: { bg: 'colosseum', sky1: [0.35, 0.3, 0.5], sky2: [0.95, 0.8, 0.6], hill: [0.3, 0.25, 0.3], accent: [1.0, 0.9, 0.6], moon: 1, variant: 4 },
    boss: { name: 'The Sun Warden', hp: 30, r: 0.9, color: [1.0, 0.82, 0.3], rage: ['shields', 'regrow'] },
    at: { x: 6.6, y: 7.6, motion: { type: 'orbit', cx: 10, cy: 7.6, speed: 0.3 } },
    twin: { boss: { name: 'The Moon Warden', hp: 30, r: 0.9, color: [0.6, 0.72, 1.0], rage: ['shields', 'regrow'] }, at: { x: 13.4, y: 7.6, motion: { type: 'orbit', cx: 10, cy: 7.6, speed: 0.3 } } },
    balls: 18,
    orangeCount: 26, coopHp: 53, masteryHp: [57, 61, 64],
    pegs: () => {
      const p: PegDef[] = [];
      // the court's heart, inside the wardens' circle
      p.push({ x: 10, y: 7.6, shape: 'round' }, ...ring(10, 7.6, 1.0, 7), ...ring(10, 7.6, 1.85, 12, 'round', { type: 'orbit', cx: 10, cy: 7.6, speed: -0.25 }));
      // the stands: arcs outside the circle
      p.push(...arc(10, 7.6, 5.4, Math.PI * 1.08, Math.PI * 1.92, 14), ...arc(10, 7.6, 6.3, Math.PI * 1.15, Math.PI * 1.85, 10, 'brick'));
      // a field of pegs below
      for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) p.push({ x: 3.4 + c * 1.9 + (r % 2) * 0.95, y: 0.9 + r * 0.75, shape: 'round' });
      // side towers
      p.push(...line(1.2, 4, 1.2, 12.5, 8), ...mirror(line(1.2, 4, 1.2, 12.5, 8)));
      p.push(...line(2.4, 6.5, 2.4, 11.5, 5), ...mirror(line(2.4, 6.5, 2.4, 11.5, 5)));
      p.push(...ring(3.4, 12.6, 0.7, 5), ...ring(16.6, 12.6, 0.7, 5));
      return p;
    },
  },
];

function build(m: BossMap, id: number, hpScale: number, balls: number): LevelDef {
  const boss = (b: BossDef, at: BossMap['at'], hp?: number): PegDef => ({ x: at.x, y: at.y, shape: 'round', motion: at.motion, boss: { ...b, hp: hp ?? Math.round(b.hp * hpScale) } });
  const bosses = [boss(m.boss, m.at, id >= 200 ? m.coopHp : undefined), ...(m.twin ? [boss(m.twin.boss, m.twin.at, id >= 200 ? m.coopHp : undefined)] : [])];
  return {
    id, name: m.name, subtitle: m.subtitle, heroId: m.heroId, theme: m.theme,
    orangeCount: id >= 200 ? m.coopOrange ?? m.orangeCount : m.orangeCount, balls,
    ...(id >= 200 && m.masteryHp ? { masteryHp: m.masteryHp } : {}),
    ...(id >= 200 && m.coopStars ? { masteryStars: m.coopStars.slice(1) } : {}),
    // co-op: the team's score, set per map and level from simulated fights
    stars: id >= 200 ? m.coopStars?.[0] ?? (m.twin ? [100000, 200000, 300000] : [60000, 120000, 180000]) : STAR_GOALS,
    // co-op from the sixth map on: two red pegs
    ...(id >= 205 && id < 300 ? { red: 2 } : {}),
    // the bosses go first, so any peg in their way is the one left out
    pegs: clean([...bosses, ...lift([...m.pegs(), ...(id >= 200 && m.coopPegs ? m.coopPegs() : [])])]),
  };
}

/** Wildwood Run finales (the run's own balls are used). */
export const BOSS_LEVELS: LevelDef[] = MAPS.map((m, i) => build(m, 100 + i, 1, 12));
/** Co-op maps: tougher bosses; each player brings their own balls (twice as many against two bosses). */
export const COOP_LEVELS: LevelDef[] = [...MAPS, ...COOP_MAPS].map((m, i) => build(m, 200 + i, 1.5, m.balls ?? 9));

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

// ---------------- co-op mastery ----------------
// Three stars on a co-op map open its mastery levels, one after the other (three stars on a level open the next).
// Each level: +5 hit points and one more ability for every boss (drawn for each fight from Game's LEARN_POOL), which
// also strikes on its own every few shots with its shields or regrowing pegs, in turn (every 4th at level I, then one
// shot sooner per level, at most every 2nd shot; the learned abilities come with its rage), one red peg more per fight (on every map, its wheel
// fairer: two good mods in three), and from level II one green peg more.
export const MASTERY_MAX = 3;
export const MASTERY_NAMES = ['Normal', 'Mastery I', 'Mastery II', 'Mastery III'];
/** boss hit points added per mastery level */
export const MASTERY_HP = 5;
/** a mastery boss acts on its own every this many shots */
export const masteryEvery = (m: number) => Math.max(2, 5 - m);
const mastered = new Map<string, LevelDef>();
/** A co-op map at a mastery level (the same object each time, so per-level caches keep working). */
export function coopLevel(id: number, m = 0): LevelDef {
  const L = levelById(id);
  if (id < 200 || m <= 0) return L;
  m = Math.min(MASTERY_MAX, m);
  const key = `${id}:${m}`;
  let out = mastered.get(key);
  if (!out) {
    const pegs = L.pegs.map((p) => {
      if (!p.boss) return p;
      return { ...p, boss: { ...p.boss, hp: L.masteryHp?.[m - 1] ?? p.boss.hp + MASTERY_HP * m, learn: m, every: masteryEvery(m) } };
    });
    out = { ...L, pegs, stars: L.masteryStars?.[m - 1] ?? L.stars, red: (L.red ?? 0) + m, green: m >= 2 ? 1 : 0, mastery: m };
    mastered.set(key, out);
  }
  return out;
}
