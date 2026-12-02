import './style.css';
import { Renderer } from './render/Renderer';
import { GameView, type GameResult } from './GameView';
import { LEVELS } from './levels';
import { HEROES, heroById, heroImg } from './heroes';
import { audio } from './audio';
import { ICONS, toRoman } from './icons';
import {
  loadSettings, saveSettings, loadSlots, writeSlots, newSlot, getActiveIndex, setActiveIndex,
  exportSlot, importSlotFile, SLOT_COUNT, type SaveSlot, type Settings, type LevelSnapshot,
} from './storage';

const ui = document.getElementById('ui')!;
const canvas = document.getElementById('gl') as HTMLCanvasElement;

let settings: Settings = loadSettings();
let slots = loadSlots();
let active = getActiveIndex();
if (active >= 0 && !slots[active]) active = -1;

const renderer = new Renderer(canvas, settings);
renderer.showMenu();
audio.setVolumes(settings.musicVolume, settings.sfxVolume);

let view: GameView | null = null;
let currentLevel = 0;
let currentHero = 'thistle';
let mode: 'adventure' | 'quick' = 'adventure';

const profile = (): SaveSlot | null => (active >= 0 ? slots[active] : null);
function persist() {
  const p = profile();
  if (p) p.updated = Date.now();
  writeSlots(slots);
  setActiveIndex(active);
}

// ---------------- helpers ----------------
function h(html: string) {
  ui.innerHTML = html;
  ui.querySelectorAll<HTMLButtonElement>('button, .level-card, .hero-card').forEach((b) => {
    b.addEventListener('pointerenter', () => audio.play('hover', { volume: 0.25 }));
    b.addEventListener('click', () => audio.play('click', { volume: 0.5 }));
  });
}
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => ui.querySelector(sel) as T;
function on(sel: string, fn: () => void) {
  const el = $(sel);
  if (el) el.addEventListener('click', fn);
}
function toast(msg: string) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  ui.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const BG = `${import.meta.env.BASE_URL}bg/`;
const logo = () => `<div class="logo-wrap"><div class="logo-kicker">A Tale of Light &amp; Pegs</div><h1 class="logo">Glowpeg Grove</h1><div class="divider-lg"></div></div>`;
const backBtn = () => `<button class="ibtn back" id="b-back" title="Back" aria-label="Back">${ICONS.back}</button>`;

// ---------------- screens ----------------
function splash() {
  h(`<div class="screen splash" id="splash">
      ${logo()}
      <p class="tagline">An enchanted peg-bouncing adventure</p>
      <div class="press">${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} to begin</div>
    </div>`);
  $('#splash').addEventListener('pointerdown', () => {
    audio.unlock();
    audio.playMusic('menu');
    if (!profile()) profilesScreen(true);
    else title();
  }, { once: true });
}

function title() {
  audio.playMusic('menu');
  const p = profile();
  const resume = p?.inProgress;
  h(`<div class="screen">
      ${logo()}
      <p class="tagline">Welcome back, <b>${esc(p?.name ?? 'Traveller')}</b></p>
      <div class="menu">
        ${resume ? `<button class="btn primary" id="b-resume">Continue: ${esc(LEVELS[resume.levelId].name)}</button>` : ''}
        <button class="btn ${resume ? '' : 'primary'}" id="b-adv">Adventure</button>
        <button class="btn" id="b-quick">Quick Play</button>
        <button class="btn secondary" id="b-heroes">Heroes</button>
        <button class="btn secondary" id="b-profiles">Save / Load</button>
      </div>
      <div class="menu-icons">
        <button class="ibtn" id="b-settings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
        <button class="ibtn" id="b-howto" title="How to play" aria-label="How to play">${ICONS.book}</button>
        <button class="ibtn" id="b-credits" title="Credits" aria-label="Credits">${ICONS.scroll}</button>
        <button class="ibtn" id="b-mute" title="Music on/off" aria-label="Music on/off">${settings.musicVolume > 0 ? ICONS.music : ICONS.musicOff}</button>
      </div>
      <div class="foot">Total score: ${(p?.totalScore ?? 0).toLocaleString()}</div>
    </div>`);
  on('#b-resume', () => resume && startLevel(resume.levelId, resume.heroId, resume.levelId === resume.levelId ? 'adventure' : 'quick', resume));
  on('#b-adv', () => levelSelect('adventure'));
  on('#b-quick', () => levelSelect('quick'));
  on('#b-heroes', () => heroesScreen());
  on('#b-howto', () => howTo());
  on('#b-profiles', () => profilesScreen(false));
  on('#b-settings', () => settingsScreen(title));
  on('#b-credits', () => credits());
  on('#b-mute', () => {
    settings.musicVolume = settings.musicVolume > 0 ? 0 : 0.55;
    saveSettings(settings);
    audio.setVolumes(settings.musicVolume, settings.sfxVolume);
    $('#b-mute').innerHTML = settings.musicVolume > 0 ? ICONS.music : ICONS.musicOff;
    toast(settings.musicVolume > 0 ? 'Music on' : 'Music off');
  });
}

