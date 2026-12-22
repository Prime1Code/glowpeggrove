// Keeps the game going while its page is hidden (another tab in front, the window minimized). Browsers stop
// requestAnimationFrame there and slow the page's timers down to one a second or less; the timer of a Web Worker keeps
// its pace. Whatever has to go on runs through `nextFrame`: on the next display refresh while the page is visible, on the
// worker's tick while it is hidden. A system that puts the whole page to sleep (phones do, after a while) stops the
// worker too: then everything waits until the page is back.

const TICK_MS = 33;
/** page timer in place of a worker the browser refuses (it slows it down to about one a second) */
const FALLBACK_MS = 250;

let queue = new Map<number, (now: number) => void>();
let running: typeof queue | null = null;
let ids = 0, asked = false;

function flush(now: number) {
  const due = queue;
  queue = new Map();
  running = due;
  // (deleted by cancelFrame meanwhile: skipped). One that fails is reported and must not take the others with it
  for (const f of due.values()) { try { f(now); } catch (e) { reportError(e); } }
  running = null;
}

/** Like requestAnimationFrame, but it also comes while the page is hidden. */
export function nextFrame(f: (now: number) => void): number {
  queue.set(++ids, f);
  if (!asked) {
    asked = true;
    requestAnimationFrame((now) => { asked = false; flush(now); });
  }
  return ids;
}

export function cancelFrame(id: number) {
  queue.delete(id);
  running?.delete(id);
}

let worker: Worker | null = null;
let fallback = 0;
const tick = () => { if (document.hidden) flush(performance.now()); };
function useFallback() {
  worker = null;
  clearInterval(fallback);
  fallback = document.hidden ? window.setInterval(tick, FALLBACK_MS) : 0;
}
function follow() {
  if (worker) worker.postMessage(document.hidden);
  else useFallback();
}

try {
  const code = `let t=0;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),${TICK_MS});};`;
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  worker.onmessage = tick;
  worker.onerror = useFallback;
} catch (e) {
  console.warn('no worker for the background, the page timer is used', e);
}
document.addEventListener('visibilitychange', follow);
follow();

// ---- a second game tab ----
// Every page writes the saves as it holds them, so two pages that both play on would overwrite each other's progress.
// The game therefore goes on in a hidden page only while no other page of the game is in front of the player. The pages
// tell each other: 'front' (visible now), 'back' (hidden or closed), 'ask' (just opened: who is in front?).
const inFront = new Set<string>();
const me = Math.random().toString(36).slice(2);
let pages: BroadcastChannel | null = null;
try {
  pages = new BroadcastChannel('glowpeg.pages');
  const say = (t: 'front' | 'back' | 'ask') => pages!.postMessage({ t, id: me });
  const tell = () => say(document.hidden ? 'back' : 'front');
  pages.onmessage = ({ data }) => {
    if (data?.t === 'front') inFront.add(data.id);
    else if (data?.t === 'back') inFront.delete(data.id);
    else if (data?.t === 'ask') tell();
  };
  document.addEventListener('visibilitychange', tell);
  addEventListener('pagehide', () => say('back'));
  addEventListener('pageshow', tell);
  say('ask');
  tell();
} catch (e) {
  console.warn('no word from other pages of the game: it stands still in the background', e);
  pages = null;
}
/** Whether the game may go on in this hidden page (false also where the browser cannot tell about other pages). */
export const mayGoOn = () => !!pages && inFront.size === 0;
