import { Renderer } from '../../src/render/Renderer';
import { Game } from '../../src/game/Game';
import { LEVELS } from '../../src/levels';
import { mulberry32 } from '../../src/game/rules';
import { defaultSettings } from '../../src/storage';
import { TRAIL_FX } from '../../src/render/trailfx';
import { DRAFTS, RICH, DRAFT_MOTES } from './drafts';

Object.assign(TRAIL_FX, DRAFTS, RICH);
// (balltrails.vite.js lets spawnMote ask here first)
(globalThis as any).__draftMotes = DRAFT_MOTES;

type T = { id: string; en: string; de: string; text: string; reward?: string; old?: string };
/** `old`: the trail as the game has it today, for the switch "Bisher" */
const CHOSEN: T[] = [
  { id: 'vine', reward: 'Mastery I', en: 'Evergreen Vine', de: 'Immergrün', text: 'Zwei Ranken winden sich umeinander, Blätter lösen sich, ab und zu eine kleine weiße Blüte.' },
  { id: 'bloom2', old: 'bloom', reward: 'Mastery II', en: 'Blossom Drift', de: 'Blütenhauch', text: 'Seide mit weichen Falten, goldenem Saum und eingewebten Kirschblüten. Neben Blütenblättern segeln jetzt auch ganze Blüten.' },
  { id: 'aurora2', old: 'aurora', reward: 'Mastery III', en: 'Aurora Veil', de: 'Nordlicht', text: 'Zwei Lichtvorhänge voreinander, mit senkrechten Strahlen und hellem Saum. Sterne funkeln hindurch.' },
  { id: 'gold2', old: 'gold', reward: 'Mastery IV', en: 'Sungold', de: 'Sonnengold', text: 'Eine gedrehte Kordel aus massivem Gold, über die ein Glanz läuft. Zum Goldstaub kommen kleine, sich drehende Sonnen.' },
  { id: 'star2', old: 'star', reward: 'Mastery V', en: 'Starlight Comet', de: 'Sternenschweif', text: 'Ein echter Regenbogen mit Farbbändern, weißen Kanten und laufendem Glanz. Dahinter fliegen bunte Sterne.' },
  { id: 'firefly2', old: 'firefly', reward: 'Hero Trail komplett', en: 'Firefly', de: 'Glühwürmchen', text: 'Drei Lichtfäden umspielen sich, dazwischen leuchtender Blütenstaub. Die Glühwürmchen haben jetzt Körper, schlagende Flügel und eine Laterne.' },
  { id: 'banner', reward: 'Alle 11 Rivalen besiegt', en: 'Champion’s Banner', de: 'Siegerbanner', text: 'Karminrote Seide mit Goldborte, in Falten wehend. Dahinter regnet Konfetti.' },
];
const SPARE: T[] = [
  { id: 'map', en: 'Wayfarer’s Map', de: 'Wanderkarte', text: 'Eine gestrichelte Linie wie auf einer Schatzkarte, dazu Kompassrosen und rote Kreuze.' },
  { id: 'tide', en: 'River Run', de: 'Wildwasser', text: 'Ein Band aus tiefblauem Wasser mit weißem Schaum am Rand. Luftblasen steigen auf.' },
  { id: 'autumn', en: 'Autumn Gale', de: 'Herbststurm', text: 'Windsträhnen in Kupfer und Rot, darin wirbeln große Ahornblätter.' },
  { id: 'duel', en: 'Crossed Blades', de: 'Gekreuzte Klingen', text: 'Zwei Lichtklingen in Rot und Blau umkreisen sich. Wo sie sich treffen, blitzt es und Funken fliegen.' },
  { id: 'storm', en: 'Thunderclap', de: 'Donnerschlag', text: 'Ein gezackter violetter Blitz, der bei jedem Zucken anders verläuft.' },
  { id: 'raven', en: 'Raven’s Wake', de: 'Rabenschwinge', text: 'Fast schwarzer Rauch mit violett glühendem Rand, dahinter sinken Rabenfedern.' },
];
const ALL = [...CHOSEN, ...SPARE];
const BGS = [0, 1, 4, 9, 10, 2];
const $ = (s: string) => document.querySelector(s) as HTMLElement;

const canvas = $('#stage') as HTMLCanvasElement;
const settings = { ...defaultSettings, screenShake: false };
const r = new Renderer(canvas, settings as any);
r.applySettings(settings as any);
const ev = new Proxy({}, { get: () => () => {} }) as any;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let nz = 2.3;
let old = false;
let trail = 'vine', level = 0, g: Game, rnd = mulberry32(5), wait = 0.5, shots = 0, paused = reduced, slow = false, near = false, stuck = 0;