function levelSelect(m: 'adventure' | 'quick') {
  mode = m;
  const p = profile()!;
  const cards = LEVELS.map((L, i) => {
    const locked = i > p.unlocked;
    const best = p.highscores[i];
    const hero = heroById(L.heroId);
    const nStars = (p.cleared[i] ? 1 : 0) + ((best ?? 0) >= 150000 ? 1 : 0) + (p.aced[i] ? 1 : 0);
    const stars = [0, 1, 2].map((k) => `<i class="star ${k < nStars ? 'on' : ''}"></i>`).join('');
    return `<div class="level-card ${locked ? 'locked' : ''}" data-i="${i}" style="--bgimg:url(${BG}${L.theme.bg}_thumb.webp)">
      <div class="num">${toRoman(i + 1)}</div>
      <img class="hero" src="${heroImg(hero)}" alt=""/>
      <div class="name">${L.name}</div>
      <div class="sub">${L.subtitle}</div>
      <div class="best">${best ? `Best: ${best.toLocaleString()}` : locked ? 'Locked' : 'New!'}</div>
      <div class="stars">${stars}</div>
      ${locked ? `<div class="lock">${ICONS.lock}</div>` : ''}
    </div>`;
  }).join('');
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>${m === 'adventure' ? 'Adventure' : 'Quick Play'}</h2>
        <div class="levels">${cards}</div>
        <div class="foot">${m === 'adventure' ? 'Each stage introduces a new hero. Clear a stage to unlock the next.' : 'Play any unlocked stage with any unlocked hero.'}</div>
      </div>
    </div>`);
  on('#b-back', title);
  ui.querySelectorAll<HTMLElement>('.level-card').forEach((el) =>
    el.addEventListener('click', () => {
      const i = Number(el.dataset.i);
      if (i > p.unlocked) { toast('Clear the previous stage first!'); return; }
      if (m === 'adventure') levelIntro(i, LEVELS[i].heroId);
      else heroPick(i);
    }),
  );
}

function heroPick(levelIdx: number) {
  const p = profile()!;
  let sel = LEVELS[levelIdx].heroId;
  const render = () => {
    h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Choose your Hero</h2>
        <div class="heroes">${HEROES.map((hr, i) => {
          const locked = i > p.unlocked;
          return `<div class="hero-card ${hr.id === sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${hr.id}" data-locked="${locked}">
            <img src="${heroImg(hr)}" alt=""/><div><b>${hr.name}</b><small>${hr.title}</small><span class="pw">${hr.powerName}</span></div></div>`;
        }).join('')}</div>
        <div class="row" style="margin-top:18px"><button class="btn primary" id="b-go">Play ${LEVELS[levelIdx].name}</button></div>
      </div></div>`);
    on('#b-back', () => levelSelect('quick'));
    on('#b-go', () => startLevel(levelIdx, sel, 'quick'));
    ui.querySelectorAll<HTMLElement>('.hero-card').forEach((el) =>
      el.addEventListener('click', () => {
        if (el.dataset.locked === 'true') { toast('Unlock this hero in Adventure mode.'); return; }
        sel = el.dataset.id!;
        render();
      }),
    );
  };
  render();
}

