// Original hero roster. Each hero grants a unique power when a green peg is hit.
// Portraits are hand-authored SVG (original artwork for this project).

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

const eye = (cx: number, cy: number, r: number, iris = '#2b1a0e') =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/><circle cx="${cx + r * 0.15}" cy="${cy + r * 0.1}" r="${r * 0.58}" fill="${iris}"/><circle cx="${cx + r * 0.35}" cy="${cy - r * 0.25}" r="${r * 0.22}" fill="#fff"/>`;

// Portrait frame: backdrop glow, soft drop shadow under the character, top light + vignette + glass sheen.
const frame = (bg1: string, bg2: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs>
  <radialGradient id="bg" cx="50%" cy="38%" r="72%"><stop offset="0" stop-color="${bg1}"/><stop offset=".65" stop-color="${bg2}"/><stop offset="1" stop-color="#000"/></radialGradient>
  <radialGradient id="halo" cx="50%" cy="45%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="light" cx="35%" cy="25%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
  <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <filter id="ds" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#000" flood-opacity=".55"/></filter>
  <clipPath id="clip"><rect width="200" height="200" rx="28"/></clipPath></defs>
  <g clip-path="url(#clip)"><rect width="200" height="200" fill="url(#bg)"/><circle cx="100" cy="95" r="90" fill="url(#halo)"/>
  <g filter="url(#ds)">${body}</g>
  <rect width="200" height="200" fill="url(#light)"/>
  <path d="M0 0 H200 V58 Q100 86 0 58Z" fill="url(#sheen)"/></g></svg>`;

