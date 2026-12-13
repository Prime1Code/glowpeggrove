# Glowpeg Grove

An original fantasy peg-shooter for the browser. It is built with **three.js** (WebGL with custom GLSL shaders) and uses **planck.js** (a Box2D port) for physics.

**Play online:** https://prime1code.github.io/glowpeggrove/

> Inspired by **Peggle** by **PopCap Games**.
> Glowpeg Grove is a fan project and is not affiliated with or endorsed by PopCap Games or Electronic Arts. Peggle is a trademark of its owner. All art, music, levels and code here are either original or used under the licences listed in [CREDITS.md](CREDITS.md).

**Trailer:** [media/trailer.mp4](media/trailer.mp4) (45 s, 1080p, recorded from in-game footage)

The game is a fully static site: no server, no login, no external requests. Everything runs in the browser and progress is stored in `localStorage`.

### Install as an app

Glowpeg Grove is a Progressive Web App. It can be installed and then starts full screen from the home screen or app list, also offline.

- **Chrome / Edge / Samsung Internet / Opera:** the browser shows its own standard install bar (on phones) or the install icon in the address bar; the game does not suppress it.
- **Start screen hint:** where the browser has no install UI of its own, the start screen of phones and tablets shows **Get the app** (closable for 7 days) with the steps for this browser: the Share menu on iPhone/iPad, the browser menu on other Android browsers, or first **Open in browser** when the link was opened inside WhatsApp, Instagram and similar apps (they cannot install apps). In Chromium browsers it only appears if no install bar was announced within 3 seconds, and it disappears as soon as one is. It is never shown in the installed app or once Chrome reports the app as installed.
- **iPhone / iPad:** open the page in Safari, tap **Share**, then **Add to Home Screen**.
- **Offline:** a service worker caches the game on the first visit. Music tracks are cached the first time they play; the installed app downloads all of them in the background.
- **Updates:** the app looks for a new version whenever it comes back to the front (and hourly). Once one is ready it switches to it right away, or after the current level, so an installed app never keeps running an old build. Updates fetch every file with the version in the URL, so a CDN copy from before the deploy cannot slip into the new version.

## Development

```bash
npm install
npm run dev      # development server
npm run build    # production build in dist/
npm run preview  # serve the production build
npm run test:saves  # migration chain: test saves written by the oldest build, opened in every build since (needs the full git history)
npm run levels      # check the level files (npm run levels -- format: rewrite them in their layout)
```

`npm run test:saves` (tools/migration-chain.mjs) takes every published build that changed what is stored from git and starts each one on the same browser storage, oldest first, as a player meets them; after every step it checks the saves (Hero Trail, stars, Quick Play, Wildwood, Daily, achievements, statistics), the active profile, the settings and the replays. Each step is also opened directly in the working tree, and saves of a newer structure, damaged saves and the backups are checked. A build that changes what is stored is added to its list.

All asset paths are relative (`base: './'`), so `dist/` can be served from any sub-folder or static host.

## Features

### Levels

There are **20 hand-built levels**, from Mossy Meadow to Frostmill Ruins:

| # | Levels |
| --- | --- |
| 1–5 | Mossy Meadow, Fairy Ring, Ember Hollow, Toadstool Glade, Lily Lagoon |
| 6–10 | Glimmerwood, Moonfall Falls, Skyreach Peaks, Crystal Grotto, Frostthorn Thicket |
| 11–15 | Starlit Pines, Skyharbor Isles, Sunken Colosseum, Emberstone Canyon, Cloudcrest Summit |
| 16–20 | Barnacle Reef, Fortune Mill, Warden's Watch, Mushroom Manor, Frostmill Ruins |