function levelIntro(i: number, heroId: string) {
  const L = LEVELS[i];
  const hero = heroById(heroId);
  renderer.setTheme(L);
  h(`<div class="screen">
      <div class="panel">
        <h2>${L.name}</h2>
        <p class="foot" style="margin:-8px 0 16px">Stage ${toRoman(i + 1)} · ${L.subtitle}</p>
        <div class="intro-hero">
          <img src="${heroImg(hero)}" alt=""/>
          <div>
            <h3>${hero.name}, ${hero.title}</h3>
            <p>Hit a <span class="peg-dot" style="background:var(--green)"></span><b>green peg</b> to unleash <b style="color:var(--green)">${hero.powerName}</b>:<br/>${hero.description}</p>
            <p>Clear all <b style="color:var(--orange)">${L.orangeCount} orange pegs</b> with ${L.balls} balls.</p>
          </div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn secondary" id="b-back">Back</button>
          <button class="btn primary" id="b-go">Begin</button>
        </div>
      </div></div>`);
  on('#b-back', () => levelSelect(mode));
  on('#b-go', () => startLevel(i, heroId, 'adventure'));
}

function startLevel(i: number, heroId: string, m: 'adventure' | 'quick', snap?: LevelSnapshot) {
  mode = m;
  currentLevel = i;
  currentHero = heroId;
  view?.destroy();
  ui.innerHTML = '';
  renderer.setTheme(LEVELS[i]);
  view = new GameView(renderer, LEVELS[i], heroId, settings, {
    onEnd: (r) => results(r),
    onPause: () => pause(),
    onCheckpoint: () => {},
  }, snap);
  if (import.meta.env.DEV) (window as any).__view = view;
  if (snap) {
    const p = profile();
    if (p) { p.inProgress = null; persist(); }
  }
}

function pause() {
  if (!view || view.paused) return;
  view.paused = true;
  const canSave = !!profile();
  h(`<div class="screen">
      <div class="panel" style="max-width:380px">
        <h2>Paused</h2>
        <div class="menu" style="margin:auto">
          <button class="btn primary" id="b-cont">Resume</button>
          <button class="btn secondary" id="b-restart">Restart Stage</button>
          <button class="btn secondary" id="b-settings">Settings</button>
          ${canSave ? '<button class="btn secondary" id="b-save">Save &amp; Quit</button>' : ''}
          <button class="btn danger" id="b-quit">Quit to Menu</button>
        </div>
        <div class="foot">Save &amp; Quit stores your progress from the start of the current turn.</div>
      </div></div>`);
  on('#b-cont', resume);
  on('#b-restart', () => startLevel(currentLevel, currentHero, mode));
  on('#b-settings', () => settingsScreen(pause, true));
  on('#b-save', () => {
    const p = profile();
    if (p && view?.checkpoint) {
      p.inProgress = view.checkpoint;
      persist();
      toast('Game saved!');
    }
    quitToMenu();
  });
  on('#b-quit', quitToMenu);
}
function resume() {
  ui.innerHTML = '';
  if (view) view.paused = false;
}
function quitToMenu() {
  view?.destroy();
  view = null;
  renderer.showMenu();
  title();
}