export const HEROES: Hero[] = [
  {
    id: 'thistle',
    name: 'Thistle',
    title: 'the Stargazer Owl',
    power: 'farsight',
    powerName: 'Far Sight',
    description: 'Reveals the ball\'s full bouncing path for the next 3 shots.',
    color: '#7fb6ff',
    svg: frame('#3a5a9a', '#141c3a', `
      <circle cx="40" cy="40" r="3" fill="#fff8c0"/><circle cx="160" cy="30" r="2" fill="#fff8c0"/><circle cx="170" cy="80" r="2.5" fill="#fff8c0"/>
      <ellipse cx="100" cy="135" rx="62" ry="58" fill="#8a6a4a"/>
      <ellipse cx="100" cy="150" rx="40" ry="38" fill="#e8d2a8"/>
      <path d="M70 160 q6 -8 12 0 q6 -8 12 0 q6 -8 12 0 q6 -8 12 0" stroke="#b89868" stroke-width="3" fill="none"/>
      <path d="M48 70 L60 100 L80 88 Z" fill="#6a4a32"/><path d="M152 70 L140 100 L120 88 Z" fill="#6a4a32"/>
      <circle cx="76" cy="108" r="24" fill="#f4e6c4"/><circle cx="124" cy="108" r="24" fill="#f4e6c4"/>
      ${eye(76, 108, 15, '#1d3a7a')}${eye(124, 108, 15, '#1d3a7a')}
      <path d="M94 124 L106 124 L100 138 Z" fill="#e8a63a"/>
      <circle cx="76" cy="108" r="22" fill="none" stroke="#c9a24a" stroke-width="3"/><circle cx="124" cy="108" r="22" fill="none" stroke="#c9a24a" stroke-width="3"/>
      <path d="M98 108 h4" stroke="#c9a24a" stroke-width="3"/>`),
  },
  {
    id: 'lumi',
    name: 'Lumi & Nox',
    title: 'the Twin Wisps',
    power: 'twinspark',
    powerName: 'Twin Spark',
    description: 'Splits the ball into two glowing wisps on the spot.',
    color: '#ffd0f5',
    svg: frame('#5a3a7a', '#1a1030', `
      <circle cx="68" cy="110" r="44" fill="#ffe28a" opacity=".35"/><circle cx="132" cy="110" r="44" fill="#9ad8ff" opacity=".35"/>
      <path d="M40 100 q-30 -40 10 -50 q10 30 15 45Z" fill="#fff6c8" opacity=".8"/>
      <path d="M160 100 q30 -40 -10 -50 q-10 30 -15 45Z" fill="#d6f0ff" opacity=".8"/>
      <circle cx="68" cy="112" r="32" fill="#ffd95a"/><circle cx="132" cy="112" r="32" fill="#6ec3ff"/>
      ${eye(58, 108, 8)}${eye(80, 108, 8)}${eye(122, 108, 8, '#0b2a50')}${eye(144, 108, 8, '#0b2a50')}
      <path d="M60 126 q8 8 16 0" stroke="#7a4a10" stroke-width="3" fill="none"/>
      <path d="M124 128 q8 -5 16 0" stroke="#0b2a50" stroke-width="3" fill="none"/>
      <path d="M68 80 q-6 -18 6 -26 q-2 14 4 22Z" fill="#ffd95a"/><path d="M132 80 q6 -18 -6 -26 q2 14 -4 22Z" fill="#6ec3ff"/>
      <circle cx="100" cy="60" r="4" fill="#fff"/><circle cx="100" cy="160" r="3" fill="#fff"/>`),
  },
  {
    id: 'ember',
    name: 'Ember',
    title: 'the Fox Pyromancer',
    power: 'emberball',
    powerName: 'Emberball',
    description: 'Your next ball becomes a blazing comet that burns straight through pegs.',
    color: '#ff8a3a',
    svg: frame('#9a3a1a', '#2a0c08', `
      <path d="M100 30 q20 30 10 50 q25 -10 22 -35 q30 40 0 70 h-64 q-30 -30 0 -70 q-3 25 22 35 q-10 -20 10 -50Z" fill="#ffb03a" opacity=".85"/>
      <path d="M40 60 L72 100 L60 110Z" fill="#e8662a"/><path d="M160 60 L128 100 L140 110Z" fill="#e8662a"/>
      <path d="M48 70 L66 98 L62 104Z" fill="#ffe0c8"/><path d="M152 70 L134 98 L138 104Z" fill="#ffe0c8"/>
      <path d="M52 100 Q100 70 148 100 Q150 150 100 180 Q50 150 52 100Z" fill="#f07a32"/>
      <path d="M70 140 Q100 130 130 140 Q120 175 100 180 Q80 175 70 140Z" fill="#fff2e2"/>
      ${eye(80, 118, 10, '#3a8a2a')}${eye(120, 118, 10, '#3a8a2a')}
      <ellipse cx="100" cy="146" rx="7" ry="5" fill="#2a1408"/>
      <path d="M50 92 L100 60 L150 92 L140 96 L100 74 L60 96Z" fill="#6a2a8a"/><circle cx="100" cy="62" r="5" fill="#ffd84a"/>`),
  },
  {
    id: 'grumble',
    name: 'Grumble',
    title: 'the Quarry Golem',
    power: 'rumble',
    powerName: 'Rumble Burst',
    description: 'The green peg erupts in a shockwave, lighting every nearby peg.',
    color: '#b8d070',
    svg: frame('#5a6a4a', '#1a2014', `
      <path d="M40 180 L48 90 Q60 50 100 48 Q140 50 152 90 L160 180Z" fill="#8a8a7a"/>
      <path d="M48 90 Q60 50 100 48 Q140 50 152 90 L140 96 Q100 80 60 96Z" fill="#6a9a4a"/>
      <path d="M70 60 q4 -10 10 -2 M120 58 q6 -10 10 0" stroke="#4a7a2a" stroke-width="4" fill="none"/>
      <path d="M60 130 L80 128 L84 150 L64 152Z M118 140 L140 136 L142 158 L120 160Z" fill="#6e6e60"/>
      <rect x="62" y="104" width="30" height="14" rx="4" fill="#2a2a24"/><rect x="108" y="104" width="30" height="14" rx="4" fill="#2a2a24"/>
      <rect x="70" y="107" width="12" height="8" rx="3" fill="#c8ff6a"/><rect x="116" y="107" width="12" height="8" rx="3" fill="#c8ff6a"/>
      <path d="M78 146 L122 146" stroke="#2a2a24" stroke-width="5" stroke-linecap="round"/>
      <path d="M100 124 L96 136 L104 136Z" fill="#6e6e60"/>
      <path d="M90 60 L96 80 L88 96" stroke="#5a5a4c" stroke-width="2" fill="none"/>`),
  },
  {
    id: 'bog',
    name: 'Sir Bartleby Bog',
    title: 'the Lily Knight',
    power: 'lilypad',
    powerName: 'Lily Leap',
    description: 'A magic lily pad floats at the bottom and bounces your ball back up once.',
    color: '#6ee0a0',
    svg: frame('#2a7a6a', '#0a2420', `
      <ellipse cx="100" cy="178" rx="80" ry="18" fill="#3aa060"/><path d="M100 178 L140 166" stroke="#2a7a48" stroke-width="4"/>
      <ellipse cx="100" cy="132" rx="62" ry="44" fill="#5ac07a"/>
      <ellipse cx="100" cy="146" rx="42" ry="24" fill="#c8f0b8"/>
      <circle cx="68" cy="92" r="22" fill="#5ac07a"/><circle cx="132" cy="92" r="22" fill="#5ac07a"/>
      ${eye(68, 92, 14, '#5a2a0a')}${eye(132, 92, 14, '#5a2a0a')}
      <path d="M74 132 Q100 150 126 132" stroke="#1a4a2a" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M40 74 L100 54 L160 74 L150 82 L100 66 L50 82Z" fill="#c8c8d8"/>
      <path d="M100 54 q-4 -20 10 -30" stroke="#e84a6a" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="56" cy="128" r="6" fill="#ff9ab0" opacity=".6"/><circle cx="144" cy="128" r="6" fill="#ff9ab0" opacity=".6"/>`),
  },
  {
    id: 'mossbeard',
    name: 'Mossbeard',
    title: 'the Elder Treant',
    power: 'vinechain',
    powerName: 'Vine Chain',
    description: 'For one shot, every peg hit sends a vine to light its nearest neighbours.',
    color: '#9ae86a',
    svg: frame('#4a6a2a', '#141e0a', `
      <circle cx="56" cy="56" r="34" fill="#4a8a2a"/><circle cx="100" cy="40" r="38" fill="#5aa032"/><circle cx="146" cy="58" r="34" fill="#4a8a2a"/>
      <circle cx="84" cy="34" r="6" fill="#ff7a9a"/><circle cx="132" cy="44" r="5" fill="#ffe07a"/><circle cx="56" cy="48" r="5" fill="#ff7a9a"/>
      <path d="M58 70 Q60 180 100 186 Q140 180 142 70Z" fill="#7a5a3a"/>
      <path d="M70 90 v40 M84 80 v70 M116 82 v60 M130 92 v40" stroke="#5e4428" stroke-width="3"/>
      <path d="M66 130 Q100 200 134 130 Q120 150 100 150 Q80 150 66 130Z" fill="#8ac85a"/>
      <path d="M72 140 q8 30 14 34 M128 140 q-8 30 -14 34 M100 150 v34" stroke="#6aa03a" stroke-width="4" fill="none"/>
      <path d="M68 100 Q84 92 96 102" stroke="#3a2a18" stroke-width="5" fill="none"/><path d="M104 102 Q116 92 132 100" stroke="#3a2a18" stroke-width="5" fill="none"/>
      ${eye(82, 112, 9, '#2a5a1a')}${eye(118, 112, 9, '#2a5a1a')}
      <path d="M96 124 q4 4 8 0" stroke="#3a2a18" stroke-width="3" fill="none"/>`),
  },
];

export const heroById = (id: string) => HEROES.find((h) => h.id === id) ?? HEROES[0];

export function heroImg(h: Hero) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(h.svg)}`;
}
