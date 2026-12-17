// Hero roster. Each hero grants a unique power when a green peg is hit.
// Portraits are cropped from free CraftPix wizard, fairy, elf, ent and troll sprite packs
// (see CREDITS.md) and live in public/heroes/<id>.webp.

export type PowerId = 'farsight' | 'twinspark' | 'emberball' | 'rumble' | 'lilypad' | 'vinechain' | 'starfall' | 'arrow' | 'shadowstep' | 'flippers' | 'luckyspin';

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
    description: 'A glowing ball clone flies off on the spot, mirrored to the ball.',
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
    description: 'Your next ball grows vines: every peg it hits sends 2–4 vines to light its nearest neighbours.',
    color: '#9ae86a',
  },
  {
    id: 'starmane',
    name: 'Starmane',
    title: 'the Moon Unicorn',
    power: 'starfall',
    powerName: 'Starfall',
    description: 'Eight shooting stars strike unlit pegs across the field, four or five of them orange.',
    color: '#c9b8ff',
  },
  {
    id: 'fennick',
    name: 'Fennick',
    title: 'the Elf Ranger',
    power: 'arrow',
    powerName: 'Piercing Arrow',
    description: 'Charges the next shot: at the ball\'s first peg contact an arrow flies on in its direction and lights every peg in its path.',
    color: '#b6e86a',
  },
  {
    id: 'nyx',
    name: 'Nyx',
    title: 'the Night Elf',
    power: 'shadowstep',
    powerName: 'Shadow Step',
    description: 'The next ball that falls past the bucket slips through the shadows and drops in again from the top.',
    color: '#b48cff',
  },
  {
    id: 'brine',
    name: 'Captain Brine',
    title: 'the Reef Captain',
    power: 'flippers',
    powerName: 'Tide Paddles',
    description: 'Charges the next shot: two ship\'s paddles rise at the bottom corners for that one shot. Click, tap or press Space to flip them, up to 5 times.',
    color: '#5fd0ff',
  },
  {
    id: 'roxy',
    name: 'Roxy',
    title: 'the Lucky Corsair',
    power: 'luckyspin',
    powerName: "Captain's Wheel",
    description: 'Spins the wheel of fortune: it lands on another hero\'s power, a free ball or a 25,000 point jackpot.',
    color: '#ffc84a',
  },
];

/** Display name of a power (Captain's Wheel can hand out every other hero's power). */
export const powerName = (id: PowerId) => HEROES.find((h) => h.power === id)?.powerName ?? id;

export const heroById = (id: string) => HEROES.find((h) => h.id === id) ?? HEROES[0];

export function heroImg(h: Hero) {
  return `${import.meta.env.BASE_URL}heroes/${h.id}.webp`;
}
