# Glowpeg Grove

An original fantasy peg-shooter for the browser. It is built with **three.js** (WebGL with custom GLSL shaders) and uses **planck.js** (a Box2D port) for physics.

**Play online:** https://prime1code.github.io/glowpeggrove/

The game is a fully static site: no server, no login, no external requests. Everything runs in the browser and progress is stored in `localStorage`.

### Install as an app

Glowpeg Grove is a Progressive Web App. It can be installed and then starts full screen from the home screen or app list, also offline.

- **Chrome / Edge (Android, Windows, macOS, Linux, ChromeOS):** use **Install App** in the main menu, or the install icon in the address bar.
- **iPhone / iPad:** open the page in Safari, tap **Share**, then **Add to Home Screen**. The **Install App** button in the menu shows these steps.
- **Offline:** a service worker caches the game on the first visit. Music tracks are cached the first time they play; the installed app downloads all of them in the background.
- **Updates:** a new version is picked up on the next start after it has been deployed.

## Development

```bash
npm install
npm run dev      # development server
npm run build    # production build in dist/
npm run preview  # serve the production build
```

All asset paths are relative (`base: './'`), so `dist/` can be served from any sub-folder or static host.

## Features

### Stages

There are **15 hand-built stages**, from Mossy Meadow to Cloudcrest Summit:

| # | Stages |
| --- | --- |
| 1–5 | Mossy Meadow, Fairy Ring, Ember Hollow, Toadstool Glade, Lily Lagoon |
| 6–10 | Glimmerwood, Moonfall Falls, Skyreach Peaks, Crystal Grotto, Frostthorn Thicket |
| 11–15 | Starlit Pines, Skyharbor Isles, Sunken Colosseum, Emberstone Canyon, Cloudcrest Summit |

- Pegs can be static, orbiting or sliding.
- Each stage has its own painted backdrop and an animated shader layer: pollen, embers, lagoon ripples, glints or snow.
- Every stage has the same star goals: 60,000, 130,000 and 220,000 points.

### Heroes

There are **9 heroes**. A green peg triggers the hero's power. In Adventure, new heroes join as you progress.

| Hero | Power | Effect |
| --- | --- | --- |
| Thistlewick the Stargazer | Far Sight | Full bounce preview for the next 3 shots |
| Lumi the Frost Elf | Twin Spark | Splits the ball in two |
| Ember the Flame Sprite | Emberball | A comet ball that burns through pegs |
| Grumble the Mountain Troll | Rumble Burst | A shockwave that lights nearby pegs |
| Bartleby the Tide Mage | Lily Leap | A lily pad that bounces the ball back once |
| Mossbeard the Old Ent | Vine Chain | For one shot, each hit spreads to neighbouring pegs |
| Starmane the Moon Unicorn | Starfall | Five shooting stars light unlit pegs, at least two of them orange |
| Fennick the Elf Ranger | Piercing Arrow | An arrow flies on and lights every peg in its path |
| Nyx the Night Elf | Shadow Step | A lost ball drops in again from the top |

### Rules and scoring

- Clear all orange pegs to win.
- The score multiplier rises to x10 as orange pegs fall.
- A purple bonus peg moves every turn.
- **Free balls**
  - The moving bucket catches a ball for a free ball.
  - Big single-shot scores also earn free balls.
  - When a shot hits nothing, a lucky coin toss can give one.
- **Bonuses**: Long Shot bonus and bank shots off the walls.
- **Shot effects**
  - Slow-motion zoom on the final orange peg.
  - A big animated warning when only 3 balls are left.
- **Extreme Fever** finale: rainbow rays, bonus bowls (up to 100,000) and fireworks.

### Game modes and progress

- **Adventure**: play through the stages in order, each with its own hero.
- **Quick Play**: any unlocked stage with any unlocked hero.
- **Challenges**: 21 special tasks with fixed heroes. Examples: chain 12 pegs, bank shots, the 100K bowl, or clear a stage with fewer balls.
- **Achievements**: overall milestones plus a set of achievements for every stage.
- **Save slots**
  - 3 profile slots with high scores, stars and unlocks.
  - "Save & Quit" keeps a stage in progress.
  - Slots can be exported and imported as JSON.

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

- **Music**: 14 tracks by Kevin MacLeod (CC-BY 4.0). They are shuffled during stages, and the same track never plays twice in a row.
- **Extreme Fever**: Beethoven's "Ode to Joy" (public-domain recording).
- **Sound effects**: CC0 sound effects built from orchestral samples. Peg-hit chimes rise in pitch with every hit.

### Settings and devices

- **Settings**
  - Music and effect volumes.
  - Graphics quality, anti-aliasing and bloom.
  - Screen shake, slow motion and the aim guide.
  - Colour-blind peg marks.
  - Fullscreen.
- The game works with mouse/keyboard and touch, in portrait, landscape and near-square screens.

## Controls

| Action | Mouse | Keyboard | Touch |
| --- | --- | --- | --- |
| Aim | move | ←/→ (Shift = fine) | drag |
| Fire | click | Space / Enter | FIRE button |
| Pause | ❚❚ button | Esc / P | ❚❚ button |

## Deployment (GitHub Pages)

`.github/workflows/pages.yml` builds the game and publishes `dist/` to GitHub Pages on every push.
The build also writes `dist/sw.js` (from `pwa/sw.js`, see the `glowpeg-pwa` plugin in `vite.config.ts`) with the list of files to cache offline. The app manifest and icons are in `public/`.
It needs **Settings → Pages → Source** set to **GitHub Actions**. That is already done for this repository.

## Code layout

- `src/game/Game.ts`: rules, planck.js world, powers, fever and snapshots
- `src/render/Renderer.ts`: three.js scene, particles, camera effects and post-processing
- `src/render/shaders.ts`: all GLSL shaders
- `src/render/heroAnim.ts`: hero sprite-sheet frame data
- `src/GameView.ts`: connects the game to rendering, audio, HUD and input
- `src/main.ts`: menus and screens
- `src/levels.ts`, `src/heroes.ts`: stages and heroes
- `src/progress.ts`: stars, achievements and challenges
- `src/audio.ts`, `src/storage.ts`: audio manager, settings and save slots
- `src/pwa.ts`, `pwa/sw.js`: app install prompt and the offline service worker

See [CREDITS.md](CREDITS.md) for asset licences.
