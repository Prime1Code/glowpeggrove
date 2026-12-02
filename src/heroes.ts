// Original hero roster. Each hero grants a unique power when a green peg is hit.
// Each hero is shown as a heraldic medallion: gold line-art sigil on dark enamel
// (hand-authored SVG, original artwork for this project).

export type PowerId = 'farsight' | 'twinspark' | 'emberball' | 'rumble' | 'lilypad' | 'vinechain';

export interface Hero {
  id: string;
  name: string;
  title: string;
  power: PowerId;
  powerName: string;
  description: string;
  color: string;
  svg: string;
}

// Heraldic medallion: beaded gold ring, enamel field tinted with the hero colour,
// and a gold line-art sigil with a soft coloured glow behind it.
const medallion = (c1: string, c2: string, glow: string, sigil: string) => {
  const beads = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    return `<circle cx="${(100 + Math.cos(a) * 90.5).toFixed(1)}" cy="${(100 + Math.sin(a) * 90.5).toFixed(1)}" r="1.5"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs>
  <radialGradient id="en" cx="50%" cy="38%" r="62%"><stop offset="0" stop-color="${c1}"/><stop offset=".7" stop-color="${c2}"/><stop offset="1" stop-color="#060509"/></radialGradient>
  <linearGradient id="au" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#f7e6b0"/><stop offset=".45" stop-color="#d2a95c"/><stop offset="1" stop-color="#7d5a24"/></linearGradient>
  <radialGradient id="sh" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <filter id="gl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter></defs>
  <circle cx="100" cy="100" r="97" fill="#0a080d"/>
  <circle cx="100" cy="100" r="94.5" fill="none" stroke="url(#au)" stroke-width="3"/>
  <g fill="url(#au)">${beads}</g>
  <circle cx="100" cy="100" r="85" fill="url(#en)"/>
  <circle cx="100" cy="100" r="85" fill="none" stroke="url(#au)" stroke-width="1.4"/>
  <circle cx="100" cy="100" r="78" fill="none" stroke="url(#au)" stroke-width=".6" stroke-dasharray="2 4" opacity=".55"/>
  <g fill="none" stroke="${glow}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" filter="url(#gl)" opacity=".75">${sigil}</g>
  <g fill="none" stroke="url(#au)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${sigil}</g>
  <ellipse cx="100" cy="52" rx="70" ry="40" fill="url(#sh)"/></svg>`;
};
const sparkle = (x: number, y: number, r: number) =>
  `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z"/>`;

export const HEROES: Hero[] = [
  {
    id: 'thistle',
    name: 'Thistle',
    title: 'the Stargazer Owl',
    power: 'farsight',
    powerName: 'Far Sight',
    description: 'Reveals the ball\'s full bouncing path for the next 3 shots.',
    color: '#7fb6ff',
    svg: medallion('#2c4a86', '#0f1630', '#7fb6ff', `
      <path d="M58 74 Q100 50 142 74 Q154 122 100 152 Q46 122 58 74Z"/>
      <path d="M58 74 L66 56 L78 68"/><path d="M142 74 L134 56 L122 68"/>
      <circle cx="80" cy="98" r="15"/><circle cx="120" cy="98" r="15"/>
      <circle cx="80" cy="98" r="4" fill="#f2dca0"/><circle cx="120" cy="98" r="4" fill="#f2dca0"/>
      <path d="M94 114 L100 126 L106 114"/><path d="M78 134 Q100 146 122 134"/>
      ${sparkle(100, 34, 9)}`),
  },
  {
    id: 'lumi',
    name: 'Lumi & Nox',
    title: 'the Twin Wisps',
    power: 'twinspark',
    powerName: 'Twin Spark',
    description: 'Splits the ball into two glowing wisps on the spot.',
    color: '#ffd0f5',
    svg: medallion('#4a2a6a', '#140c26', '#ffc8f0', `
      ${sparkle(84, 88, 30)}${sparkle(124, 122, 19)}
      <path d="M56 132 Q70 156 104 150"/><path d="M146 76 Q134 50 100 54"/>
      <circle cx="140" cy="62" r="3" fill="#f2dca0"/><circle cx="58" cy="146" r="3" fill="#f2dca0"/>`),
  },
  {
    id: 'ember',
    name: 'Ember',
    title: 'the Fox Pyromancer',
    power: 'emberball',
    powerName: 'Emberball',
    description: 'Your next ball becomes a blazing comet that burns straight through pegs.',
    color: '#ff8a3a',
    svg: medallion('#7a2a10', '#220a06', '#ff8a3a', `
      <path d="M100 40 C112 68 138 82 133 114 C130 140 114 156 100 156 C86 156 70 140 67 114 C64 92 82 84 87 62 C95 76 94 90 100 98 C105 82 106 62 100 40Z"/>
      <path d="M100 150 C89 148 82 137 86 123 C89 113 97 109 100 100 C106 113 116 121 114 134 C112 145 106 150 100 150Z"/>`),
  },
  {
    id: 'grumble',
    name: 'Grumble',
    title: 'the Quarry Golem',
    power: 'rumble',
    powerName: 'Rumble Burst',
    description: 'The green peg erupts in a shockwave, lighting every nearby peg.',
    color: '#b8d070',
    svg: medallion('#4a5a3a', '#141a10', '#c8e07a', `
      <path d="M44 138 L82 74 L100 100 L116 82 L156 138Z"/>
      <path d="M70 94 L82 86 L90 96"/><path d="M108 92 L116 88 L124 98"/>
      <path d="M82 74 L88 96 L80 112 L88 126"/>
      <path d="M58 152 Q100 166 142 152"/><path d="M72 162 Q100 172 128 162" opacity=".7"/>`),
  },
  {
    id: 'bog',
    name: 'Sir Bartleby Bog',
    title: 'the Lily Knight',
    power: 'lilypad',
    powerName: 'Lily Leap',
    description: 'A magic lily pad floats at the bottom and bounces your ball back up once.',
    color: '#6ee0a0',
    svg: medallion('#1e6a5a', '#08201c', '#6ee0a0', `
      <path d="M100 56 C115 82 115 108 100 126 C85 108 85 82 100 56Z"/>
      <path d="M100 126 C80 120 62 104 56 80 C76 84 92 98 100 126Z"/>
      <path d="M100 126 C120 120 138 104 144 80 C124 84 108 98 100 126Z"/>
      <path d="M50 138 Q100 158 150 138"/><path d="M68 150 Q100 162 132 150" opacity=".7"/>`),
  },
  {
    id: 'mossbeard',
    name: 'Mossbeard',
    title: 'the Elder Treant',
    power: 'vinechain',
    powerName: 'Vine Chain',
    description: 'For one shot, every peg hit sends a vine to light its nearest neighbours.',
    color: '#9ae86a',
    svg: medallion('#3e5a22', '#121a08', '#a8f070', `
      <path d="M100 42 C128 60 142 96 127 126 C117 144 105 150 100 158 C95 150 83 144 73 126 C58 96 72 60 100 42Z"/>
      <path d="M100 54 L100 158"/>
      <path d="M100 80 L118 68"/><path d="M100 80 L82 68"/><path d="M100 104 L124 90"/><path d="M100 104 L76 90"/><path d="M100 128 L118 116"/><path d="M100 128 L82 116"/>
      <path d="M140 150 C158 132 152 108 136 104"/><circle cx="136" cy="104" r="3" fill="#f2dca0"/>`),
  },
];

export const heroById = (id: string) => HEROES.find((h) => h.id === id) ?? HEROES[0];

export function heroImg(h: Hero) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(h.svg)}`;
}