function results(r: GameResult) {
  const p = profile();
  const i = currentLevel;
  let newBest = false;
  if (p) {
    if (r.won) {
      p.cleared[i] = true;
      if (r.aced) p.aced[i] = true;
      if (mode === 'adventure' && i + 1 < LEVELS.length) p.unlocked = Math.max(p.unlocked, i + 1);
    }
    if ((p.highscores[i] ?? 0) < r.score) { p.highscores[i] = r.score; newBest = true; }
    p.totalScore = Object.values(p.highscores).reduce((a, b) => a + b, 0);
    p.inProgress = null;
    persist();
  }
  const nextHero = r.won && i + 1 < LEVELS.length ? heroById(LEVELS[i + 1].heroId) : null;
  const finale = r.won && i === LEVELS.length - 1;
  h(`<div class="screen results">
      <div class="panel" style="max-width:540px">
        <h2>${r.won ? (finale ? 'Grove Saved!' : 'Stage Cleared!') : 'So Close!'}</h2>
        <div class="stars-row">${[0, 1, 2].map((k) => `<i class="star ${k < (r.won ? 1 + (r.score >= 150000 ? 1 : 0) + (r.aced ? 1 : 0) : 0) ? 'on' : ''}" style="animation-delay:${0.3 + k * 0.25}s"></i>`).join('')}</div>
        <div class="big-score">${r.score.toLocaleString()}</div>
        ${newBest ? '<div class="newbest">New Best Score!</div>' : ''}
        <div class="stats">
          <span>Pegs hit</span><span>${r.stats.pegsHit}</span>
          <span>Biggest shot</span><span>${r.stats.biggestShot.toLocaleString()}</span>
          <span>Long shots</span><span>${r.stats.longShots}</span>
          <span>Free balls</span><span>${r.stats.freeBalls}</span>
          <span>Powers used</span><span>${r.stats.powers}</span>
          ${r.aced ? '<span>Every peg cleared</span><span>✦</span>' : ''}
        </div>
        ${nextHero && mode === 'adventure' ? `<p style="text-align:center">New hero unlocked: <b style="color:var(--gold)">${nextHero.name}</b>!</p>` : ''}
        ${finale ? '<p style="text-align:center">You\'ve conquered all six stages. Try for higher scores in Quick Play!</p>' : ''}
        <div class="row">
          ${r.won && i + 1 < LEVELS.length ? '<button class="btn primary" id="b-next">Next Stage</button>' : ''}
          <button class="btn ${r.won ? 'secondary' : 'primary'}" id="b-retry">${r.won ? 'Replay' : 'Try Again'}</button>
          <button class="btn secondary" id="b-menu">Stages</button>
        </div>
      </div></div>`);
  on('#b-next', () => { view?.destroy(); view = null; mode === 'adventure' ? levelIntro(i + 1, LEVELS[i + 1].heroId) : heroPick(i + 1); });
  on('#b-retry', () => startLevel(i, currentHero, mode));
  on('#b-menu', () => { view?.destroy(); view = null; renderer.showMenu(); levelSelect(mode); });
}

function profilesScreen(first: boolean) {
  const rows = Array.from({ length: SLOT_COUNT }, (_, i) => {
    const s = slots[i];
    if (!s) return `<div class="slot"><div class="info"><b>Empty slot ${i + 1}</b><small>Start a fresh adventure</small></div>
      <button class="btn small" data-new="${i}">New Game</button></div>`;
    const cleared = Object.keys(s.cleared).length;
    return `<div class="slot ${i === active ? 'active' : ''}">
      <div class="info"><b>${esc(s.name)}</b><small>${cleared}/${LEVELS.length} stages · ${s.totalScore.toLocaleString()} pts${s.inProgress ? ' · saved mid-stage' : ''}</small>
      <small>Last played ${new Date(s.updated).toLocaleString()}</small></div>
      <button class="btn small" data-load="${i}">${i === active ? 'Active' : 'Load'}</button>
      <button class="btn small secondary" data-exp="${i}">Export</button>
      <button class="btn small danger" data-del="${i}">Delete</button></div>`;
  }).join('');
  h(`<div class="screen">
      ${first ? '' : backBtn()}
      <div class="panel" style="max-width:640px">
        <h2>${first ? 'Create Your Profile' : 'Save / Load'}</h2>
        <div class="slots">${rows}</div>
        <div class="row" style="margin-top:14px"><button class="btn small secondary" id="b-import">Import save file…</button></div>
        <div class="foot">Progress saves automatically after every stage. Use "Save &amp; Quit" in the pause menu to keep a stage in progress.</div>
      </div></div>`);
  on('#b-back', title);
  ui.querySelectorAll<HTMLElement>('[data-new]').forEach((b) => b.addEventListener('click', () => newProfile(Number(b.dataset.new))));
  ui.querySelectorAll<HTMLElement>('[data-load]').forEach((b) => b.addEventListener('click', () => { active = Number(b.dataset.load); persist(); toast(`Loaded ${slots[active]!.name}`); title(); }));
  ui.querySelectorAll<HTMLElement>('[data-exp]').forEach((b) => b.addEventListener('click', () => exportSlot(slots[Number(b.dataset.exp)]!)));
  ui.querySelectorAll<HTMLElement>('[data-del]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.del);
    if (!confirm(`Delete profile "${slots[i]!.name}"? This cannot be undone.`)) return;
    slots[i] = null;
    if (active === i) active = slots.findIndex((s) => !!s);
    persist();
    profilesScreen(!profile());
  }));
  on('#b-import', async () => {
    const s = await importSlotFile();
    if (!s) { toast('That file is not a valid save.'); return; }
    let i = slots.findIndex((x) => !x);
    if (i < 0) { if (!confirm('All slots are full. Overwrite slot 3?')) return; i = SLOT_COUNT - 1; }
    slots[i] = s;
    active = i;
    persist();
    toast(`Imported ${s.name}`);
    profilesScreen(false);
  });
}

