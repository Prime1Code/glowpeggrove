// Net Inspector: a development tool that listens in on an online room and shows its messages in plain text.
//
// Paste an invite link: the room code in it gives the same AES key and MQTT topic the game derives (net/room.ts).
// The inspector only subscribes (MQTT CONNECT, SUBSCRIBE, PING, DISCONNECT) and never publishes: no hello, no
// nack, so the game never sees it as a player. It runs from the Vite dev server only
// (http://localhost:5173/debug/netinspector.html); the build contains index.html alone, so players never get it.
//
// A capture can be exported as JSON (decrypted messages, never the room key) and imported again later.

import { MqttConn, type MqttState, type Bytes } from '../src/net/mqtt';
import { BROKERS, ROOM_CODE, validRoomKey, derive, openEnvelope, type Envelope } from '../src/net/room';

/** as in net/room.ts: after this long without a message the game shows "waiting for …" */
const PEER_TIMEOUT = 6000;
const LIST_MAX = 800;
const CAPTURE_MAX = 300000;

/** One message, with every copy of it that arrived (one per broker, more if it was sent again). */
type Rec = {
  /** ms since the capture started, first copy */
  at: number;
  /** Date.now() of the first copy */
  wall: number;
  size: number;
  /** every copy: [broker index, ms since the capture started] */
  arr: [number, number][];
  /** undefined: still decrypting; null: could not be decrypted */
  env?: Envelope | null;
  /** arrived after messages with a higher running number from the same player (it had been missing) */
  late?: boolean;
};
type Capture = { format: 'glowpeg-netcapture'; v: 1; start: number; brokers: string[]; recs: Rec[] };

type Peer = {
  id: string; name: string; host: boolean; ver: string;
  count: number; bytes: number; first: number; last: number;
  maxQ: number; missing: Set<number>; lateCount: number; nacks: number;
  /** stretches with no message for longer than PEER_TIMEOUT: [from, to] in capture ms */
  silences: [number, number][];
};
type BrokerStat = { copies: number; wins: number; delays: number[] };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- state ----------
let cap: Capture = { format: 'glowpeg-netcapture', v: 1, start: Date.now(), brokers: [], recs: [] };
let t0 = performance.now();
let byIv = new Map<string, Rec>();
let peers = new Map<string, Peer>();
let bstats: BrokerStat[] = [];
let conns: MqttConn[] = [];
let states: MqttState[] = [];
let listening = false;
let imported = false;
let bad = 0;
let selected: Rec | null = null;
let viewEnd = 0;
let dirty = true;
let decoding: Promise<void> = Promise.resolve();

const now = () => (listening ? performance.now() - t0 : lastAt());
const lastAt = () => cap.recs.length ? cap.recs[cap.recs.length - 1].at : 0;

// ---------- message kinds ----------
function kind(r: Rec): string {
  if (r.env === undefined) return '…';
  if (!r.env) return '?';
  const m = r.env.m;
  if (m.t === 'g' && m.e && typeof m.e === 'object') return 'g/' + String((m.e as { t?: unknown }).t);
  return String(m.t);
}
function color(k: string): string {
  const v = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  if (k === 'tk') return v('--tk');
  if (k === 'g/shoot') return v('--shoot');
  if (k === 'g/flip' || k === 'g/spin') return v('--flip');
  if (k === 'g/ck') return v('--ck');
  if (k === 'g/shotEnd' || k === 'g/end') return v('--digest');
  if (k === 'hello' || k === 'bye') return v('--hello');
  if (k === 'nack' || k === '?') return v('--bad');
  return v('--other');
}
const colorCache = new Map<string, string>();
const col = (k: string) => { let c = colorCache.get(k); if (!c) { c = color(k); colorCache.set(k, c); } return c; };
const isBad = (r: Rec) => !!r.late || r.env === null || kind(r) === 'nack';
const copies = (r: Rec) => r.arr.length;
/** a copy beyond the first from the same broker means the sender published it again (asked for by a nack) */
const resent = (r: Rec) => {
  const n = new Map<number, number>();
  for (const [b] of r.arr) n.set(b, (n.get(b) ?? 0) + 1);
  return Math.max(0, ...[...n.values()].map((x) => x - 1));
};
const peerName = (id: string) => { const p = peers.get(id); return p && p.name !== '?' ? p.name : id; };
const brokerName = (i: number) => { try { return new URL(cap.brokers[i]).hostname; } catch { return cap.brokers[i] ?? '?'; } };