function start() {
  const L = LEVELS[level];
  g = new Game(L, 'thistle', ev, undefined, 1 + Math.floor(rnd() * 1e6));
  g.settingsSlowMo = false; shots = 0; wait = 0.6;
  r.setLevel(L, g); r.ballTrail = worn() as any;
}
function step(dt: number) {
  const s = g.state as string;
  if (s === 'aim') {
    wait -= dt;
    if (wait <= 0) {
      if (shots >= 5 || g.ballsLeft < 2) { start(); }
      else { g.aimAngle = (rnd() * 2 - 1) * 1.15; g.trajCache = null; g.shoot(); r.cannonKick(); shots++; wait = 0.5; stuck = 0; }
    }
  } else if (s === 'won' || s === 'lost' || s === 'finale') start();
  g.update(dt);
  stuck += dt; if (stuck > 40) { stuck = 0; start(); }
  const b = g.balls[0];
  if (near && b) { const p = g.ballDrawPos(b); r.zoomTarget = nz; r.focusTarget.set(p.x, p.y + 0.3); } else if (!near) r.zoomTarget = 1;
  r.render(dt, { aiming: s === 'aim', guide: [], guideExtended: false } as any);
}
const T0 = () => ALL.find((x) => x.id === trail || x.old === trail)!;
const worn = () => (old && T0().old) || T0().id;
let last = 0;
function frame(t: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.04, (t - last) / 1000 || 0); last = t;
  if (paused || document.hidden) return;
  step(dt * (slow ? 0.35 : 1));
}

function ui() {
  const pick = (t: T) => `<button class="pick" type="button" data-t="${t.id}" aria-pressed="${t.id === T0().id}"><small>${t.reward ?? t.de}</small><b>${t.en}</b></button>`;
  $('#chosen').innerHTML = CHOSEN.map(pick).join(''); $('#spare').innerHTML = SPARE.map((t) => `<button type="button" data-t="${t.id}" aria-pressed="${t.id === T0().id}">${t.en}</button>`).join('');
  $('#bgs').innerHTML = BGS.map((i) => `<button type="button" data-l="${i}" aria-pressed="${i === level}">${LEVELS[i].name}</button>`).join('');
  const t = T0(), was = old && t.old;
  $('#desc').innerHTML = `<b>${t.en}</b>${was ? 'So sieht der Trail heute im Spiel aus.' : t.text}`;
  $('#new').hidden = $('#was').hidden = !t.old;
  $('#new').setAttribute('aria-pressed', String(!old)); $('#was').setAttribute('aria-pressed', String(old));
  $('#pause').textContent = paused ? 'Abspielen' : 'Pause';
  $('#slow').setAttribute('aria-pressed', String(slow)); $('#near').setAttribute('aria-pressed', String(near));
}
const go = (t: T) => `<button type="button" class="go" data-t="${t.id}">In Bewegung ansehen</button>`;
const img = (id: string, alt: string) => `<img src="./cards/${id}.webp" alt="${alt}, Standbild aus der Spiel-Engine">`;
const card = (t: T) => `<article class="card">${img(t.id, t.en)}<div class="tx"><h3>${t.en}<span>${t.reward ?? t.de}</span></h3><p>${t.text}</p>${go(t)}</div></article>`;
$('#pairs').innerHTML = CHOSEN.filter((t) => t.old).map((t) => `<article class="card pair"><figure>${img(t.old!, t.en + ' bisher')}<figcaption>Bisher</figcaption></figure><figure>${img(t.id, t.en + ' neu')}<figcaption>Neu</figcaption></figure><div class="tx"><h3>${t.en}<span>${t.reward}</span></h3><p>${t.text}</p>${go(t)}</div></article>`).join('');
$('#cNew').innerHTML = CHOSEN.filter((t) => !t.old).map(card).join(''); $('#cSpare').innerHTML = SPARE.map(card).join('');
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  if (b.dataset.t) { trail = b.dataset.t; if (b.classList.contains('go')) old = false; r.ballTrail = worn() as any; if (b.classList.contains('go')) $('.stage').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); if (b.classList.contains('go')) paused = false; }
  else if (b.dataset.l) { level = +b.dataset.l; start(); if (paused) step(0.016); }
  else if (b.id === 'new' || b.id === 'was') { old = b.id === 'was'; r.ballTrail = worn() as any; }
  else if (b.id === 'pause') paused = !paused; else if (b.id === 'slow') slow = !slow; else if (b.id === 'near') near = !near;
  const id = b.id, d = { ...b.dataset }; ui();
  if (!id && !b.isConnected) (document.querySelector(d.t ? `.side [data-t="${d.t}"]` : `[data-l="${d.l}"]`) as HTMLElement)?.focus({ preventScroll: true });
});
new ResizeObserver(() => { r.resize(); if (paused && g) step(0.0001); }).observe(canvas);
ui(); start(); requestAnimationFrame(frame);
(window as any).__lab = { set(id: string, l: number, seed: number, nr: boolean) { trail = id; old = !!T0().old && id === T0().old; trail = T0().id; level = l; rnd = mulberry32(seed); near = nr; paused = true; start(); wait = 0; ui(); }, zoom(z: number) { nz = z; }, step, get flying() { return g.balls.length; }, get g() { return g; } };
