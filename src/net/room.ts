// An online room for two players.
//
// Messages go through MQTT brokers (BROKERS: since build 181 only the game's own; several at once where there are more). Everything is end-to-end
// encrypted: the room key is a random 128-bit value that only travels in the invite link (after the '#', which
// browsers never send to any server), together with the room's own random salt (a UUID made with the room). AES-GCM keeps the content unreadable and tamper-proof; the brokers only
// see that someone exchanges data on a random-looking topic that is also derived from the key.
//
// Delivery: every message carries the sender's running number. The receiver delivers them in order, drops
// duplicates (they arrive once per broker) and asks for anything missing to be sent again, so a short
// connection drop loses nothing. After a drop, what could not be sent goes out first, then a hello that asks for one
// back: the running numbers of both show each side at once what it missed.

import { MqttConn, type MqttState, type Bytes } from './mqtt';
import { b64url, unb64url } from '../base64url';

/** MQTT brokers with secure WebSockets (the browser only needs one of them to work on both sides). For now only the
 *  game's own (server/mqtt); the public ones are switched off but kept, to switch them on again.
 *  (Exported for the Net Inspector, debug/netinspector.ts.) */
export const BROKERS = [
  'wss://gpgmqtt.hejapp.com/mqtt',
  // 'wss://broker.emqx.io:8084/mqtt',
  // 'wss://broker.hivemq.com:8884/mqtt',
  // 'wss://test.mosquitto.org:8081/mqtt',
];

/** The brokers to use: BROKERS, or (only on a local dev machine) test brokers from ?brokers=a,b. */
function brokerList() {
  const q = new URLSearchParams(location.search).get('brokers');
  return q && location.hostname === 'localhost' ? q.split(',') : BROKERS;
}


/** A random UUID (v4), also where crypto.randomUUID is missing (older Safari). */
function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The room code that goes into the invite link: a random 128-bit key (22 characters) and the room's own salt,
 *  a UUID made when the room is opened ("key.salt"). */
export const ROOM_CODE = /[A-Za-z0-9_-]{22}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
export function newRoomKey() {
  return `${b64url(crypto.getRandomValues(new Uint8Array(16)))}.${uuid()}`;
}
export function validRoomKey(code: string) {
  if (!new RegExp(`^${ROOM_CODE.source}$`).test(code)) return false;
  try { return unb64url(code.split('.')[0]).length === 16; } catch { return false; }
}

/** The room's AES key and MQTT topic, from the room code (also used by the Net Inspector). */
export async function derive(code: string) {
  const [key, roomSalt] = code.split('.');
  const raw = await crypto.subtle.importKey('raw', unb64url(key), 'HKDF', false, ['deriveKey', 'deriveBits']);
  const salt = new TextEncoder().encode(roomSalt);
  const aes = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('aes') },
    raw, { name: 'AES-GCM', length: 128 }, false, ['encrypt', 'decrypt']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('topic') }, raw, 128));
  return { aes, topic: 'gg1/' + [...bits].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

/** Anything sent through the room; `t` names the kind. */
export type NetMsg = { t: string; [k: string]: unknown };
/** One message on the wire, before encryption: sender id, sender's running number, content, addressee. */
export type Envelope = { p: string; q: number; m: NetMsg; to?: string };

/** Decrypts one message as it came from a broker (12-byte nonce, then AES-GCM), or null if it is not one of this
 *  room's (wrong key, tampered with, not JSON). Also used by the Net Inspector. */
export async function openEnvelope(aes: CryptoKey, data: Bytes): Promise<Envelope | null> {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, aes, data.subarray(12));
    return JSON.parse(new TextDecoder().decode(pt)) as Envelope;
  } catch {
    return null;
  }
}

/** a peer as its hellos say: `trail` the ball trail it wears (its id as sent, '' when none came; check it before use) */
interface PeerInfo { name: string; host: boolean; ver: string; trail: string; joined: number }