// ---------- bookkeeping ----------
function countArrival(r: Rec, b: number, at: number) {
  const s = (bstats[b] ??= { copies: 0, wins: 0, delays: [] });
  s.copies++;
  if (r.arr.length === 0) { s.wins++; return; }
  if (r.arr.some(([x]) => x === b)) return; // sent again: not part of the race
  s.delays.push(at - r.at);
  if (s.delays.length > 5000) s.delays.splice(0, 1000);
}

function countDecoded(r: Rec) {
  const e = r.env;
  if (!e) { if (e === null) bad++; return; }
  let p = peers.get(e.p);
  if (!p) {
    p = { id: e.p, name: '?', host: false, ver: '', count: 0, bytes: 0, first: r.at, last: r.at, maxQ: e.q - 1,
      missing: new Set(), lateCount: 0, nacks: 0, silences: [] };
    peers.set(e.p, p);
    const o = document.createElement('option');
    o.value = e.p; o.textContent = e.p;
    $<HTMLSelectElement>('fpeer').append(o);
  }
  if (r.at - p.last > PEER_TIMEOUT) p.silences.push([p.last, r.at]);
  p.count++; p.bytes += r.size; p.last = Math.max(p.last, r.at);
  if (e.q > p.maxQ) {
    for (let q = p.maxQ + 1; q < e.q && p.missing.size < 100000; q++) p.missing.add(q);
    p.maxQ = e.q;
  } else if (p.missing.delete(e.q)) {
    r.late = true; p.lateCount++;
  }
  const m = e.m;
  if (m.t === 'hello') {
    p.name = String(m.name).slice(0, 24); p.host = !!m.host; p.ver = String(m.ver);
    const o = [...$<HTMLSelectElement>('fpeer').options].find((x) => x.value === e.p);
    if (o) o.textContent = `${p.name} (${e.p})`;
  }
  if (m.t === 'nack') p.nacks++;
}

function reset(brokers: string[]) {
  cap = { format: 'glowpeg-netcapture', v: 1, start: Date.now(), brokers, recs: [] };
  t0 = performance.now();
  byIv = new Map(); peers = new Map(); bstats = brokers.map(() => ({ copies: 0, wins: 0, delays: [] }));
  bad = 0; selected = null; imported = false;
  const f = $<HTMLSelectElement>('fpeer');
  while (f.options.length > 1) f.remove(1);
  dirty = true;
}

// ---------- listening ----------
function receive(b: number, data: Bytes, aes: CryptoKey) {
  if (data.length < 29 || cap.recs.length >= CAPTURE_MAX) return;
  const at = performance.now() - t0;
  const iv = String.fromCharCode(...data.subarray(0, 12));
  let r = byIv.get(iv);
  if (r) {
    countArrival(r, b, at);
    r.arr.push([b, at]);
    dirty = true;
    return;
  }
  r = { at, wall: Date.now(), size: data.length, arr: [] };
  countArrival(r, b, at);
  r.arr.push([b, at]);
  byIv.set(iv, r);
  cap.recs.push(r);
  dirty = true;
  const rec = r;
  // one after the other, so running numbers are counted in the order the messages arrived
  decoding = decoding.then(async () => { rec.env = await openEnvelope(aes, data); countDecoded(rec); dirty = true; });
}

async function listen() {
  const text = $<HTMLInputElement>('link').value.trim();
  const code = ROOM_CODE.exec(text)?.[0] ?? '';
  if (!validRoomKey(code)) { status('That is not an invite link or room code.', true); return; }
  const brokers = [
    ...[...document.querySelectorAll<HTMLInputElement>('#brokers input:checked')].map((i) => i.value),
    ...$<HTMLInputElement>('extra').value.split(',').map((s) => s.trim()).filter(Boolean),
  ];
  if (!brokers.length) { status('Pick at least one broker.', true); return; }
  stop();
  reset(brokers);
  const { aes, topic } = await derive(code);
  states = brokers.map(() => 'offline');
  conns = brokers.map((url, i) => {
    const c = new MqttConn(url, 'ggi' + Math.floor(Math.random() * 1e9),
      (_t, data) => receive(i, data, aes), (s) => { states[i] = s; dirty = true; });
    c.subscribe(topic);
    c.connect();
    return c;
  });
  listening = true;
  $<HTMLInputElement>('live').checked = true;
  setButtons();
  status(`Listening on ${topic.slice(0, 12)}… via ${brokers.length} broker(s). Nothing is sent into the room.`);
}