function newProfile(i: number) {
  h(`<div class="screen"><div class="panel" style="max-width:420px">
      <h2>New Profile</h2>
      <p>What shall the grove call you?</p>
      <input type="text" id="name" maxlength="18" placeholder="Your name" value="Player ${i + 1}"/>
      <div class="row" style="margin-top:14px">
        <button class="btn secondary" id="b-cancel">Cancel</button>
        <button class="btn primary" id="b-ok">Create</button>
      </div></div></div>`);
  const input = $<HTMLInputElement>('#name');
  input.focus();
  input.select();
  const ok = () => {
    const name = input.value.trim() || `Player ${i + 1}`;
    slots[i] = newSlot(name);
    active = i;
    persist();
    title();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
  on('#b-ok', ok);
  on('#b-cancel', () => profilesScreen(!profile()));
}

function settingsScreen(back: () => void, inGame = false) {
  const s = settings;
  const tog = (id: keyof Settings, label: string) => `<label for="s-${id}">${label}</label><input type="checkbox" class="toggle" id="s-${id}" ${s[id] ? 'checked' : ''}/>`;
  h(`<div class="screen">
      <div class="panel" style="max-width:520px">
        <h2>Settings</h2>
        <div class="settings">
          <label for="s-music">Music volume</label><input type="range" id="s-music" min="0" max="1" step="0.05" value="${s.musicVolume}"/>
          <label for="s-sfx">Sound effects</label><input type="range" id="s-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}"/>
          <label for="s-quality">Graphics quality</label>
          <select id="s-quality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
          ${tog('bloom', 'Bloom glow')}
          ${tog('screenShake', 'Screen shake')}
          ${tog('slowMo', 'Final-peg slow motion')}
          ${tog('aimGuide', 'Aiming guide')}
          ${tog('colorblind', 'Colour-blind peg marks')}
          <label>Fullscreen</label><button class="btn small secondary" id="s-fs">Toggle</button>
        </div>
        <div class="row" style="margin-top:18px"><button class="btn primary" id="b-done">Done</button></div>
      </div></div>`);
  $<HTMLSelectElement>('#s-quality').value = s.quality;
  const apply = () => {
    settings = {
      musicVolume: Number($<HTMLInputElement>('#s-music').value),
      sfxVolume: Number($<HTMLInputElement>('#s-sfx').value),
      quality: $<HTMLSelectElement>('#s-quality').value as Settings['quality'],
      bloom: $<HTMLInputElement>('#s-bloom').checked,
      screenShake: $<HTMLInputElement>('#s-screenShake').checked,
      slowMo: $<HTMLInputElement>('#s-slowMo').checked,
      aimGuide: $<HTMLInputElement>('#s-aimGuide').checked,
      colorblind: $<HTMLInputElement>('#s-colorblind').checked,
    };
    saveSettings(settings);
    audio.setVolumes(settings.musicVolume, settings.sfxVolume);
    renderer.applySettings(settings);
    view?.applySettings(settings);
    view?.layoutHud();
  };
  ui.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', apply));
  $('#s-sfx').addEventListener('change', () => audio.play('ding', { volume: 0.8 }));
  on('#s-fs', () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen not available'));
  });
  on('#b-done', () => (inGame ? back() : back()));
}