const HELLO_EVERY = 2000;
/** a message is missing: ask for it after this long (it may just be overtaken), then again, less and less often */
const NACK_AFTER = 120, NACK_AGAIN = 400, NACK_MOST = 1500;
/** how many messages are kept to be sent right after a reconnect (the other side asks for the rest) */
const UNSENT = 64;
/** a peer that has not been heard of for this long counts as away (the game shows "waiting for …") */
const PEER_TIMEOUT = 6000;
/** after this long its state is forgotten (until then, a returning peer resumes without losing a message) */
const PEER_FORGET = 5 * 60000;

export class Room {
  /** this browser's id in the room (new on every page load) */
  readonly me = b64url(crypto.getRandomValues(new Uint8Array(6)));
  private conns: MqttConn[] = [];
  private aes!: CryptoKey;
  private topic = '';
  private seq = 0;
  /** what could not be sent, no broker being connected */
  private unsent: Bytes[] = [];
  /** what this browser sent, by running number (to send again on request) */
  private log = new Map<number, Bytes>();
  /** nonces of the messages already received: a copy (one per broker, or sent again) is dropped before decrypting */
  private seenIv = new Set<string>();
  private peers = new Map<string, { info: PeerInfo; next: number; buf: Map<number, Envelope>; seen: number; nack: ReturnType<typeof setTimeout> | null; away: boolean }>();
  private gone = new Set<string>();
  private timers: ReturnType<typeof setInterval>[] = [];
  private closed = false;
  onMessage: (from: string, m: NetMsg) => void = () => {};
  onPeers: () => void = () => {};
  onStatus: () => void = () => {};

  constructor(readonly key: string, private info: () => { name: string; host: boolean; ver: string; trail?: string }, private brokers = brokerList()) {}

  async open() {
    const d = await derive(this.key);
    this.aes = d.aes;
    this.topic = d.topic;
    for (const url of this.brokers) {
      const c = new MqttConn(url, 'gg' + this.me + Math.floor(Math.random() * 1e6), (_t, data) => this.receive(data), (s) => this.stateChanged(s));
      c.subscribe(this.topic);
      c.connect();
      this.conns.push(c);
    }
    this.timers.push(setInterval(() => this.hello(), HELLO_EVERY));
    this.timers.push(setInterval(() => this.housekeeping(), 500));
  }

  /** How many brokers this browser is connected to right now. */
  get online() { return this.conns.filter((c) => c.state === 'online').length; }

  /** Peers that have introduced themselves, with whether they were heard of recently. */
  get peerList(): [string, PeerInfo & { away: boolean }][] {
    return [...this.peers].filter(([, p]) => p.info.name !== '?')
      .map(([id, p]) => [id, { ...p.info, away: Date.now() - p.seen > PEER_TIMEOUT }]);
  }
  /** Whether a peer is known (even before it has introduced itself), i.e. has not left. */
  hasPeer(id: string) { return this.peers.has(id); }
  /** Forget a peer for good (e.g. a third player who was turned away). */
  ignore(id: string) { this.peers.delete(id); this.gone.add(id); }

  send(m: NetMsg, to?: string) {
    if (this.closed) return;
    const env: Envelope = { p: this.me, q: this.seq++, m };
    if (to) env.to = to;
    void this.encrypt(env).then((data) => {
      this.log.set(env.q, data);
      this.log.delete(env.q - 20000);
      this.publish(data);
    });
  }

  close() {
    if (this.closed) return;
    this.send({ t: 'bye' });
    this.closed = true;
    setTimeout(() => { for (const c of this.conns) c.close(); }, 300);
    for (const t of this.timers) clearInterval(t);
    for (const p of this.peers.values()) if (p.nack) clearTimeout(p.nack);
  }

  private publish(data: Bytes) {
    let sent = false;
    for (const c of this.conns) sent = c.publish(this.topic, data) || sent;
    if (!sent && this.unsent.length < UNSENT) this.unsent.push(data);
  }

  private stateChanged(s: MqttState) {
    if (s === 'online') {
      for (const d of this.unsent.splice(0)) this.publish(d);
      this.hello(true);
    }
    this.onStatus();
  }

  /** `ask`: the others answer with a hello of their own */
  private hello(ask = false) {
    const i = this.info();
    this.send({ t: 'hello', name: i.name, host: i.host, ver: i.ver, trail: i.trail ?? '', ...(ask ? { ask } : {}) });
  }