function stop() {
  for (const c of conns) c.close();
  conns = [];
  if (listening) { listening = false; viewEnd = lastAt(); status(`Stopped. ${cap.recs.length} messages captured.`); }
  setButtons();
}

function setButtons() {
  $<HTMLButtonElement>('stop').disabled = !listening;
  $<HTMLButtonElement>('export').disabled = !cap.recs.length;
}

function status(text: string, err = false) {
  const s = $('status');
  s.textContent = text;
  s.classList.toggle('err', err);
}

// ---------- export / import ----------
function exportCapture() {
  const blob = new Blob([JSON.stringify(cap)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `netcapture-${new Date(cap.start).toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importCapture(file: File) {
  let c: Capture;
  try {
    c = JSON.parse(await file.text());
    if (c.format !== 'glowpeg-netcapture' || c.v !== 1 || !Array.isArray(c.recs) || !Array.isArray(c.brokers)) throw new Error('format');
  } catch {
    status('That file is not a Net Inspector capture.', true);
    return;
  }
  stop();
  reset(c.brokers);
  cap.start = c.start;
  states = c.brokers.map(() => 'offline');
  for (const r of c.recs) {
    const arr = r.arr;
    const rec: Rec = { at: r.at, wall: r.wall, size: r.size, arr: [], env: r.env ?? null };
    for (const [b, at] of arr) { countArrival(rec, b, at); rec.arr.push([b, at]); }
    cap.recs.push(rec);
    countDecoded(rec);
  }
  imported = true;
  viewEnd = lastAt();
  $<HTMLInputElement>('live').checked = false;
  setButtons();
  status(`Imported ${cap.recs.length} messages from ${file.name} (captured ${new Date(c.start).toLocaleString()}).`);
  dirty = true;
}

// ---------- panels ----------
function renderBrokerChoice() {
  const extra = new URLSearchParams(location.search).get('brokers');
  $('brokers').innerHTML = BROKERS.map((u) =>
    `<label><input type="checkbox" value="${esc(u)}" ${extra ? '' : 'checked'}/>${esc(new URL(u).hostname)}</label>`).join('');
  if (extra) $<HTMLInputElement>('extra').value = extra;
}

const median = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const fmtMs = (ms: number) => Number.isFinite(ms) ? `${Math.round(ms)} ms` : '–';
const clock = (r: Rec) => { const d = new Date(r.wall); return d.toTimeString().slice(0, 8) + '.' + String(d.getMilliseconds()).padStart(3, '0'); };

function renderPeers() {
  const t = now();
  const rows = [...peers.values()].map((p) => {
    const span = Math.max(1, (Math.min(t, p.last) - p.first) / 1000);
    const away = listening && t - p.last > PEER_TIMEOUT;
    return `<tr><td>${esc(p.name)} <span class="muted">${esc(p.id)}</span></td><td>${p.host ? 'host' : p.name === '?' ? '' : 'guest'}</td>
      <td>${esc(p.ver)}</td><td>${p.count}</td><td>${(p.count / span).toFixed(1)}/s</td><td>${(p.bytes / span / 1024).toFixed(1)} KB/s</td>
      <td class="${p.missing.size ? 'warn' : ''}">${p.missing.size}</td><td class="${p.lateCount ? 'warn' : ''}">${p.lateCount}</td>
      <td class="${p.nacks ? 'warn' : ''}">${p.nacks}</td><td class="${p.silences.length || away ? 'warn' : ''}">${p.silences.length}${away ? ' · away now' : ''}</td></tr>`;
  }).join('');
  const vers = new Set([...peers.values()].filter((p) => p.ver).map((p) => p.ver));
  $('peers').querySelector('.body')!.innerHTML = peers.size
    ? `<table class="kv"><thead><tr><th>Player</th><th>Role</th><th>Build</th><th>Msgs</th><th>Rate</th><th>Traffic</th>
        <th title="running numbers not (yet) received">Missing</th><th title="arrived after later ones">Late</th><th>Nacks sent</th>
        <th title="no message for more than 6 s">Silences</th></tr></thead><tbody>${rows}</tbody></table>
       ${vers.size > 1 ? '<div class="warn">The players run different builds.</div>' : ''}
       ${bad ? `<div class="warn">${bad} message(s) could not be decrypted.</div>` : ''}`
    : '<span class="muted">No player heard yet.</span>';
}

function renderRace() {
  const total = bstats.reduce((a, s) => a + s.wins, 0);
  $('race').querySelector('.body')!.innerHTML = cap.brokers.length
    ? `<table class="kv"><thead><tr><th></th><th>Broker</th><th>Copies</th><th>First</th><th>Median behind first</th></tr></thead><tbody>${
      cap.brokers.map((u, i) => {
        const s = bstats[i] ?? { copies: 0, wins: 0, delays: [] };
        const st = imported ? '' : states[i] ?? 'offline';
        return `<tr><td><span class="dot ${st}" title="${st}"></span></td><td title="${esc(u)}">${esc(brokerName(i))}</td><td>${s.copies}</td>
          <td>${total ? Math.round((100 * s.wins) / total) : 0} %</td><td>${fmtMs(median(s.delays))}</td></tr>`;
      }).join('')}</tbody></table>`
    : '<span class="muted">Not listening.</span>';
}

function filtered(): Rec[] {
  const fp = $<HTMLSelectElement>('fpeer').value;
  const fk = $<HTMLInputElement>('fkind').value.trim().toLowerCase();
  const htk = $<HTMLInputElement>('ftk').checked, hhello = $<HTMLInputElement>('fhello').checked;
  return cap.recs.filter((r) => {
    const k = kind(r);
    if (htk && k === 'tk') return false;
    if (hhello && k === 'hello') return false;
    if (fp && r.env?.p !== fp) return false;
    if (fk && !k.toLowerCase().includes(fk)) return false;
    return true;
  });
}

let listed: Rec[] = [];
function renderList() {
  const live = $<HTMLInputElement>('live').checked;
  let all = filtered();
  if (!live) all = all.filter((r) => r.at <= viewEnd);
  let from = Math.max(0, all.length - LIST_MAX);
  if (selected && !live) { const i = all.indexOf(selected); if (i >= 0 && i < from) from = Math.max(0, i - LIST_MAX / 2); }
  listed = all.slice(from, from + LIST_MAX);
  const box = $('list').querySelector('.scroll')!;
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
  $('rows').innerHTML = listed.map((r, i) => {
    const k = kind(r), e = r.env, first = r.arr[0]?.[0];
    const flags = [r.late ? 'late' : '', resent(r) ? `resent ×${resent(r)}` : ''].filter(Boolean).join(' ');
    return `<tr data-i="${i}" class="${r === selected ? 'sel' : ''} ${isBad(r) ? 'bad' : ''}"><td>${clock(r)}</td>
      <td>${e ? esc(peerName(e.p)) : ''}</td><td>${e ? e.q : ''}</td>
      <td><span class="kind" style="--c:${col(k)}"></span>${esc(k)}</td><td>${e?.to ? esc(peerName(e.to)) : ''}</td>
      <td>${r.size}</td><td>${first === undefined ? '' : esc(brokerName(first))}</td><td>${copies(r)}</td><td>${flags}</td></tr>`;
  }).join('');
  $('listinfo').textContent = all.length > listed.length ? `Showing ${listed.length} of ${all.length} matching messages (${cap.recs.length} in all).`
    : `${all.length} matching messages (${cap.recs.length} in all).`;
  if (live && atBottom) box.scrollTop = box.scrollHeight;
}

function renderDetail() {
  const body = $('detail').querySelector('.body')!;
  const r = selected;
  if (!r) return;
  const e = r.env;
  const arrivals = r.arr.map(([b, at]) => `<tr><td>${esc(brokerName(b))}</td><td>+${Math.round(at - r.at)} ms</td></tr>`).join('');
  body.classList.remove('muted');
  body.innerHTML = `<table class="kv">
      <tr><td>Time</td><td>${clock(r)} (${(r.at / 1000).toFixed(3)} s into the capture)</td></tr>
      <tr><td>From</td><td>${e ? `${esc(peerName(e.p))} (${esc(e.p)}) #${e.q}` : '–'}</td></tr>
      ${e?.to ? `<tr><td>To</td><td>${esc(peerName(e.to))} (${esc(e.to)})</td></tr>` : ''}
      <tr><td>Type</td><td>${esc(kind(r))}</td></tr>
      <tr><td>Size</td><td>${r.size} bytes on the wire</td></tr>
      ${r.late ? '<tr><td></td><td class="warn">arrived after later messages of this player (was missing)</td></tr>' : ''}
      ${resent(r) ? `<tr><td></td><td class="warn">sent again ${resent(r)}×</td></tr>` : ''}
    </table>
    <h2 style="margin-top:8px">Copies</h2><table class="kv">${arrivals}</table>
    <pre>${e ? esc(JSON.stringify(e.m, null, 2)) : e === null ? 'Could not be decrypted.' : 'Decrypting…'}</pre>`;
}

// ---------- timeline ----------
const LANE = 34, AXIS = 22;
function laneOf(): Map<string, number> {
  const m = new Map<string, number>();
  [...peers.keys()].forEach((id, i) => m.set(id, i));
  return m;
}
function view(): [number, number] {
  const span = Number($<HTMLSelectElement>('span').value);
  const end = $<HTMLInputElement>('live').checked ? Math.max(now(), 1) : viewEnd;
  if (!span) return [cap.recs.length ? Math.min(0, cap.recs[0].at) : 0, Math.max(end, 1)];
  // the start of a capture: begin the axis at 0 rather than in negative seconds
  return end < span ? [0, span] : [end - span, end];
}

function drawTimeline() {
  const cv = $<HTMLCanvasElement>('canvas');
  const lanes = Math.max(1, peers.size);
  const w = cv.clientWidth, h = AXIS + lanes * LANE + 6, dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
  }
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const [a, b] = view(), L = 110, W = w - L - 8;
  const x = (t: number) => L + ((t - a) / (b - a)) * W;
  // axis: a tick every "nice" step
  const steps = [100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000];
  const step = steps.find((s) => (W * s) / (b - a) > 70) ?? 600000;
  g.font = '11px ui-monospace, monospace'; g.fillStyle = '#8a93a3'; g.strokeStyle = '#2c3340'; g.lineWidth = 1;
  for (let t = Math.ceil(a / step) * step; t <= b; t += step) {
    const px = Math.round(x(t)) + 0.5;
    g.beginPath(); g.moveTo(px, AXIS - 4); g.lineTo(px, h); g.stroke();
    g.fillText(step < 1000 ? (t / 1000).toFixed(step < 500 ? 2 : 1) + 's' : Math.round(t / 1000) + 's', px + 3, 12);
  }
  const lane = laneOf();
  // lane labels, silences
  for (const [id, i] of lane) {
    const y = AXIS + i * LANE;
    const p = peers.get(id)!;
    g.fillStyle = '#d8dde6'; g.fillText((p.name === '?' ? id : p.name).slice(0, 14), 6, y + LANE / 2 + 4);
    g.fillStyle = 'rgba(255,77,77,.18)';
    for (const [s, e] of p.silences) if (e > a && s < b) g.fillRect(x(Math.max(s, a)), y + 2, x(Math.min(e, b)) - x(Math.max(s, a)), LANE - 4);
    if (listening && now() - p.last > PEER_TIMEOUT && p.last < b) g.fillRect(x(Math.max(p.last, a)), y + 2, x(b) - x(Math.max(p.last, a)), LANE - 4);
  }
  // messages
  for (const r of cap.recs) {
    if (r.at < a || r.at > b || !r.env) continue;
    const i = lane.get(r.env.p);
    if (i === undefined) continue;
    const k = kind(r), px = x(r.at), cy = AXIS + i * LANE + LANE / 2;
    g.fillStyle = col(k);
    if (k === 'tk') { g.fillRect(px - 0.5, cy + 5, 1, 7); }
    else if (k === 'g/shotEnd' || k === 'g/end') { g.beginPath(); g.moveTo(px, cy - 7); g.lineTo(px + 6, cy); g.lineTo(px, cy + 7); g.lineTo(px - 6, cy); g.fill(); }
    else { g.beginPath(); g.arc(px, cy, k === 'hello' ? 3 : 4.5, 0, Math.PI * 2); g.fill(); }
    if (r.late || resent(r)) { g.strokeStyle = col('nack'); g.lineWidth = 2; g.beginPath(); g.arc(px, cy, 8, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
    if (r === selected) { g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(px + 0.5, AXIS); g.lineTo(px + 0.5, h); g.stroke(); }
  }
  if (!peers.size) { g.fillStyle = '#8a93a3'; g.fillText('No messages yet.', L, AXIS + LANE / 2 + 4); }
}

function pick(ev: MouseEvent) {
  const cv = $<HTMLCanvasElement>('canvas'), rect = cv.getBoundingClientRect();
  const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
  const [a, b] = view(), L = 110, W = cv.clientWidth - L - 8;
  const lane = laneOf();
  let best: Rec | null = null, bd = 9;
  for (const r of cap.recs) {
    if (r.at < a || r.at > b || !r.env) continue;
    const i = lane.get(r.env.p);
    if (i === undefined || Math.abs(my - (AXIS + i * LANE + LANE / 2)) > LANE / 2) continue;
    const d = Math.abs(L + ((r.at - a) / (b - a)) * W - mx);
    if (d < bd || (d === bd && best && kind(best) === 'tk')) { bd = d; best = r; }
  }
  if (best) select(best);
}

function select(r: Rec) {
  selected = r;
  if (!$<HTMLInputElement>('live').checked) viewEnd = Math.max(viewEnd, r.at);
  renderDetail();
  dirty = true;
}

// panning the timeline with the mouse (stops following live)
let drag: { x: number; end: number } | null = null;
function wire() {
  $('connect').onclick = () => void listen();
  $('stop').onclick = () => stop();
  $('export').onclick = () => exportCapture();
  $<HTMLInputElement>('import').onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importCapture(f); (e.target as HTMLInputElement).value = ''; };
  $<HTMLInputElement>('link').onkeydown = (e) => { if (e.key === 'Enter') void listen(); };
  for (const id of ['span', 'fpeer', 'fkind', 'ftk', 'fhello']) $(id).addEventListener('input', () => { dirty = true; });
  $<HTMLInputElement>('live').onchange = () => { if (!$<HTMLInputElement>('live').checked) viewEnd = now(); dirty = true; };
  $('rows').onclick = (e) => {
    const tr = (e.target as HTMLElement).closest('tr');
    const r = tr ? listed[Number(tr.dataset.i)] : undefined;
    if (r) select(r);
  };
  const cv = $<HTMLCanvasElement>('canvas');
  cv.onmousedown = (e) => { drag = { x: e.clientX, end: view()[1] }; };
  window.addEventListener('mouseup', (e) => {
    if (drag && Math.abs(e.clientX - drag.x) < 3) pick(e);
    drag = null;
  });
  window.addEventListener('mousemove', (e) => {
    if (!drag || Math.abs(e.clientX - drag.x) < 3) return;
    const [a, b] = view();
    const W = cv.clientWidth - 118;
    $<HTMLInputElement>('live').checked = false;
    viewEnd = Math.min(Math.max(drag.end - ((e.clientX - drag.x) * (b - a)) / W, 0), Math.max(now(), 1));
    dirty = true;
  });
  // a link in this page's own address prefills the field (#join=…)
  const fromHash = ROOM_CODE.exec(location.hash)?.[0];
  if (fromHash) $<HTMLInputElement>('link').value = fromHash;
}

let lastPanels = 0;
let detailKey = '';
function frame(t: number) {
  if (listening || dirty) drawTimeline();
  if (dirty && t - lastPanels > 250) {
    lastPanels = t; dirty = false;
    renderPeers(); renderRace(); renderList(); setButtons();
    // the details only when the selected message changed (a new copy, decrypted), so scrolling in them stays put
    const key = selected ? `${cap.recs.indexOf(selected)}:${selected.arr.length}:${selected.env === undefined ? 0 : 1}` : '';
    if (key !== detailKey) { detailKey = key; renderDetail(); }
  } else if (listening && t - lastPanels > 1000) { lastPanels = t; renderPeers(); renderRace(); }
  requestAnimationFrame(frame);
}

renderBrokerChoice();
wire();
requestAnimationFrame(frame);