function heroesScreen() {
  const p = profile();
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Heroes of the Grove</h2>
        <div class="heroes">${HEROES.map((hr, i) => {
          const locked = p ? i > p.unlocked : i > 0;
          return `<div class="hero-card ${locked ? 'locked' : ''}"><img src="${heroImg(hr)}" alt=""/>
            <div><b>${locked ? '???' : hr.name}</b><small>${locked ? `Joins in stage ${i + 1}` : hr.title}</small>
            <span class="pw">${hr.powerName}</span><small>${hr.description}</small></div></div>`;
        }).join('')}</div>
      </div></div>`);
  on('#b-back', title);
}

function howTo() {
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel howto">
        <h2>How to Play</h2>
        <ul>
          <li><b>Aim</b> the enchanted launcher with your mouse (or drag on touch screens) and <b>click</b> (or tap FIRE) to shoot. Keyboard: ←/→ to aim, Shift for fine aim, Space to fire.</li>
          <li>Clear all <span class="peg-dot" style="background:var(--orange)"></span><b>orange pegs</b> to win the stage. Pegs you hit light up and vanish when the ball leaves the field.</li>
          <li><span class="peg-dot" style="background:var(--blue)"></span><b>Blue pegs</b> are worth 10 points, orange 100.</li>
          <li><span class="peg-dot" style="background:var(--purple)"></span><b>The purple peg</b> moves each turn and is worth 500.</li>
          <li><span class="peg-dot" style="background:var(--green)"></span><b>Green pegs</b> trigger your hero's magic power.</li>
          <li>Every orange peg you clear raises your <b>score multiplier</b>, up to x10.</li>
          <li>Catch the ball in the <b>moving basket</b> for a free ball. Scoring 25,000, 75,000 and 125,000 in a single shot also earns free balls.</li>
          <li>Hitting the last orange peg sets off <b>Extreme Fever</b>. Land the ball in a bonus bin for up to 100,000 points. Every ball you have left adds 10,000.</li>
          <li>A <b>Long Shot</b> (an orange peg hit far from the previous peg) adds 25,000.</li>
        </ul>
      </div></div>`);
  on('#b-back', title);
}

function credits() {
  h(`<div class="screen">
      ${backBtn()}
      <div class="panel">
        <h2>Credits</h2>
        <div class="credits">
          <p><b>Glowpeg Grove</b> is an original game. Characters, sigils, levels, interface and shaders were made for this project.</p>
          <h3>Paintings (Public Domain)</h3>
          <ul>
            <li>John Martin, <i>The Plains of Heaven</i> (1851–53)</li>
            <li>Thomas Cole, <i>Dream of Arcadia</i> (c. 1838)</li>
            <li>Thomas Cole, <i>The Voyage of Life: Youth</i> (1842)</li>
            <li>Frederic Edwin Church, <i>Cotopaxi</i> (1862)</li>
            <li>Thomas Moran, <i>The Chasm of the Colorado</i> (1873–74)</li>
            <li>Frederic Edwin Church, <i>El Rio de Luz</i> (1877)</li>
            <li>Joseph Wright of Derby, <i>A Grotto in the Gulf of Salerno, Sunset</i></li>
          </ul>
          <p style="font-size:15px;color:var(--muted)">Reproductions via Wikimedia Commons.</p>
          <h3>Music (CC0 / Public Domain, OpenGameArt.org)</h3>
          <ul>
            <li>"The Field of Dreams" by pauliuw</li>
            <li>"Minstrel Dance", "The Old Tower Inn", "Kings Feast" by RandomMind</li>
            <li>"Adventuring Song" by Scribe</li>
            <li>"Town Theme RPG" by cynicmusic</li>
          </ul>
          <h3>Sound effects (CC0, OpenGameArt.org)</h3>
          <ul>
            <li>"100 CC0 SFX", "80 CC0 RPG SFX", "25 CC0 bang / firework SFX" by rubberduck</li>
            <li>"85 Short Music Jingles" by Kenney</li>
            <li>"4 Metal Dings/Rings" by StarNinjas</li>
            <li>"51 UI sound effects" by Kenney</li>
            <li>"Bell Dings/Chimes", "Win Jingle", "75 CC0 breaking/falling/hit SFX" (CC0)</li>
          </ul>
          <h3>Libraries</h3>
          <ul><li>three.js (MIT)</li><li>planck.js, a Box2D port (MIT)</li><li>Vite (MIT)</li><li>Fonts: Cinzel, Cinzel Decorative and Cormorant Garamond (SIL Open Font License)</li></ul>
        </div>
      </div></div>`);
  on('#b-back', title);
}

// ---------------- main loop ----------------
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (view) view.update(dt);
  else renderer.render(dt, { aiming: false, guide: [], guideExtended: false });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('resize', () => { if (!view) renderer.resize(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && view && !view.paused) pause();
});

if (import.meta.env.DEV) (window as any).__start = startLevel;
splash();