- Pegs can be static, orbiting or sliding.
- **Crystal shields** (Warden's Watch, Mushroom Manor, Frostmill Ruins): a shielded peg needs two hits. The first one shatters the shield with a bright, icy splinter; fireballs and hero powers go straight through.
- Each level has its own painted backdrop and an animated shader layer: pollen, embers, lagoon ripples, glints or snow.
- Every level has the same star goals: 60,000, 130,000 and 220,000 points. Clearing a level with a single ball always earns all 3 stars.

### Heroes

There are **11 heroes**. A green peg triggers the hero's power: a glowing spark flies from the peg to the hero's portrait, which flares up. The first time a hero's power goes off on the Hero Trail, the game pauses once and a card explains it (green peg → hero → power); this happens once per profile and hero. On the Hero Trail, new heroes join as you progress; until then they show only as ??? with the level that unlocks them.

| Hero | Power | Effect |
| --- | --- | --- |
| Thistlewick the Stargazer | Far Sight | The next 3 shots show their path up to the third bounce as a glowing rainbow line |
| Lumi the Frost Elf | Twin Spark | Splits the ball in two |
| Ember the Flame Sprite | Emberball | A molten meteor, more than twice the ball's size, that burns through every peg it touches |
| Grumble the Mountain Troll | Rumble Burst | A shockwave that lights nearby pegs |
| Bartleby the Tide Mage | Lily Leap | A lily pad that bounces the ball back once |
| Mossbeard the Old Ent | Vine Chain | Charges the next shot: each peg that ball hits sends 2 to 4 vines (at random) to its nearest neighbours; vines never spread further |
| Starmane the Moon Unicorn | Starfall | Eight shooting stars light unlit pegs, four or five of them orange |
| Fennick the Elf Ranger | Piercing Arrow | Charges the next shot: at its first peg contact a glowing arrow flies on and lights every peg it passes |
| Nyx the Night Elf | Shadow Step | A lost ball sinks into a shadow rift and drops out of another one at the top |
| Captain Brine the Reef Captain | Flippers | Charges the next shot: two flippers rise in the bottom corners for that one shot, always above the bucket (which then sweeps back and forth between their tips); flip up to 5 times with click/tap, Space or the FLIP button, and a gauge on the bottom rail shows the flips left |
| Roxy the Lucky Corsair | Lucky Spin | A wheel of fortune picks a random power, a free ball or a 25,000 jackpot |

### Rules and scoring

- Clear all orange pegs to win.
- The score multiplier rises to x10 as orange pegs fall.
- The plain aim guide shows a short dotted hint of the direction.
- A purple bonus peg moves every turn.
- **Free balls**
  - The moving bucket (it swings from wall to wall) catches a ball for a free ball.
  - Big single-shot scores also earn free balls.
  - When a shot hits nothing, a lucky coin toss can give one.
- **Style shots** (a tenth in a duel):
  - **Long Shot** (+25,000): an orange peg hit far from the previous peg.
  - **Bank Shot** (+5,000): off a side wall straight into an orange peg.
  - **Orange Rush**: 5 / 7 / 10 orange pegs in one shot pay +10,000 / +15,000 / +25,000 (Orange Rush, Orange Frenzy, Orange Avalanche).
  - **Whirlwind**: 5 / 7 / 9 pegs hit by the ball itself within 0.45 s pay +7,500 / +12,500 / +20,000 (Whirlwind, Tornado, Hurricane); powers and the fireball do not count.
- **Shot effects**
  - Slow-motion zoom on the final orange peg.
  - A big animated warning when only 3 balls are left.
- **Extreme Fever** finale: rainbow rays, a rainbow trail with rainbow sparkles behind the ball, bonus bowls (up to 100,000) and fireworks.
- **Level-clear bonuses**
  - Every ball left over: 10,000.
  - **Aced** (every single peg hit before the finale): 50,000.
  - **Sharpshooter** for needing few balls: 1 ball 120,000 ("One-Ball Wonder"), 2 balls 60,000, 3 balls 30,000, 4 balls 15,000, 5 balls 5,000.

### Game modes and progress

- The main menu's **Play** button opens all game modes.
- **Hero Trail** (formerly Adventure): play through the levels in order; each one brings a new hero to unlock.
- **Quick Play**: any unlocked level with any unlocked hero.
- **Separate records per mode**: Hero Trail, Quick Play, Duel and Endless each keep their own best scores (Hero Trail and Quick Play also their own stars). Only Hero Trail clears and unlocks levels; a Quick Play score never shows up on the Hero Trail. (Saves from before this change copy their old best scores to Quick Play once.)
- **Random hero**: every hero pick (Quick Play, Endless, Duel) has a *Random* choice: the hero is drawn from your unlocked heroes and revealed only when the game starts (a Duel rematch draws again).
- **Random level**: Quick Play and Duel level lists start with *Random Level*: any unlocked level, drawn when the game starts.
- **Hero info**: tap the hero badge during a game to pause and read what the active hero's power does and whether it is charged.
- **Challenges**: 24 special tasks with fixed heroes. Examples: chain 12 pegs, bank shots, the 100K bowl, or clear a level with fewer balls. A challenge opens once Hero Trail has unlocked its level and its hero; locked ones show which Hero Trail level opens them.
- **Endless**: random unlocked levels wave after wave with one hero. Start with 10 balls, get +3 for every cleared wave; score and spare balls carry over. Best run and most waves are saved.
- **Local Duel**: two players on one device, one shared field. Each picks a hero (the same one is allowed) and has 5 balls plus the free balls they earn; players take turns shot by shot, and whoever is out of balls sits out. Every shot scores for its shooter (the big score shows the active player's points in their colour, and after each shot its points fly up from the shooter's entry in the duel bar), and each player builds their own multiplier from the orange pegs they hit (its steps are set on two thirds of the level's orange pegs; the duel bar shows each player's multiplier, and long and bank shots count a tenth); charged powers belong to the player who charged them. The results show each player's orange hits. A round ends when the last orange peg falls (fever fireworks and music, but no bowls and no ball bonus) or both players are out of balls. Two rounds on the same level, the other player starts round 2; the higher total wins, equal totals are a draw. Duels do not count for the Hero Trail or Quick Play scores or for achievements; the Duel level list shows the best single round played on each level.
- **Online Duel**: the same duel rules with a friend on another device, without a game server.
  - One player opens a room and sends the invite link (copy, share or QR code). Whoever opens the link joins; a room holds two players.
  - The host picks the level from their unlocked levels; both players pick from the heroes the host has unlocked. After a match the host picks the next level in the same room, no new link needed.
  - The device whose turn it is plays as usual and streams what it does; the other device replays it step for step about 0.4 s later from the same seed. Both run the same fixed-step physics, ball positions are checked every 12 steps and every shot ends with a comparison of scores and pegs (the shooter's result wins if they ever differ).
  - Messages go through public MQTT brokers over secure WebSockets (several at once, in case one is down). They are end-to-end encrypted with AES-GCM; the 128-bit room key exists only in the invite link after the `#`, which browsers never send to a server, together with the room's own salt (a random UUID made when the room is opened); the AES key and the room's topic are derived from both with HKDF. The brokers still see that two addresses exchange data, and when.
  - Lost messages are sent again on request, so a short connection drop costs nothing; if the other player is gone for longer, a notice offers to leave. Online duels do not count for records or achievements.
  - Local testing: `?brokers=ws://localhost:9001/mqtt` (accepted on localhost only) points the game at a local test broker.
- **Achievements**: overall milestones plus a set of achievements for every level (e.g. One-Ball Wonder).
- **Statistics**: totals per profile (levels played and won, balls shot, pegs hit, best shot and combo, trick shots, shields, Aced games, Endless records, favourite hero). Since build 152 *Best scores* lists the best scores of the playable modes from the save (Hero Trail and Quick Play per level, Wildwood best run, duels and co-op per level or map) and the *Total score* is their sum (it was Hero Trail only); a *Wildwood* group shows runs, wins, best progress and Seeds of Light. Since build 154 Endless and the Daily Challenge are left out of the statistics (their games are taken off *Games played* and *Games won* as far as they were counted per mode; shots, pegs and tricks from them stay in the totals), and the two Endless achievements (Wanderer, Evergreen) are gone; ones already unlocked stay in the save but no longer count. Challenges stay. Everything is read afresh from the save each time the screen opens, and achievements the profile already qualifies for are counted first. The main menu no longer shows score, stars and achievements; save slots show the all-mode total. Since build 157 a level where every peg was hit is called *Aced* everywhere (the per-level achievement, once Clean Sweep, and the statistics row, once Every peg hit); the achievement ids stay `sweep-<n>` in the save. The 50,000 bonus for it (once Perfect Clear) is *Aced* too: banner ACED!, results and the statistics row, which now shows the number of Aced games (the save keeps the bonus points as `stats.perfect`; the row used to show those points). The Save / Load screen no longer has the autosave note. Since build 159 the save is at structure 6: the skill Spring Song is *Shrine Blessing* (id `springsong` became `shrineblessing` in the skill tree and in runs, also the co-op run) and Mastery IV Dry Springs is *Barren Shrines*; 'spring' stops on maps of older runs become 'shrine' stops. A build before 159 keeps such a save untouched but cannot open it. Since build 160 Quick Play shows only its own records: saves migrated from before version 98 without Quick Play records had been given a copy of the Hero Trail's best scores and stars as Quick Play records (so both showed the same total, and the total score counted it twice); a Quick Play entry whose score and stars are exactly the Hero Trail's for that level is taken out when the save is loaded, and the migration no longer copies. Since build 161 the game says *Level* everywhere (once Stage: Level Cleared!, Elite Level, Next Level, Random Level) and *Mastery Tier* for the steps of Mastery; the *Modes* group is now *Games per mode* with “played · won” per mode, and the note “Counted per mode since version 98” is gone. Since build 162 the Quick Play copies are taken out only once, when a save of structure 2 to 5 is brought to structure 6 (builds 160 and 161 did it on every load, also of current saves, imports and Restore, and so could take out a Quick Play record of the player's own that happened to equal the Hero Trail's: a backup from before build 160 still holds it). Terms shared by the game, the code and the save are listed in GLOSSARY.md.
- **Save slots**
  - 3 profile slots with high scores, stars and unlocks. The game always plays with a profile (the first start asks for one).
  - "Save & Quit" keeps a level in progress.
  - Saves are at structure version 6 (src/storage.ts). Older saves (and exports) are migrated on load, also the unversioned ones from before version 98. The code and the save use the game's own words: `adventure` became `herotrail` (records, level in progress, games per mode), a `level` became a `stage` in build 126 (`stageId` of a level saved mid-play, the levels on a Wildwood map); since build 161 the game and the code say *Level* again (`LEVELS`, `LevelDef`, src/levels.ts) and a Mastery step is a *Mastery Tier* (`masteryTier`), while the save, replays and online messages keep the names `stage`, `stageId`, `stages`, `jackpotStages`, `stagePegs` and `mastery`, so older builds and replays still read them, and in the Wildwood `heat` / `heatWon` became `mastery` / `masteryWon`, `bestFloor` became `bestProgress`, and a run keeps `progress` and `coins` (once `floor` and `motes`). Fever *bins* are *bowls* (`FEVER_BOWLS`, a game's `bowl` stat) and a peg with a crystal shield is `shielded` (once `armored`). Stored replay headers are rewritten with the new names; old replays and shared links still play, because their older keys (`lv`, `motes`, `armor`, `bin`) are read under the new names.
  - A save is never lost to a version that cannot read it: a slot saved by a newer version (or damaged) is kept exactly as it is and shown as taken ("saved by a newer version", with Reload) until the player deletes it or puts another save there. Before a build writes the saves for the first time, and at least once a day, a copy of them is kept (`glowpeg.backups`, the last 5; since build 162 the copy with the most progress always stays among them, so a lost profile is not pushed out by later copies without it). Since build 162 a notice stays over every screen while the saves cannot be stored (browser storage full or blocked), until saving works again or it is tapped away.
  - **Restore** (Save / Load) lists every save still found on the device for a profile that is not in a slot, or is further along than the one there: the backups, the save keys of versions before 99, and as a last resort a profile rebuilt from its replays (best scores, stars and levels cleared of the games it still has replays of; src/restore.ts). Restoring puts a copy into a free slot.
  - Slots can be exported and imported as JSON. A slot holds everything of its profile, grouped by mode (Hero Trail, Quick Play, Challenges, Endless, Duel, Co-op, Daily Challenge, Wildwood Run), plus achievements, statistics and the hints already shown.
- **Storage**: the browser keeps four keys: `glowpeg.settings` (settings), `glowpeg.saves` (the active profile and the three slots), `glowpeg.replays` (the replays) and `glowpeg.backups` (copies of the saves). Keys of older versions are only read once, to carry their data over, and are left as they were.

### Next chapter

- **Wildwood Run** (roguelike): a painted trek map that starts at the camp at the bottom and climbs to the boss at the top, over 10 Progress steps of 1–4 stops in four seasons (trails never cross). Each row of the map is a *Progress* step (e.g. “Progress 4/10” on the map card, the run bar, the menu, level intros and results); the code uses the same names as the game (`progress`, `PROGRESS_STEPS`, `SEASONS`, `coins`, `mastery`, `herotrail`). Node types: level, elite level, shop, shrine and a boss at the end (springs are part of the shrine since build 133).
  - **The map** is a forest seen from above, painted once per run from its seed (src/wildterrain.ts): four seasons, one per forest colour: Mossy Glade (Progress 1–3, sunny meadow with flowers), Glimmer Fen (4–6, ponds with lily pads), Thornwood (7–8, red-brown trees and brambles) and the Hollow Grove (9–10: violet trees, glowing mushrooms, a shrine and a shop, then the boss in a ring of standing stones). Stops stand in clearings on stone plinths in even lanes, joined by wide sandy trails that leave each stop straight up and swing into the next; walked trails glow golden with footsteps, the next ones carry marching lights. Trees, rocks and ponds keep clear of every trail. Seasons I–III each end with an elite level, the only stop on their last Progress step (3, 6 and 8), so every trail leads through it; every season has one Progress step of blue levels only (the first step, one of steps 4–5, and step 7), so every trail plays at least one level between two elites; Seasons I and II each have one optional shrine on another step between start and elite, and the third season's shrine waits at the rest before the boss (beside the shop). Every other step has at least one blue level. Other stops are levels, now and then a shop or a shrine; a step never has two shrines and, since build 135, never two shops (runs started before keep their map). Score targets start at 35,000 and grow 6,000 per Progress step, elites ×1.3 (35k, 41k, 61k elite, 53k, 59k, 84.5k elite, 71k, 100k elite; since build 133, runs started before keep the targets of their map). Levels and elites have a quarter more pegs than the Hero Trail level they use: blue round pegs in the widest free gaps, in mirrored pairs, with room for a ball around each, clear of moving pegs' paths, the cannon, the bucket's lane and the top rail (`morePegs` mod, `withMorePegs` in src/game/field.ts; the same for every replay). Trails link neighbouring Progress steps as a staircase (never crossing), with only a few extra links; at the start, each of the three first stops leads to every stop above it. Paths, stop types and levels are random per run (from its seed); the season layout and the gates are fixed. Seasons you have not reached lie under drifting mist and show only “?” plinths; season names stand upright at the left forest edge, in the middle of their forest colour. Stops are the game's pegs (blue level, red elite, gold shop, green shrine with a gate, orange boss) with their score target; your hero floats above the stop you stand on and walks the trail to the next one. Since build 136, every level you have played in this run shows your score on its plaque in place of the target (green, e.g. “50.0K”), and its dialog gives the exact score, the target it had then (reached ✦ or missed) and the level's stats (shots, pegs lit, orange pegs, biggest shot, combo, long and bank shots, free balls, bucket catches, coin tosses, bonus peg, green pegs, powers, gold coins, and fever, perfect, shields, bombs, boss damage and the like where they happened); these results are kept in the run's save (`run.results`, one entry per Progress step, an optional field that older builds keep unread). Tap a peg and its info opens in a dialog over the map (season, Progress, the Hero Trail map it uses, target, reward, danger), with Play or Visit where the trail leads now, and Close; once the dialog is closed, the bar at the bottom of the map keeps the picked stop's Play/Visit (it hides while the dialog is open, so there is only ever one such button). Since build 135 there is no info card beside or below the map. The map info (what each peg stands for; called the map key before build 138) opens from the info button in the map's top right corner; the Skill Tree has the same button in its top right corner for the branches, the Mastery row and how lighting works. The info button is a gold-rimmed violet glass gem with a drawn “i” (`infoBtn`, `infoDialog` in src/wildshop.ts). The run bar (no backdrop of its own) shows hero, balls (silver ball), coins (gold peg; tap for help), progress (step of 10) with pips, mastery, Purple Prize shards and relics. Relics look the same in the shop and in the relic choice after a level: cream-framed cards with a gem badge and their rarity (Common grey, Uncommon green, Rare blue, Epic violet, Legendary gold; the relic chips in the run bar have the same rim colours). A relic or curse chip shows its name, rarity and text in a tooltip over the chip (violet glass, gold rim, pointing at the chip; under it where there is no room above): on a tap, and with a mouse on hover; a tap elsewhere, scrolling or resizing hides it. Nothing is bought, sold or taken on the first tap: the picked card or supply opens once more with Buy/Sell/Take it and Cancel (`confirmPick` in src/wildshop.ts). The Wandering Shop uses the game's own boards: purple price chips with a gold peg, ribbon headings; it sells three relics (since build 136: Common 40, Uncommon 60, Rare 85, Epic 120 coins; Legendary relics are never sold), +3 balls (20), a Seed of Light (50, one per shop) and a cleansing (40).
  - Balls are your life and carry from level to level (15 to start). Every level has a score target: reach it before the balls run out (orange pegs are not required).
  - After each level, pick 1 of 3 **relics**. Since build 136 there are 23 in five rarities (a normal choice draws Common : Uncommon : Rare : Epic with weights 3 : 2 : 1 : 0.5; a rare choice, from elites and the shrine, offers Rare or better, 3 : 1.5, and only falls back to lower rarities when those run out). One of the three can be Legendary: since build 137 with a 2.5% chance after every level and 5% at a shrine (build 136: 5% after levels, none at shrines; one roll per stop, the same after a reroll; never in shops); the choice then says “A Legendary relic glows among them!”.
    - *Common*: Amethyst Lens (the bonus peg scores double), Fox Gate, Lazy River, Featherfall, Merchant's Coin, Frostbite Charm.
    - *Uncommon*: Deep Basket, Spark Pouch, Powder Burr, Four-Leaf Clover, Midas Moth, Honeycomb (every shot adds 5% of its own points on top).
    - *Rare*: Acorn Cache, Giant Slayer, Glass Hammer, Thornvine Seed (Vine Chain only), Violet Geode (one more purple bonus peg on every turn).
    - *Epic*: Moonwell, Sunstone, Golden Bucket (the bucket is 40% wider), Thick Moss (one more green peg on every level).
    - *Legendary*: Heartwood Crown (every peg scores double; style bonuses such as long shots do not), Hydra (the first peg each shot lights sends a second ball off in a random direction, like a hero's extra ball; from the shot's seed, so replays agree).
    - Ember Heart (every 5th ball an Emberball) is no longer offered since build 136; runs that own it keep it and it still works.
  - **The shrine** (springs and shrines are one stop since build 133; since build 159 older runs' 'spring' stops are turned into shrine stops when the save is loaded): one thing per visit: rest (+5 balls), wash away a curse, offer 4 balls for a rare relic, or accept a curse for a rare relic and 30 coins. Shrine Rite (lift a curse) and Kindred (swap the hero) come on top and do not use up the visit. The offers are rows (icon, name, what it costs and gives), like the shop's supplies, so long curse texts stay readable on phones.
  - **Score target**: a Wildwood level is only won with its score target reached. Clearing every orange peg below the target ends the level as lost (“Target Missed”); before build 132 it counted as won. In the game the target sits off the field, out of the aim line's way (since build 135): in landscape beside the score plate, between it and the pause button (the target over its bar; where that gap is narrow, as on phones held sideways, in three small rows: the word, the number, a thin bar), and in portrait in its own row right above the score plate, with the multiplier tower lifted above it. Only where not even the small form fits beside the plate does it go back to the top of the field.
  - **Four-Leaf Clover**: when it decides a coin toss, the clover pops up beside the coin, glows and sends a green spark into it as it lands; the toss reads “Four-Leaf Clover”.
  - **The boss levels** of the run use the co-op map's extra pegs too (79–103 pegs instead of 56–69).
  - **Curses** come from shrine pacts (e.g. Heavy Air, Leaky Basket, Greedy Roots, Thin Pockets) in exchange for a rare relic and coins (the only way to get one). Shrines and shops can wash them away.
  - **Coins** are the run's currency: from cleared levels and gold pegs, spent in the shop on relics, +3 balls, a Seed of Light (one per shop) or cleansing.
  - **Bosses**: a big peg with hit points. Every ball contact hurts it for 1 hit point (an Emberball too, so no hero has the edge) and every orange peg lit sends a spark for 2. After an orange spark, the purple peg hit later in the same shot sends a combo spark for 1 more. At each third of its health it rages and makes a skill call. Every boss has the same ten skills and uses one per call, in an order shuffled for each fight (none twice before all ten have come; from the game's seed, so both devices of an online game agree): *crystal shields* (the six pegs nearest to it), *regrowing pegs* (the eight nearest cleared blue pegs grow back, up to three of them orange), *crystal armor* (its next hit only breaks the armor), *orange shuffle* (the orange pegs move to other places), *healing* (3 HP), *crystals* (shields on six pegs all over the field) and four curses on the next shot (*fog*: no aim line; a *shrunken*, a *racing* or a *leaky* bucket); the rage message shows on a plate below the turn banner for about five seconds (several in a row queue up). A boss never runs its field dry: when no orange peg is left at the end of a turn, it sheds three new ones (blue pegs turn orange; with too few blue pegs left, cleared pegs grow back orange). In co-op the field grows back too: when fewer than 20% of its pegs are left at the end of a turn, 30% of them grow back at their old places (orange ones orange, the rest blue), with one green peg or one more red peg (even odds); this can happen again whenever the field drops below 20%. There are four of them, each on its own map: Thornking, Lantern Wyrm, Frost Colossus, Mire Hydra, with half the co-op rule's hit points (30, 32, 34, 36).
  - **Skill tree** (Wildwood only): a glowing tree in the night grove. Every skill is a peg: light it with Seeds of Light. A new grower starts with 7 Seeds, enough for two first skills (e.g. Deep Pockets I + Second Look); every run brings more. Seeds also come on the way, kept even if the run fails: +1 for every elite or boss won, and one per shop for 50 coins. Four branches of eight grow from the Heartwood (two steps, a fork, a joint either side of the fork leads to, a second fork and a crown):
    - *Deep Pockets* (balls): Deep Pockets I–III (+2/+2/+3 starting balls), Big Bucket (25% wider bucket), Thick Bark (+2 balls on elites), Shrine Blessing (resting at a shrine +3 balls), Second Wind, Last Light (once per level the last ball splits on its first peg).
    - *Fortune* (relics): Second Look, Third Look (rerolls), Keepsake, Ash Charm (the first curse fizzles), Purple Prize (lighting the purple peg gives a shard, three shards one more relic), Wide Choice (4 relics to pick from), Shrine Rite (shrines lift a curse for free, without using up the visit), Twin Treasure (2 relics from elites).
    - *Merchant* (coins): Coin Purse, Haggler, Extra Shelf (4 relics in shops), Long Shot Tips (5 coins per long shot), Pawnbroker (sell relics for half), Ball Bag (swap a relic reward for 3 balls), Gold Vein (+2 gold pegs), Golden Hoard (10% interest after each level).
    - *Kindred* (heroes): Kindred (swap heroes at shrines), Warm Hands (resting powers up the next level), Echo (the first green peg gives one charge more), Encore (all green pegs lit: +2 balls), Green Bloom (+1 green peg), First Spark (start with a power charge), Deep Well (bucket catches charge the power), Twin Souls (pick two heroes, switch on the map). For instant powers a charge becomes one more green peg (or 2,500 points).
  - **A run starts in the Skill Tree**: New Run opens it first (skills and the mastery tier are chosen before the hero sets out), then the hero pick. On the map, the Skill Tree button always sits in the top right corner of the panel (a round frame holding a small tree with pegs for fruit, the Seeds of Light to spend under it; it glows while a skill can be lit). Every skill lit before the start counts for that run. Lit on the way, the 22 skills that work during a run (in levels, shops, shrines and rewards) join it at once; the 10 that give something when a run starts (Deep Pockets I–III, Coin Purse, Second Look, Third Look, Keepsake, Ash Charm, Second Wind, Twin Souls) count from the next run on (`skillNow`, `litOnTheWay` in src/wildwood.ts). The skill card on the map says which. Since build 165 the hero pick of a run (solo and Wildwood co-op) shows every hero, the locked ones as ??? with the Hero Trail level they join in, like the other hero picks; tapping one says so. Since build 166 the Kindred swap at a shrine shows every hero the same way (the run's own heroes always count as open).
  - The map's **Progress** shows the step as a big number with the ten steps as pegs beside it.
  - **Mastery** levels sit in their own red row above the Skill Tree (I–V): optional harder runs for more Seeds of Light, each including the ones below it. I Bad Luck (no coin toss wins, +25%), II Greedy Roots (targets +15%, +50%), III Iron Bark (elites carry twice the crystal shields, +80%), IV Barren Shrines (resting at a shrine gives 2 balls less, +120%), V Wrath (the boss has 30% more hit points and also uses a skill every 3rd shot, +200%). Mastery I opens with the first boss win, each further level with a win on the one below.
  - Leaving mid-level keeps the run; continuing restarts that level with the balls you had.
- **New peg types** (used by relics, daily rules and elites): gold (250 points and coins), bomb (blasts the pegs around it), ice (two hits, 300 points), portal pairs (the ball comes out of the partner).
- **Daily Challenge**: the same level, hero, peg layout and rule of the day for everyone (picked from the UTC date; 14 rules such as Featherfall, Gold Rush, Powder Keg, Thrift). Best score and tries per day, a day streak, and a share text. The day's best try is kept as a saved replay.
- **Menus**: *Play* lists Hero Trail, Quick Play, Challenges, Wildwood Run and *Multiplayer* (Endless and Daily Challenge are hidden for now via `HIDDEN_MODES` in src/main.ts; their code and records stay); *Multiplayer* holds Local Duel, Local Co-op, Online Duel and Online Co-op. *Replays* sits on the main menu.
- **Back arrow**: since build 138 it sits on the top-left corner of the screen's board (moved there in `h()` in src/main.ts) instead of the screen's far corner; where the board reaches the screen's edge it moves in just enough to stay in view.
- **Screen switches**: since build 139 the darkened screen edges stay put when a menu changes (only the content fades in and the board pops in), and no scrollbar flashes while the board pops in (`popping` in `h()`); the screen keeps its scrollbar gutter on both sides so nothing shifts.
- **Score target (Wildwood)**: since build 140 the target panel is dressed like the score plate beside it: deep indigo in a gold bevel, gold lettering, and a gold fill in a dark groove that glows brighter once the target is reached. The shrine's map card names all it offers: its reward line adds the 5% Legendary chance and the 30 coins of a pact, its danger line the price (4 balls or a curse).
- **Wooden boards everywhere**: since build 140 the results cards (level, Endless, Duel, Co-op, Daily, Wildwood), the Hero Power card and the network notice are the same textured wooden board as every other panel (tooltips stay as they are). Since build 165 the stat tiles on the results cards (level, Endless wave and Endless run) use the same darker inset as the hero cards and the statistics groups, instead of coloured frames.
- **Peg art everywhere**: since build 141 every peg shown in the menus is the real peg art (`PEG_ART` in src/wildview.ts) instead of a drawn circle: the Hero Power card, the green peg in a level's intro text and the red peg in the co-op map list.
- **Run seed**: since build 140 a new Wildwood run's seed mixes the browser's own random source (`crypto.getRandomValues`) with `Math.random` and the clock (`runSeed()` in src/wildwood.ts); it is still a number below 1e9, as stored before.
- **Relics as data**: since build 142 the Wildwood relics live in `src/data/relics.json` (the relic editor's export, format version 2): name, icon, text, rarity, an optional family and tier (I to V), where they appear (normal runs, Mastery Tiers, a chance to be in the draw at all) and a list of effects. `applyEffect` in src/wildwood.ts turns each effect into the game's rule changes; `relicRun` reads the run-wide ones (shop prices, score targets, balls after a level). Effects: a peg kind's points times X (`colorMult`), X pegs of a kind per level (`stagePegs`) or per turn (`shotPegs`), a used-up peg coming back with a chance every Y shots, on its own place or another (`respawn`), the ball splitting on the X-th hit of a kind into Y more balls (`split`), X bad mods fewer on the red wheel (`redRemoveBad`), points for an extra charge of an instant power (`chargePoints`, before fixed at 2,500), coin luck, coins per gold peg, power charges, boss damage, bucket, gravity, shot bonus, shields. Tiers: a run counts only its highest tier of a family, is offered only higher ones, and one tier per choice; taking a higher tier replaces the lower one in the run. Relics no longer in the data (Frostbite Charm, Golden Bucket, Ember Heart) stay in the code as retired ones, so runs that carry them keep them. The new effects draw random numbers only when a relic uses them (pegs per turn and returning pegs with their own seed), so replays without them play exactly as before.
- **How to Play** (short since build 152): aiming and shooting, orange pegs and the bucket, Extreme Fever, and the four main peg colours (orange, blue, purple, green) with their art. Other pegs are shown and explained in the game.
- **Since build 143**: every peg kind works everywhere in relic effects (blue, orange, green, purple, gold, bomb, ice, portal and red: per level, per turn and returning). A red peg from a relic joins the red wheel (without the boss-only mods on levels without a boss), a portal peg pairs with the farthest blue round peg, a purple peg from a relic stays purple. Hero effects: power charges per lit peg of a kind (`chargeOnHit`, powers with charges; a charge is one more shot of the power), Twin Spark balls per peg of a kind (`twinBalls`), more Starfall stars on orange pegs (`starfallOrange`), Piercing Arrow in X more directions evenly round the circle (`arrowDirs`), Shadow Step bringing the ball back X more times per shot (`shadowRepeat`). New relic families: Lasting Spell, Power Crystal, Twin Flame, Comet Tail, Quiver, Night Veil.
- **Since build 167**: Grumble's Rumble Burst has its own relic family, *Tremor Stone* I–III (Uncommon, Rare, Epic; only offered to Rumble Burst heroes): the shockwave reaches 1.25×, 1.5× or 2× as far (`rumbleRadius`, base reach `RUMBLE_RADIUS` 2.7; the shockwave on screen grows with it). Replays without it play as before.
- **Skills as data** (since build 143): the Skill Tree and the Mastery Tiers live in `src/data/skills.json`: per skill name, text, price in Seeds of Light, branch and place (four branches of eight), its needs (all of them, or any one), whether it works at once when lit during a run (`now`) and its effects, the same effect blocks as relics plus the run ones (starting balls and coins, rerolls, Second Wind, Keepsake, elite balls, shrine balls, shop shelf, pawn, hoard and so on). Each Mastery Tier has a title, text, Seeds bonus and its harder effects. `runEffects`/`runFx` in src/wildwood.ts add up skills, relics and Mastery Tiers; a run plays exactly as in build 142.
- **Relics in the level** (since build 148): a Wildwood level shows the run's relics and curses beside the field as the same chips as on the map (tap or hover for the tooltip; a tap never shoots): in landscape between the ball count and the ball tube (the tube keeps at least its minimum length), in portrait under the ball tube. With many relics the chips get smaller to fit.
- **Relic Collection** (since build 143): a button in the Wildwood menu shows every relic you have carried on a run. Tiers of a relic share a row that scrolls sideways (tiers not found yet are dim); single relics have a row each. The book keeps them in `wild.found`, an optional field (older builds keep it, as they keep the whole Wildwood book); a run under way counts at once.
- **Relic picks** (since build 144): the relic effect `relicPicks` lets you take X more relics after a won level, chosen per level kind (normal level, elite, boss; a boss win ends the run, so there are none there). Twin Treasure's extra elite pick counts on top.
- **Wildwood Co-op** (since build 144, *Multiplayer → Wildwood Co-op*): a Wildwood Run with a friend, each on their own device, opened like the Online Duel with an invite link.
  - Both walk the same map (one seed), each with their own run: balls, coins, relics, curses, skills, Seeds of Light. Bonuses are never shared. The host picks the mastery tier (only levels both have opened); each player lights skills and picks a hero as in a normal run.
  - A level is played together after an invitation; elites and the boss always are. Together means one field, taking turns, each with their own balls, against a team target of 1.6 times the average of both players' targets. Each player's relics and skills count on their own shots only; the field is the level as it is at the run's mastery tier (no extra pegs, bucket or gravity from either player's relics). Afterwards each player picks from their own relic choice, never the same relics as the friend (the host draws first; the guest's choice leaves those out).
  - Invitations (since build 148, replacing *Wait for …*): a level reached on the map offers *Invite <friend>* and *Play alone* (elites and the boss: only the invitation, since build 150 without exception). The invitation can be sent only while the friend is free: on the map, or choosing how to play a stop (not in a level, shop or shrine; the button stays grey until then). The friend gets it as a message with *Join* and *Decline*. Join: they go to that stop with you (when their trail leads there on this step), or, when they are through this step already, they lend a hand with their own balls: their own stop and step stay as they were, they keep the balls left and the coins from gold pegs. Declined: you are asked again (invite again, or play alone where that is allowed). Both choosing to try one stop again play it together when one invites the other. The friend's hero stands on the shared map where they are.
  - **Try again** (since build 148, also in a solo run): every orange peg gone but the score target missed ends the level as *Target Missed* with *Try Again*: the same level starts over with the balls left (no score, no result on the map, no second Thick Bark bonus). Only out of balls (or the boss) loses the level as before. In co-op a level played together is tried again by each player with their own balls left; a player with none marks the step as lost.
  - The next Progress step opens once both players are through the current one (a shop or shrine always counts). If neither made it (a level lost by both, or the boss), the run ends for both and its Seeds of Light are counted; back to the Multiplayer menu. **Every player needs at least 1 ball to start a level** (since build 149): a player with none (out of balls while the friend made it, or after playing together or helping) can still visit a shop for balls, but entering a level without a ball ends the run for both, with a dialog on both sides. Through a step (a level won, also with the last ball, together, or as a helper whatever their own step brought) but with no ball left: a dialog offers **+3 balls for twice the shop's price** or **+3 balls for a random relic** of yours; with neither coins nor relics, only *End the Run* (for both; Seeds of Light are counted as always). While the dialog is open the friend cannot invite you.
  - Leaving the room keeps the co-op run; a new room with the same friend carries it on where it stood (a level left unplayed is offered again). Starting a new co-op run ends an older saved one (its Seeds are kept) after a confirmation. The co-op run is saved separately from your own run in `wild.coopRun` (id, partner's name, your run, your result per step, the relics offered after the last level played together); older builds keep that field untouched. A saved co-op run from a newer build is never replaced: co-op then asks to update the game.
  - Levels played together are not recorded as replays.
- **Skill Tree**: on desktop (from 1100px wide, with the info card beside the tree) the Mastery bar starts at the tree's left edge.
- **Screens stay put**: a click that redraws the same screen (buying in the shop, picking a peg in the Skill Tree, the shrine, any menu) keeps its scroll position and does not replay the fade and pop of a new screen (`h()` in src/main.ts). On phones the Skill Tree is zoomed out a little (`.wt-svg` min-width 600px), so it needs less side scrolling.
- **Replays**: every game is recorded: Hero Trail, Quick Play, Challenges, each Endless wave, Daily, Wildwood, each Duel round and every Co-op fight, on one device or online (both players' shots; online, each device keeps its own copy). After a game: *Watch Replay* (solo, and local Duel and Co-op once over), *Save Replay* or *Share*. The *Replays* menu (on the main menu) keeps up to 40 saved and the last 8 recent ones.
  - Each replay carries its details: mode, level or map, mastery tier, Duel round, Daily date, the build it was recorded with, every player's name, hero, score and statistics, the result and its length. The list shows them; Duel and Co-op replays play back with both players' turns.
  - A replay stores only the inputs (seed, aim, shots, flips) plus short checks, and plays back through the same fixed-step physics, at 1×, 2× or 4×. A shared link (`#replay=…`, about 10 KB, deflate-compressed) opens the replay directly; no server involved.
- **Online Co-op**: like the Online Duel, one player opens a room and sends the invite link (the link joins whichever kind of room the host opened). Both players take turns on one of the ten co-op boss maps (tougher bosses, 9 balls each; the first four maps are fuller than their Wildwood Run versions; the first seven maps bring more orange pegs (17–24), the Crystal Golem 20; the Chainlord has 22 orange pegs; every boss's hit points follow one rule: 60 on the first map, +4 on each further map (92 on the ninth), +6 per mastery tier; the two Twin Wardens share the tenth map's 96, 48 each on Normal, and each gets +5 per mastery tier), share the multiplier and fight the boss together. When the boss falls the fever bowls open, as in a solo level (the bowl's points go to the player who shot). The results show the boss's health, the team score and each player's boss damage; after a win the host can go straight to the next boss.
- **Local Co-op**: the same boss fights on one device, like the Duel: pick a boss, both players pick a hero, take turns with 9 balls each. After a win, *Next Boss* moves on to the next map.
- **Co-op maps**: the four Wildwood bosses, then six co-op-only maps: Ember Drake's Spire (spiral arms wheeling round the boss), Storm Roc's Eyrie (the boss circles a nest), Toadstool Queen's Ring (three rings turning against each other), Crystal Golem's Maze (brick walls with moving gaps), Chainlord's Gorge (six swinging chains of pegs, the boss sliding above them) and The Twin Wardens' Court (two bosses at once, each with its own health bar; 18 balls each and far more pegs; a fallen warden leaves the field, the fever starts when both are down).
- **Red pegs** (co-op, from the sixth map on): one red peg sits on the field and moves every turn, like the purple one, until it has been hit twice. A hit spins a wheel of mods for the next shot, so usually your partner's. Each fight draws 7 of the 19 mods for its wheel (5 good, 2 bad, from the game's seed), and the wheel lands on a good one three times in four (their slices are wider), and always on a good one after a bad one. Good (green): *Boss Stun* (the boss stands frozen, its shields drop, every hit does double damage; afterwards it catches up), *Orange Bloom* (three blue pegs turn orange), *Giant Ball*, *Gift* (one ball more), *Big Bucket*, *Spark Storm* (orange sparks do 3 damage), *Lucky Clover* (double points), *Shield Breaker* (every crystal shield shatters), *Orange Buddy* (every orange peg the ball touches sends a spark to a random other orange peg and lights it too), *Magnet Ball* (drawn to orange pegs and the boss) and *Multiplier Surge* (one step higher). Bad (red): *Boss Heals* (3 HP), *Fog* (no aim line), *Crystal Armor* (the boss's first hit only breaks a shield), *Shrunken Bucket*, *Orange Shuffle* (the orange pegs move to other places), *Racing Bucket*, *Leaky Bucket* (no free ball from a catch) and *Iron Crystals* (six pegs grow shields). A chip under the boss bar shows the mod won and the one in force. The wheel is drawn from the game's seed, so both devices of an online game agree.
- **Co-op stars**: each map earns up to three stars for the team's score (both players together), as on the Hero Trail: 60K / 120K / 180K, on the twin map 100K / 200K / 300K. The map list shows each map's best team score and stars; online, both players keep them in their own profile. They are separate from Hero Trail's stars. As on the Hero Trail, each ball left after a won fight adds 10,000 to its owner's score.
- **Co-op mastery**: three stars on a co-op map open its *Mastery I*; three stars on a mastery tier open the next, up to *Mastery III*. Tapping such a map opens a small sheet to pick the level (each line says what it changes; locked levels say what opens them); three mini red pegs on the card's hero portrait show the levels open and those won with three stars (gold ring). Each level gives every boss 6 hit points more (see above) and more skill calls: besides raging at each third of its health, a mastery boss uses its next skill every 4th shot at Mastery I, every 3rd at II, every 2nd at III. Each level also adds one red peg to the fight, on every map (so up to five on the later maps), and its wheel is fairer to the boss (a good mod two times in three instead of three in four); from Mastery II there is one green peg more. Online, the host picks the level from their own profile; a three-star win counts for both players.
- **Co-op progress**: the ten boss maps open one by one, starting with the first; defeating a boss opens the next. A map won with a friend who is further along counts as won for you too (it opens, with its record and stars), but skips nothing: your own next map stays the same, and once you reach a map you have already won, your line jumps past it. The next map opens the moment the boss falls. Online, it opens for both players (each in their own profile); if one player's connection drops during the celebration, the other still gets the results of the won fight, and the host picks from the maps they have open. As in the Online Duel, both players choose from the host's unlocked heroes (locally: from the profile's).
- Daily, Wildwood and co-op games do not count for the Hero Trail's stars, records or achievements (co-op keeps its own stars and best scores).

### Graphics

- Cartoon fantasy 2D art from free CraftPix.net packs:
  - painted backgrounds
  - glossy gem peg sprites
  - a wooden/purple board GUI
  - animated hero sprites (idle and attack)
- Jewel pegs use a custom shader. Brick pegs are curved glass segments that follow their arcs.
- The gold play-field frame, bronze launcher and fever bowls are modelled in code.
- **Rendering**
  - Instanced pegs with hit glow and dissolve.
  - A GPU particle system.
  - Unreal bloom.
  - 4x MSAA anti-aliasing.
- **Post-processing**: shockwave distortion, chromatic aberration, slow-motion grading and vignette.

### Audio

- **Music**: 14 tracks by Kevin MacLeod (CC-BY 4.0). They are shuffled during levels, and the same track never plays twice in a row.
- **Extreme Fever**: Beethoven's "Ode to Joy" (public-domain recording).
- **Sound effects**: CC0 sound effects built from orchestral samples. Peg-hit chimes rise in pitch with every hit. The crystal shields splinter with a quick high xylophone flam over a light tinkle of shards from a glass-break recording of the same library, in the same reverb (`tools/icecrack.py`).

### Settings and devices

- **Settings**
  - Music and effect volumes.
  - Graphics quality, anti-aliasing and bloom.
  - Frame rate limit (30, 60 or 120 FPS; 60 by default) and an optional FPS meter.
  - Screen shake, slow motion and the aim guide.
  - Colour-blind peg marks.
  - Fullscreen.
- **Performance**: the render resolution has a pixel budget per quality setting, and it lowers itself when frames take too long (e.g. a high-density tablet in fullscreen).
- The main menu shows the build version (bottom right), matching the published test build.
- The game works with mouse/keyboard and touch, in portrait, landscape and near-square screens.
- With a mouse, the game uses its own arrow cursor.

## Controls

| Action | Mouse | Keyboard | Touch |
| --- | --- | --- | --- |
| Aim | move | ←/→ (Shift = fine) | drag |
| Fire | click | Space / Enter | FIRE button |
| Flip (Flippers) | click / hold | Space / Enter (hold) | FLIP button / tap |
| Pause | ❚❚ button | Esc / P | ❚❚ button |
| Hero info | click the hero badge | – | tap the hero badge |

## Deployment (GitHub Pages)

`.github/workflows/pages.yml` builds the game and publishes `dist/` to GitHub Pages on every push to `master`, the default and only branch.
The build also writes `dist/sw.js` (from `pwa/sw.js`, see the `glowpeg-pwa` plugin in `vite.config.ts`) with the list of files to cache offline. The app manifest and icons are in `public/`.
It needs **Settings → Pages → Source** set to **GitHub Actions**. That is already done for this repository.

## Code layout

- `src/game/Game.ts`: one level's game: turns, shots, scoring and its state. Its other parts live next to it:
  `rules.ts` (types and constants), `field.ts` (the field's bodies: walls, pegs, flippers, bucket), `world.ts`
  (the planck.js world, shots and the aim line), `hits.ts` (peg hits, fever, scoring), `powers.ts` (hero powers),
  `boss.ts` (boss fights), `redwheel.ts` (the red wheel of co-op), `netsync.ts` (online sync)
- `src/render/Renderer.ts`: three.js scene, camera and post-processing; next to it `materials.ts` (colours,
  textures), `meshes.ts` (pegs, flippers, boss), `effects.ts` (particles, shake, hero, fever), `trails.ts` (ball
  trail, aim line), `fieldview.ts` (drawing a level each frame)
- `src/render/shaders.ts`: all GLSL shaders
- `src/render/heroAnim.ts`: hero sprite-sheet frame data
- `src/GameView.ts`: connects the game to rendering, audio and input; `src/gamehud.ts` (the HUD) and
  `src/gamefx.ts` (popups, banners, wheels, flashes) are its methods in files of their own, `src/viewshared.ts`
  what they share
- `src/methods.ts`: adds an object of methods to a class (how the classes above are split into files)
- `src/main.ts`: start, profiles' state, title and mode menus, Hero Trail, playing a level and its results
- `src/duelscreens.ts`, `src/coopscreens.ts`, `src/onlinescreens.ts`, `src/menuscreens.ts`,
  `src/endlessscreens.ts`: Duel, Co-op, Online, the menus' own screens (achievements, challenges, profiles,
  settings, statistics, heroes, how to play, credits) and Endless; main.ts hands them what they share as `app`
- `src/data/levels/`: the levels, one JSON file each: Hero Trail `000`–`019`, Wildwood bosses `100`–`103`, Co-op
  maps `200`–`209` (name, theme, balls, star goals, and one line per peg: position, shape, motion, shield, boss).
  `src/levelfile.ts` (`LevelFile`) reads a level file (every field checked, errors name the file and the field) and
  writes one; `tools/levels.mjs` (`npm run levels`) checks them all. A level is changed by editing its file.
- `src/levels.ts`: what a level is (`LevelDef`), and the levels read from their files; `src/heroes.ts`: heroes
- `src/progress.ts`: stars, achievements and challenges
- `src/game/mods.ts`: rule modifiers (relics, curses, daily rules)
- `src/bosses.ts`: the boss levels (Wildwood finales, co-op) and their mastery tiers
- `src/wildwood.ts`, `src/daily.ts`, `src/replay.ts`: Wildwood Run, daily challenge, replay recording and playback
- `src/replayscreens.ts`, `src/dailyscreen.ts`, `src/wildscreens.ts`: the screens for Replays, the Daily Challenge
  and the Wildwood Run; `src/wildshop.ts` (relic choice, shop, shrine, end of a run), `src/wildcoop.ts` (Wildwood
  Co-op) and `src/wildtree.ts` (the Skill Tree) are parts of the Wildwood screens; `src/screenctx.ts`: what
  main.ts hands them
- `src/wildview.ts`: the Wildwood map and skill tree, drawn as SVG
- `src/audio.ts`, `src/storage.ts`: audio manager, settings and save slots
- `src/pwa.ts`, `pwa/sw.js`: app install prompt and the offline service worker

See [CREDITS.md](CREDITS.md) for asset licences.
