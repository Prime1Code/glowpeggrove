# Credits

Level designs, gameplay code, the cannon/bucket models (built in code) and shaders are original to this project.

Glowpeg Grove is heavily inspired by the **Peggle** games by **PopCap Games**. If you enjoy it, please play the originals too. This is a fan project, not affiliated with or endorsed by PopCap Games or Electronic Arts; Peggle is a trademark of its owner.

## 2D art (CraftPix.net freebies)

All sprites and backgrounds come from free packs by [CraftPix.net](https://craftpix.net), downloaded from
their itch.io store (https://free-game-assets.itch.io) and used under the CraftPix freebie licence
(https://craftpix.net/file-licenses/): free for personal and commercial games, attribution appreciated,
no redistribution of the source files on their own. Files were cropped, recoloured, resized and re-encoded.

| Folder / file | Pack |
| --- | --- |
| `public/bg/meadow, ember, cavern, menu` | Free Cartoon Forest 2D Backgrounds |
| `public/bg/fairy, quarry, lagoon, frost` | Free Fairy-Tale 2D Backgrounds |
| `public/bg/falls, peaks, pines, summit` | Free Horizontal Game Backgrounds |
| `public/bg/grotto, colosseum` | Underwater World Parallax Game Backgrounds |
| `public/bg/isles, canyon` | Elven Land Game Battle Backgrounds |
| `public/ui/*` (boards, icon buttons, stars, toggles, bars; recoloured) | Free Jungle Cartoon GUI |
| `public/ui/btn_*` | Buttons PNG |
| `public/sprites/peg_round.png` | Crystals PNG (recoloured) |
| `public/ui/peg_*.webp` (menu and HUD pegs from the same peg art; gold and red made from the orange one with `tools/pegcolors.py`) | Crystals PNG (recoloured) |
| `public/sprites/peg_brick.png` | Buttons PNG (recoloured) |
| `public/heroes/thistle` (+ `_anim`) | Free Wizard Sprite |
| `public/heroes/ember` (+ `_anim`) | Free 2D Fairy Sprite Sheets |
| `public/heroes/lumi, mossbeard, starmane, nyx` (+ `_anim`) | Free Elf Character Sprites |
| `public/heroes/bog, fennick` (+ `_anim`) | Free 2D Elf Sprite Sheets |
| `public/heroes/grumble` (+ `_anim`) | 2D Trolls Free Sprite |
| `public/heroes/brine, roxy` (+ `_anim`) | Free 2D Pirate Sprites |
| `public/bg/reef` | Underwater World Parallax Game Backgrounds |
| `public/bg/windmill, warden, manor, frostmill` | Free Cartoon Game Backgrounds |
| `public/sprites/hub.png` (crystal) | Crystals PNG |

## Music (Kevin MacLeod, incompetech.com, CC-BY 4.0)

All level and menu music by Kevin MacLeod (incompetech.com), licensed under Creative Commons:
By Attribution 4.0 License (http://creativecommons.org/licenses/by/4.0/). Tracks were loudness-normalised,
given a short fade-out (2.5 s) and re-encoded at 96 kbit/s; the 9 tracks added in build 173 were levelled to about
-18 LUFS like the others. The title music (menu) is "Adventures in Adventureland" and "Glitter Blast" in turn
(`TITLE_MUSIC` in `src/music.ts`). Each hero has a hero theme a level starts with (`HERO_THEMES` in
`src/music.ts`); otherwise the tracks are shuffled during levels (never the same track twice in a row).

| File | Track | Plays as |
| --- | --- | --- |
| divertimento.mp3 | "Divertimento K131" (the menu music until build 173) | level playlist |
| meadow.mp3 | "Monkeys Spinning Monkeys" | level playlist |
| fairy.mp3 | "Dance of the Sugar Plum Fairy" | level playlist |
| glitterblast.mp3 | "Glitter Blast" (ember.mp3 until build 173) | title music (menu), level playlist |
| glade.mp3 | "March of the Spoons" | level playlist |
| lagoon.mp3 | "Teddy Bear Waltz" | level playlist |
| glimmer.mp3 | "Frost Waltz (Alternate)" | hero theme: Lumi the Frost Elf, level playlist |
| waltz.mp3 | "Fairytale Waltz" | level playlist |
| mountain.mp3 | "Hall of the Mountain King" | hero theme: Grumble the Mountain Troll, level playlist |
| merrygo.mp3 | "Merry Go" | level playlist |
| carefree.mp3 | "Carefree" | level playlist |
| duck.mp3 | "Fluffing a Duck" | level playlist |
| snitch.mp3 | "Sneaky Snitch" | level playlist |
| weasel.mp3 | "Scheming Weasel (faster version)" | level playlist |
| galway.mp3 | "Galway" | hero theme: Captain Brine the Reef Captain, level playlist |
| adventureland.mp3 | "Adventures in Adventureland" | title music (menu), level playlist |
| valley.mp3 | "Enchanted Valley" | hero theme: Thistlewick the Stargazer, level playlist |
| aquarium.mp3 | "Aquarium" | hero theme: Bartleby the Tide Mage, level playlist |
| ferret.mp3 | "Industrious Ferret" | hero theme: Mossbeard the Old Ent, level playlist |
| dreamy.mp3 | "Dreamy Flashback" | hero theme: Starmane the Moon Unicorn, level playlist |
| marty.mp3 | "Marty Gots a Plan" | hero theme: Nyx the Night Elf, level playlist |
| amok.mp3 | "Run Amok" | hero theme: Roxy the Lucky Corsair, level playlist |
| calltoadventure.mp3 | "Call to Adventure" | hero theme: Fennick the Elf Ranger, level playlist |
| sergio.mp3 | "Sergio's Magic Dustbin" | hero theme: Ember the Flame Sprite, level playlist |

### Grand Finale: ode.mp3 (Public Domain)

Excerpt ("Freude, schöner Götterfunken", full chorus) from L. v. Beethoven, Symphony No. 9, 4th movement.
Recording: Pro Musica Orchester & Chor Wien, Jascha Horenstein, 1956. Marked Public Domain
(https://creativecommons.org/publicdomain/mark/1.0/) on archive.org, item `horenstein-pantheon-xp-2250`.
Cut to 46 s with fades and loudness-normalised.

## Sound effects (CC0)

All effects are built from samples of the **VS Chamber Orchestra: Community Edition** (Versilian Studios,
CC0 1.0, https://github.com/sgossner/VSCO-2-CE), plus a few synthesised sounds (bubble pop, water drop,
flame and air noise), mixed with a synthetic plate reverb:

- Peg hits `note00`–`note15`: C major pentatonic C4–C7, each note from the nearest harp, marimba,
  upright piano (and, up high, glockenspiel) sample, so nothing is pitched far from its recording.
- Wall tap: log drum. Slow-mo swell: suspended cymbal and timpani rolls. Gong: gong and timpani.
  Rumble: bass drum, timpani, cymbal. Grand Finale bowls and fireworks: glockenspiel glissandi, sleigh bells,
  timpani, bass drum. UI and shot: marimba and harp. Free ball, power, win and fail: piano, harp, bell tree.
  Shield splinter `ice`: a high xylophone flam (G6, C7) over a light shard tinkle from a glass-break
  recording (Miscellania), with a soft attack and the same plate reverb as the peg chimes (`tools/icecrack.py`).

- Card flip `flip` (swish) and `flipland` (snap), relic reveal: the library has no paper or playing card, so a shaker rustle (Camo's Shaker) for
  the swish of the turning card and a quiet slapstick, its wooden body filtered away, for the snap as it lands
  (`tools/cardflip.py`).
- Spending and gaining in a Wildwood Run (`src/spendfx.ts`, `tools/spendsfx.py`), built like the other effects (layered
  VSCO samples in C major pentatonic, stereo plate reverb): `coin` glockenspiel C7 and a soft triangle for each coin
  that lands, `till` sleigh bells and a glockenspiel arpeggio C-E-G-C when a purchase is done, `sink` the game's own
  water drop (lowered) and a soft glockenspiel G4 for each ball offered at a shrine, `glow` a harp arpeggio C-E-G-D-C
  and a bell tree for the glow rising from its water. A ball that arrives plays the peg notes, a step higher each.

Files were re-encoded to MP3 for the web.

## Libraries & fonts

- three.js (MIT), planck.js (MIT), Vite (MIT)
- Lilita One and Nunito via Fontsource (SIL Open Font License 1.1)
