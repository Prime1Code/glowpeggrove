// Hero roster. Each hero grants a unique power when a green peg is hit.
// Portraits are cropped from free CraftPix wizard, fairy, elf, ent and troll sprite packs
// (see CREDITS.md) and live in public/heroes/<id>.webp.

export type PowerId = 'farsight' | 'twinspark' | 'emberball' | 'rumble' | 'lilypad' | 'vinechain';

export interface Hero {
  id: string;
  name: string;
  title: string;
  power: PowerId;
  powerName: string;
  description: string;
  color: string;
}

export const HEROES: Hero[] = [
  {
    id: 'thistle',
    name: 'Thistlewick',
    title: 'the Stargazer',
    power: 'farsight',
    powerName: 'Far Sight',
    description: 'Reveals the ball\'s full bouncing path for the next 3 shots.',
    color: '#7fb6ff',
  },
  {
    id: 'lumi',
    name: 'Lumi',
    title: 'the Frost Elf',
    power: 'twinspark',
    powerName: 'Twin Spark',
    description: 'Splits the ball into two glowing wisps on the spot.',
    color: '#ffd0f5',
  },
  {
    id: 'ember',
    name: 'Ember',
    title: 'the Flame Sprite',
    power: 'emberball',
    powerName: 'Emberball',
    description: 'Your next ball becomes a blazing comet that burns straight through pegs.',
    color: '#ff8a3a',
  },
  {
    id: 'grumble',
    name: 'Grumble',
    title: 'the Mountain Troll',
    power: 'rumble',
    powerName: 'Rumble Burst',
    description: 'The green peg erupts in a shockwave, lighting every nearby peg.',
    color: '#b8d070',
  },
  {
    id: 'bog',
    name: 'Bartleby',
    title: 'the Tide Mage',
    power: 'lilypad',
    powerName: 'Lily Leap',
    description: 'A magic lily pad floats at the bottom and bounces your ball back up once.',
    color: '#6ee0a0',
  },
  {
    id: 'mossbeard',
    name: 'Mossbeard',
    title: 'the Old Ent',
    power: 'vinechain',
    powerName: 'Vine Chain',
    description: 'For one shot, every peg hit sends a vine to light its nearest neighbours.',
    color: '#9ae86a',
  },
];

export const heroById = (id: string) => HEROES.find((h) => h.id === id) ?? HEROES[0];

export function heroImg(h: Hero) {
  return `${import.meta.env.BASE_URL}heroes/${h.id}.webp`;
}