  private async encrypt(env: Envelope) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.aes, new TextEncoder().encode(JSON.stringify(env))));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv, 0); out.set(ct, 12);
    return out;
  }

  private async receive(data: Bytes) {
    if (this.closed || data.length < 29) return;
    // every message has its own random nonce: seen it, done (spares decrypting the copies)
    const iv = String.fromCharCode(...data.subarray(0, 12));
    if (this.seenIv.has(iv)) return;
    this.seenIv.add(iv);
    if (this.seenIv.size > 30000) this.seenIv = new Set([...this.seenIv].slice(-15000));
    const env = await openEnvelope(this.aes, data);
    if (!env) return; // not ours, or tampered with
    if (env.p === this.me || this.gone.has(env.p) || (env.to && env.to !== this.me)) return;
    let peer = this.peers.get(env.p);
    if (!peer) {
      // first contact: start with whatever arrives (what it sent before we were here was not meant for us)
      peer = { info: { name: '?', host: false, ver: '', trail: '', joined: Date.now() }, next: env.q, buf: new Map(), seen: Date.now(), nack: null, away: false };
      this.peers.set(env.p, peer);
    }
    peer.seen = Date.now();
    if (peer.away) { peer.away = false; this.onPeers(); }
    // resend requests are answered at once (they must get through even when the asker is missing messages)
    if (env.m.t === 'nack' && env.m.to === this.me && Array.isArray(env.m.miss)) this.resend(env.m.miss as number[]);
    if (env.q < peer.next || peer.buf.has(env.q)) return;
    peer.buf.set(env.q, env);
    while (peer.buf.has(peer.next)) {
      const e = peer.buf.get(peer.next)!;
      peer.buf.delete(peer.next);
      peer.next++;
      this.deliver(e);
    }
    if (!peer.buf.size) { if (peer.nack) clearTimeout(peer.nack); peer.nack = null; }
    else if (!peer.nack) this.askLater(env.p, NACK_AFTER);
  }

  /** Messages of this peer are missing: ask for those after `ms`, and again until they are here. */
  private askLater(id: string, ms: number) {
    const p = this.peers.get(id);
    if (!p) return;
    p.nack = setTimeout(() => {
      p.nack = null;
      if (this.closed || this.peers.get(id) !== p || !p.buf.size) return;
      const miss: number[] = [];
      const top = Math.max(...p.buf.keys());
      for (let q = p.next; q < top && miss.length < 64; q++) if (!p.buf.has(q)) miss.push(q);
      if (this.online) this.send({ t: 'nack', to: id, miss });
      this.askLater(id, Math.min(NACK_MOST, Math.max(NACK_AGAIN, ms * 1.5)));
    }, ms);
  }

  private deliver(env: Envelope) {
    const m = env.m;
    const peer = this.peers.get(env.p)!;
    if (m.t === 'hello') {
      const fresh = peer.info.name === '?';
      peer.info = { name: String(m.name).slice(0, 24), host: !!m.host, ver: String(m.ver), trail: typeof m.trail === 'string' ? m.trail.slice(0, 24) : '', joined: peer.info.joined };
      if (fresh) this.onPeers();
      if (m.ask) this.hello();
      return;
    }
    if (m.t === 'bye') { this.peers.delete(env.p); this.gone.add(env.p); this.onPeers(); return; }
    if (m.t === 'nack') return;
    this.onMessage(env.p, m);
  }

  /** Send exactly the messages the other side is missing (never everything after them: on a slow device that
   *  would snowball, as every copy has to be decrypted before the gap can close). */
  private resend(miss: number[]) {
    for (const q of miss.slice(0, 64)) { const d = this.log.get(q); if (d) this.publish(d); }
  }

  private housekeeping() {
    const now = Date.now();
    for (const [id, p] of this.peers) {
      if (now - p.seen > PEER_FORGET) { this.peers.delete(id); this.gone.add(id); this.onPeers(); continue; }
      if (!p.away && now - p.seen > PEER_TIMEOUT) { p.away = true; this.onPeers(); }
    }
  }
}
