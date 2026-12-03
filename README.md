# Glowpeg Grove

An original fantasy peg-shooter for the browser. It is built with **three.js** (WebGL with custom GLSL shaders) and uses **planck.js** (a Box2D port) for physics.

## Play

```bash
npm install
npm run dev      # development server
npm run build    # production build in dist/
npm run preview  # serve the production build
```

## Features

- **10 stages** with static, orbiting and sliding pegs, each with its own painted backdrop and animated shader layer: meadow, fairy ring, ember hollow, toadstool glade, lagoon, glimmerwood, moonfall falls, skyreach peaks, crystal grotto and frostthorn thicket.
- **6 original heroes**. Each has a power that a green peg triggers:
  - Far Sight: full bounce preview for the next shots
  - Twin Spark: splits the ball in two
  - Emberball: a fire ball that burns through pegs
  - Rumble Burst: a shockwave that lights nearby pegs
  - Lily Leap: a pad that bounces the ball back once
  - Vine Chain: each hit spreads to neighbouring pegs
- **Classic rules**
  - Orange pegs must be cleared to win.
  - A purple bonus peg moves every turn.
  - The score multiplier rises up to x10.
  - A moving basket catches the ball for a free ball.
  - High scores in a single shot also give free balls.
  - Long Shot bonus.
  - Slow-motion zoom on the final orange peg.
  - The **Extreme Fever** finale has rainbow rays, bonus bins and fireworks.
- **Graphics**
  - Cartoon fantasy 2D art from free CraftPix.net packs: painted forest backdrops, glossy gem peg sprites (round and straight/curved bricks), wooden-board GUI, hero portraits (see CREDITS.md).
  - Jewel pegs in gold settings: a custom shader for a deep rim, glowing core and crisp glint. Brick pegs are curved glass segments that follow their arcs.
  - Slim gold play-field frame, an antique bronze launcher and a wicker basket, all modelled in code.
  - Instanced pegs with a hit glow and a dissolve effect.
  - Chrome or fire ball shading.
  - A GPU particle system.
  - Unreal bloom.
  - Custom post-processing: shockwave distortion, chromatic aberration, slow-motion grading and vignette.
- **Audio**: freely licensed (CC0) music and sound effects. Peg-hit chimes rise in pitch with every peg hit.
- **Menus**: dark-glass panels with gold hairlines and classical serif type. Includes main menu, adventure and quick-play stage select, hero gallery, how-to-play and credits.
- **Settings**: volumes, quality level, bloom, screen shake, slow-motion, aim guide, colour-blind marks and fullscreen.
- **Save/Load**: 3 profile slots with high scores and unlocks. "Save & Quit" keeps a stage in progress. Slots can be exported and imported as JSON.
- **Controls**: works on desktop (mouse/keyboard) and touch devices in portrait and landscape.

## Deployment (GitHub Pages)

`.github/workflows/pages.yml` builds the game and publishes `dist/` to GitHub Pages on every push.
To activate it once, open **Repository → Settings → Pages** and set **Source** to **GitHub Actions**.

## Controls

| Action | Mouse | Keyboard | Touch |
| --- | --- | --- | --- |
| Aim | move | ←/→ (Shift = fine) | drag |
| Fire | click | Space / Enter | FIRE button |
| Pause | ❚❚ button | Esc / P | ❚❚ button |

## Code layout

- `src/game/Game.ts` – rules, planck.js world, powers, fever and snapshots
- `src/render/Renderer.ts` – three.js scene, particles, camera effects and post-processing
- `src/render/shaders.ts` – all GLSL shaders
- `src/GameView.ts` – connects the game to rendering, audio, HUD and input
- `src/main.ts` – menus and screens
- `src/levels.ts`, `src/heroes.ts` – content
- `src/audio.ts`, `src/storage.ts` – audio manager, settings and save slots

See [CREDITS.md](CREDITS.md) for asset licenses.
