// Music tracks, the level playlist and the hero themes. All by Kevin MacLeod (incompetech.com, CC-BY 4.0),
// except the Grand Finale ode (Beethoven 9/IV, Horenstein 1956, public domain). See CREDITS.md.
// Picked to sound alike: playful acoustic / orchestral pieces (celesta, flutes, strings, harp, glockenspiel,
// woodwinds), feel mostly bouncy, bright, humorous or mystical. Playback lives in audio.ts.

/** Track name -> file in public/audio/music (without .mp3) */
export const MUSIC = {
  divertimento: 'divertimento', // Divertimento K131 (the menu music until build 173)
  meadow: 'meadow', // Monkeys Spinning Monkeys
  fairy: 'fairy', // Dance of the Sugar Plum Fairy
  glitterblast: 'glitterblast', // Glitter Blast (ember.mp3 until build 173)
  glade: 'glade', // March of the Spoons
  lagoon: 'lagoon', // Teddy Bear Waltz
  glimmer: 'glimmer', // Frost Waltz (Alternate)
  waltz: 'waltz', // Fairytale Waltz
  mountain: 'mountain', // Hall of the Mountain King
  merrygo: 'merrygo', // Merry Go
  carefree: 'carefree', // Carefree
  duck: 'duck', // Fluffing a Duck
  snitch: 'snitch', // Sneaky Snitch
  weasel: 'weasel', // Scheming Weasel (faster version)
  galway: 'galway', // Galway
  adventureland: 'adventureland', // Adventures in Adventureland
  valley: 'valley', // Enchanted Valley
  aquarium: 'aquarium', // Aquarium
  ferret: 'ferret', // Industrious Ferret
  dreamy: 'dreamy', // Dreamy Flashback
  marty: 'marty', // Marty Gots a Plan
  amok: 'amok', // Run Amok
  calltoadventure: 'calltoadventure', // Call to Adventure
  sergio: 'sergio', // Sergio's Magic Dustbin
  ode: 'ode', // Grand Finale: Ode to Joy
} as const;
export type MusicName = keyof typeof MUSIC;

/** Title music: the menu plays these in turn (when one ends, the other follows). */
export const TITLE_MUSIC: MusicName[] = ['adventureland', 'glitterblast'];

/** Tracks shuffled during levels. */
export const PLAYLIST: MusicName[] = [
  'divertimento', 'meadow', 'fairy', 'glitterblast', 'glade', 'lagoon', 'glimmer', 'waltz', 'mountain', 'merrygo', 'carefree', 'duck',
  'snitch', 'weasel', 'galway', 'adventureland', 'valley', 'aquarium', 'ferret', 'dreamy', 'marty', 'amok', 'calltoadventure', 'sergio',
];

/** Hero theme: the track a level with this hero starts with (hero id -> track). Every theme is also in the playlist. */
export const HERO_THEMES: Record<string, MusicName> = {
  thistle: 'valley', // Thistlewick the Stargazer: Enchanted Valley
  lumi: 'glimmer', // Lumi the Frost Elf: Frost Waltz (Alternate)
  ember: 'sergio', // Ember the Flame Sprite: Sergio's Magic Dustbin
  grumble: 'mountain', // Grumble the Mountain Troll: Hall of the Mountain King
  bog: 'aquarium', // Bartleby the Tide Mage: Aquarium
  mossbeard: 'ferret', // Mossbeard the Old Ent: Industrious Ferret
  starmane: 'dreamy', // Starmane the Moon Unicorn: Dreamy Flashback
  fennick: 'calltoadventure', // Fennick the Elf Ranger: Call to Adventure
  nyx: 'marty', // Nyx the Night Elf: Marty Gots a Plan
  brine: 'galway', // Captain Brine the Reef Captain: Galway
  roxy: 'amok', // Roxy the Lucky Corsair: Run Amok
};
