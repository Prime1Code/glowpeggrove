// Test page for Epic's sound: one Epic relic card, face down, turned with the game's own reveal (src/relicreveal.ts)
// and one of the sound choices A–K (debug/epicsounds.ts). Pick a letter: the card lies down again and turns with it.
// Development tool: `npm run dev`, http://localhost:5173/debug/epicsound.html. Writes nothing to localStorage.

import '../src/style.css';
import { Renderer } from '../src/render/Renderer';
import { loadSettings } from '../src/storage';
import { audio } from '../src/audio';
import { revealRelics, epicSound } from '../src/relicreveal';
import { wareInner } from '../src/relicmarkup';
import { RELICS } from '../src/effects/catalog';
import { EPIC, EPIC_SFX, EPIC_GAME } from './epicsounds';

const settings = loadSettings();
const canvas = document.getElementById('gl') as HTMLCanvasElement;
const ui = document.getElementById('ui')!;
const renderer = new Renderer(canvas, settings);
renderer.showMenu();
audio.setVolumes(settings.musicVolume, settings.sfxVolume);
let last = performance.now();
const frame = (now: number) => {
  renderer.render(Math.min(0.1, (now - last) / 1000), { aiming: false, guide: [], guideExtended: false });
  last = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
addEventListener('resize', () => renderer.resize());

const epics = RELICS.filter((r) => r.rarity === 4);
let pick = EPIC_GAME, relic = epics[0].id;

const css = document.createElement('style');
css.textContent = `
  .es-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 8px; margin-top: 16px; }
  .es-list button { font: 700 15px/1.25 var(--body); color: #fff; text-align: left; padding: 10px 12px; border-radius: 12px; cursor: pointer;
    background: rgba(20, 6, 58, 0.55); border: 2px solid rgba(185, 140, 255, 0.45); }
  .es-list button.on { border-color: #ffe9b8; background: #4a2690; box-shadow: 0 0 14px rgba(185, 140, 255, 0.6); }
  .es-one { display: flex; justify-content: center; }
  .es-one .shop-wares { grid-template-columns: minmax(190px, 240px); justify-content: center; }
  .es-start { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(6, 2, 20, 0.55); text-align: center; padding: 20px;
    font: 400 clamp(22px, 4vw, 34px) var(--display); color: #fff; text-shadow: 0 3px 0 #3a1a04; cursor: pointer; pointer-events: auto; }
  .es-start small { display: block; margin-top: 10px; font: 600 15px var(--body); text-shadow: none; color: #e6dcff; }
`;
document.head.appendChild(css);

/** draw the card face down and turn it with choice `pick` */
function play() {
  epicSound.play = EPIC[pick][1];
  epicSound.swell = EPIC[pick][2];
  ui.innerHTML = `<div class="screen">
      <div class="panel wild-panel" style="max-width:820px">
        <h2>Epic-Ton</h2>
        <p class="foot" style="text-align:center">Wähle einen Ton: Die Karte wird neu hingelegt und mit diesem Ton aufgedeckt, wie nach einem Level.</p>
        <div class="es-one"><div class="shop-wares"><button class="ware r4" data-id="${relic}">${wareInner(relic)}</button></div></div>
        <div class="row" style="margin-top:12px">
          <button class="btn primary" id="b-again">Nochmal</button>
          <button class="btn secondary" id="b-hear">Nur den Ton</button>
          <button class="btn secondary" id="b-other">Andere Epic-Karte</button>
        </div>
        <div class="es-list">${EPIC.map(([t], i) => `<button data-i="${i}" class="${i === pick ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div></div>`;
  // no button: the card turns by itself. Its own box stands in for the screen, so a tap on a letter while the card
  // turns picks that letter (in the game, a tap on the screen then only shows the cards)
  revealRelics(ui.querySelector<HTMLElement>('.es-one')!, ui.querySelector<HTMLElement>('.shop-wares')!, {});
  ui.querySelectorAll<HTMLButtonElement>('.es-list button').forEach((b) => { b.onclick = () => { pick = Number(b.dataset.i); play(); }; });
  ui.querySelector<HTMLButtonElement>('#b-again')!.onclick = play;
  ui.querySelector<HTMLButtonElement>('#b-other')!.onclick = () => { relic = epics[(epics.findIndex((r) => r.id === relic) + 1) % epics.length].id; play(); };
  // the sound alone, timed as on the card: the swell while it charges (0.8 s), then its sound
  ui.querySelector<HTMLButtonElement>('#b-hear')!.onclick = () => {
    const [, snd, swell] = EPIC[pick];
    if (swell) audio.play('swell', { volume: 0.35, rate: 1.35 });
    setTimeout(snd, swell ? 1050 : 0);
  };
}

// sounds need a tap first; then the card turns with the game's choice
const start = document.createElement('div');
start.className = 'es-start';
start.innerHTML = 'Epic-Ton · Test<small>Tippen zum Starten (mit Ton)</small>';
document.body.appendChild(start);
start.addEventListener('click', async () => {
  audio.unlock();
  start.innerHTML = 'Lade Töne …';
  const t0 = performance.now();
  const buffers = (audio as unknown as { buffers: Map<string, AudioBuffer> }).buffers;
  while (!EPIC_SFX.every((n) => buffers.has(n)) && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
  start.remove();
  play();
}, { once: true });
