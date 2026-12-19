// Test page for the relic reveal: the relic choice, the shrine's and the shop's relics as the game draws them, with the
// game's own renderer (the menu backdrop), stylesheet, sounds, card markup and reveal (src/relicreveal.ts). Pick the
// situation and the cards' rarities in the bar at the bottom, then play.
// Development tool: `npm run dev`, http://localhost:5173/debug/relicreveal.html. It only reads the settings (quality,
// volume) and writes nothing to localStorage.

import '../src/style.css';
import { Renderer } from '../src/render/Renderer';
import { loadSettings } from '../src/storage';
import { audio } from '../src/audio';
import { revealRelics, epicSound, type RevealMode } from '../src/relicreveal';
import { wareInner } from '../src/relicmarkup';
import { RELICS, RELIC_SETTINGS, relicById } from '../src/effects/catalog';
import { heroById, heroImg } from '../src/heroes';
import { PEG_ART } from '../src/wildview';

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

type Situation = 'level' | 'elite' | 'keepsake' | 'shrine' | 'shop';
const SITUATIONS: [Situation, string][] = [
  ['level', 'Nach einem Level'], ['elite', 'Nach einem Elite Level'], ['keepsake', 'Keepsake (Laufstart)'], ['shrine', 'Shrine'], ['shop', 'Shop'],
];
const NAMES = ['Zufall', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
const byRarity = (r: number) => RELICS.filter((x) => x.rarity === r);
const any = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** choices for Epic's sound to compare (the game plays the first): the sound as the card lies face up, and whether the
 *  swell plays while it charges. All from the game's own sounds. */
const run = (notes: string[], gap: number, vol: number) => () => notes.forEach((n, i) => audio.play(n as 'note00', { volume: vol - i * 0.015, delay: i * gap, minGap: 0 }));
const EPIC: [string, () => unknown, boolean][] = [
  ['A: magic + swell (aktuell)', () => audio.play('magic', { volume: 0.5 }), true],
  ['B: magic, ohne swell', () => audio.play('magic', { volume: 0.5 }), false],
  ['C: spell + swell', () => audio.play('spell', { volume: 0.5 }), true],
  ['D: spell, ohne swell', () => audio.play('spell', { volume: 0.55 }), false],
  ['E: Glockenspiel-Glissando + swell', () => audio.play('firework1', { volume: 0.45 }), true],
  ['F: Harfenlauf aufwärts + swell', run(['note05', 'note07', 'note08', 'note10', 'note12', 'note13', 'note15'], 0.045, 0.3), true],
  ['G: Harfenlauf aufwärts, ohne swell', run(['note05', 'note07', 'note08', 'note10', 'note12', 'note13', 'note15'], 0.045, 0.3), false],
  ['H: win (Klavier, Harfe, Glocken), ohne swell', () => audio.play('win', { volume: 0.45 }), false],
  ['I: gem tief + swell', () => audio.play('gem', { volume: 0.55, rate: 0.8 }), true],
  ['J: nur swell, kein eigener Ton', () => undefined, true],
  ['K: freeball, ohne swell', () => audio.play('freeball', { volume: 0.5 }), false],
];
const setEpic = (i: number) => { epicSound.play = EPIC[i][1]; epicSound.swell = EPIC[i][2]; };

const state = {
  epic: 0,
  sit: 'level' as Situation,
  slots: [1, 2, 3, 4, 5],     // rarity per card, 0 = random
  ids: [] as string[],
  rerolls: 2,
};

/** a relic for each card: of the slot's rarity, or (0) drawn at random, never twice */
function draw() {
  const used = new Set<string>();
  state.ids = state.slots.map((r) => {
    const pool = (r ? byRarity(r) : RELICS.filter((x) => x.rarity < 5)).filter((x) => !used.has(x.id));
    const pick = any(pool.length ? pool : RELICS);
    used.add(pick.id);
    return pick.id;
  });
}

// the run bar of the relic screens (src/wildscreens.ts runBar), with a test run's numbers
const runBar = () => {
  const hr = heroById('thistle'), N = 10, step = 3;
  const pips = Array.from({ length: N }, (_, k) => `<i class="${k < step ? 'on' : ''}${k === N - 1 ? ' boss' : ''}"></i>`).join('');
  return `<div class="run-bar">
    <span class="rb-heroes"><img src="${heroImg(hr)}" alt=""/></span>
    <span class="rb-pill"><i class="ico-ball"></i><b>15</b><small>balls</small></span>
    <span class="rb-pill gold"><img class="ico-peg" src="${PEG_ART.gold}" alt=""/><b>${state.sit === 'shop' ? 240 : 85}</b><small>coins</small></span>
    <span class="rb-progress"><span><small class="rb-pw">Progress</small> <b>${step}</b><small>/${N}</small></span><span class="pips">${pips}</span></span>
  </div>`;
};
const price = (n: number) => `<span class="price"><img src="${PEG_ART.gold}" alt=""/>${n}</span>`;

/** Show the screen as the game draws it (src/wildshop.ts rewardScreen / shopScreen) and reveal its relics. */
function show(rerolled = false) {
  const sit = state.sit, ids = state.ids;
  let html: string;
  if (sit === 'shop') {
    const items = ids.map((id) => { const r = relicById(id)!; return `<button class="ware r${r.rarity}" data-id="${id}">${wareInner(id)}${price(RELIC_SETTINGS.prices[r.rarity] ?? 0)}</button>`; }).join('');
    html = `<div class="screen wild-screen">
        <div class="panel wild-panel shop-panel">
          <h2>The Wandering Shop</h2>
          ${runBar()}
          <p class="shop-intro">A lantern-lit cart between the roots. Coins only count in this run, so spend them.</p>
          <h3 class="shop-h"><span>Relics</span></h3>
          <div class="shop-wares">${items}</div>
          <div class="shop-foot"><button class="btn primary" id="b-again">Leave the shop</button></div>
        </div></div>`;
  } else {
    const keepsake = sit === 'keepsake', rare = sit === 'elite' || sit === 'shrine';
    const card = (id: string) => `<button class="ware r${relicById(id)?.rarity ?? 1}" data-id="${id}">${wareInner(id)}</button>`;
    html = `<div class="screen${rerolled ? ' still' : ''}">
        <div class="panel wild-panel" style="max-width:820px">
          <h2>${keepsake ? 'Keepsake' : 'Choose a Relic'}</h2>
          ${runBar()}
          <p class="foot" style="text-align:center">${!keepsake && ids.some((id) => relicById(id)?.rarity === 5) ? '<b class="legend-note">A Legendary relic glows among them!</b> ' : ''}${keepsake ? 'Your Keepsake skill lets you start with one of these.' : rare ? 'An elite reward: rarer relics.' : 'Take one with you for the rest of the run.'}</p>
          <div class="shop-wares">${ids.map(card).join('')}</div>
          <div class="row" style="margin-top:12px">
            ${sit !== 'shrine' ? '<button class="btn primary" id="b-reveal">Reveal all</button>' : ''}
            ${state.rerolls > 0 ? `<button class="btn secondary" id="b-reroll">Reroll (${state.rerolls} left)</button>` : ''}
            ${keepsake ? '' : '<button class="btn secondary" id="b-again">Skip · +15 coins</button>'}
          </div>
        </div></div>`;
  }
  ui.innerHTML = html;
  const screen = ui.querySelector<HTMLElement>('.screen')!, wares = ui.querySelector<HTMLElement>('.shop-wares')!;
  // as in the game: after a level (and an Elite Level) and for Keepsake the cards wait for a tap (one card) or Reveal all;
  // after a level each with its full show, Keepsake and a reroll the short one; shrine and shop turn by themselves, short
  const mode: RevealMode = (sit === 'level' || sit === 'elite') && !rerolled ? 'level' : 'quick';
  revealRelics(screen, wares, mode, { button: ui.querySelector<HTMLElement>('#b-reveal'), note: ui.querySelector<HTMLElement>('.legend-note') });
  // the screen's buttons: Reroll draws new random relics (the short reveal), the other one plays the reveal again
  ui.querySelector('#b-reroll')?.addEventListener('click', () => {
    audio.play('click', { volume: 0.5 });
    state.rerolls--;
    const keep = state.slots; state.slots = state.slots.map(() => 0); draw(); state.slots = keep;
    show(true);
  });
  ui.querySelector('#b-again')?.addEventListener('click', () => { audio.play('click', { volume: 0.5 }); state.rerolls = 2; show(); });
  // a card does what a card does in the game: in the game it asks “Take it”; here it is only tapped
  ui.querySelectorAll<HTMLElement>('.ware').forEach((el) => el.addEventListener('click', () => audio.play('click', { volume: 0.5 })));
  const total = state.ids.map((id) => relicById(id)!.rarity);
  info.textContent = `${SITUATIONS.find(([k]) => k === sit)![1]} · ${total.map((r) => NAMES[r]).join(', ')}${rerolled ? ' · Reroll' : ''}`;
}

// ---------- the bar at the bottom (not part of the game) ----------
const css = document.createElement('style');
css.textContent = `
  .rv-test { position: fixed; left: 50%; bottom: max(8px, env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 50;
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 8px; max-width: calc(100vw - 16px); padding: 8px 10px;
    border-radius: 14px; background: rgba(10, 4, 28, 0.88); box-shadow: 0 0 0 2px #ffe9b8, 0 6px 18px rgba(0, 0, 0, 0.5);
    font: 700 13px/1.2 var(--body); color: #fff; pointer-events: auto; }
  .rv-test.min > :not(.rv-t-min) { display: none; }
  .rv-test.min { left: auto; right: max(8px, env(safe-area-inset-right)); transform: none; padding: 4px; opacity: 0.85; }
  .rv-test select, .rv-test button { font: inherit; color: #fff; background: #3a1f70; border: 1px solid #b98cff; border-radius: 8px; padding: 5px 8px; }
  .rv-test button.go { background: #e8742a; border-color: #ffd08a; }
  .rv-test .rv-t-cards { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; }
  .rv-test .rv-t-epic { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; flex-basis: 100%; }
  .rv-test .rv-t-info { flex-basis: 100%; text-align: center; color: #cbb8ff; font-weight: 600; }
  .rv-start { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(6, 2, 20, 0.55);
    font: 400 clamp(22px, 4vw, 34px) var(--display); color: #fff; text-shadow: 0 3px 0 #3a1a04; cursor: pointer; pointer-events: auto; text-align: center; padding: 20px; }
  .rv-start small { display: block; margin-top: 10px; font: 600 15px var(--body); text-shadow: none; color: #e6dcff; }
`;
document.head.appendChild(css);
const bar = document.createElement('div');
bar.className = 'rv-test';
const opt = (v: string | number, t: string, sel: boolean) => `<option value="${v}"${sel ? ' selected' : ''}>${t}</option>`;
const renderBar = () => {
  bar.innerHTML = `
    <select id="t-sit" title="Situation">${SITUATIONS.map(([k, t]) => opt(k, t, k === state.sit)).join('')}</select>
    <select id="t-n" title="Anzahl Karten">${[2, 3, 4, 5, 6].map((n) => opt(n, `${n} Karten`, n === state.slots.length)).join('')}</select>
    <span class="rv-t-cards">${state.slots.map((r, i) => `<select data-i="${i}" title="Karte ${i + 1}">${NAMES.map((t, k) => opt(k, `${i + 1}: ${t}`, k === r)).join('')}</select>`).join('')}</span>
    <button id="t-all" title="Common bis Legendary">Alle Seltenheiten</button>
    <button id="t-rand" title="Zufällig wie im Spiel (ohne Legendary)">Zufall</button>
    <button id="t-go" class="go">▶ Abspielen</button>
    <span class="rv-t-epic"><select id="t-epic" title="Ton für Epic">${EPIC.map(([t], i) => opt(i, `Epic-Ton ${t}`, i === state.epic)).join('')}</select>
    <button id="t-epic-hear" title="Nur den Epic-Ton hören (mit Aufbau, wenn gewählt)">♪ hören</button>
    <button id="t-epic-play" title="Drei Epic-Karten aufdecken">▶ 3× Epic</button></span>
    <button id="t-min" class="rv-t-min" title="Leiste ein- und ausblenden">▾</button>
    <div class="rv-t-info" id="t-info"></div>`;
  info = bar.querySelector('#t-info')!;
  // while the cards are revealed the bar folds into a small button in the corner, so the screen is the game's
  const fold = (min: boolean) => { bar.classList.toggle('min', min); bar.querySelector('#t-min')!.textContent = min ? '⚙ Test' : '▾'; };
  const play = () => { state.rerolls = 2; draw(); fold(true); show(); };
  bar.querySelector<HTMLSelectElement>('#t-sit')!.onchange = (e) => { state.sit = (e.target as HTMLSelectElement).value as Situation; play(); };
  bar.querySelector<HTMLSelectElement>('#t-n')!.onchange = (e) => {
    const n = Number((e.target as HTMLSelectElement).value);
    state.slots = Array.from({ length: n }, (_, i) => state.slots[i] ?? Math.min(5, i + 1));
    renderBar(); play();
  };
  bar.querySelectorAll<HTMLSelectElement>('.rv-t-cards select').forEach((s) => { s.onchange = () => { state.slots[Number(s.dataset.i)] = Number(s.value); play(); }; });
  bar.querySelector<HTMLButtonElement>('#t-all')!.onclick = () => { state.slots = state.slots.map((_, i) => Math.min(5, i + 1)); renderBar(); play(); };
  bar.querySelector<HTMLButtonElement>('#t-rand')!.onclick = () => { state.slots = state.slots.map(() => 0); renderBar(); play(); };
  bar.querySelector<HTMLButtonElement>('#t-go')!.onclick = play;
  bar.querySelector<HTMLSelectElement>('#t-epic')!.onchange = (e) => { state.epic = Number((e.target as HTMLSelectElement).value); setEpic(state.epic); };
  // the Epic sound alone, timed as after a level: the swell while the card charges (0.8 s), then its sound
  bar.querySelector<HTMLButtonElement>('#t-epic-hear')!.onclick = () => {
    const [, snd, swell] = EPIC[state.epic];
    if (swell) audio.play('swell', { volume: 0.35, rate: 1.35 });
    setTimeout(snd, swell ? 1050 : 0);
  };
  bar.querySelector<HTMLButtonElement>('#t-epic-play')!.onclick = () => { state.sit = 'level'; state.slots = [4, 4, 4]; renderBar(); play(); };
  bar.querySelector<HTMLButtonElement>('#t-min')!.onclick = () => fold(!bar.classList.contains('min'));
  fold(bar.classList.contains('min'));
};
let info: HTMLElement;
renderBar();
document.body.appendChild(bar);

// sounds need a tap first (as the game's "Click to begin"); then the first reveal plays
const start = document.createElement('div');
start.className = 'rv-start';
start.innerHTML = 'Relic-Aufdecken · Test<small>Tippen zum Starten (mit Ton)</small>';
document.body.appendChild(start);
start.addEventListener('click', async () => {
  audio.unlock();
  start.innerHTML = 'Lade Töne …';
  // the reveal's sounds must be there before it starts, or the first cards turn in silence
  const t0 = performance.now();
  const buffers = (audio as unknown as { buffers: Map<string, AudioBuffer> }).buffers;
  const need = ['flip', 'flipland', 'magic', 'swell', 'spell', 'firework1', 'win', 'gem', 'freeball', 'note05', 'note15'];
  const ode = () => (audio as unknown as { odeBuf: AudioBuffer | null }).odeBuf;
  while (!(need.every((n) => buffers.has(n)) && ode()) && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
  start.remove();
  draw(); bar.classList.add('min'); bar.querySelector('#t-min')!.textContent = '⚙ Test'; show();
}, { once: true });
