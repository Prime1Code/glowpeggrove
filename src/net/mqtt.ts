// A tiny MQTT 3.1.1 client over WebSocket: connect, subscribe and publish with QoS 0. That is all the
// online duel needs from a public broker (it only relays small, end-to-end encrypted messages).

const enc = new TextEncoder();
export type Bytes = Uint8Array<ArrayBuffer>;

function str(s: string): Bytes {
  const b = enc.encode(s);
  const out = new Uint8Array(2 + b.length);
  out[0] = b.length >> 8; out[1] = b.length & 255;
  out.set(b, 2);
  return out;
}

function packet(type: number, ...parts: Uint8Array[]): Bytes {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const head: number[] = [type];
  let n = len;
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; head.push(d); } while (n > 0);
  const out = new Uint8Array(head.length + len);
  out.set(head, 0);
  let o = head.length;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export type MqttState = 'connecting' | 'online' | 'offline';

export class MqttConn {
  private ws: WebSocket | null = null;
  private buf: Bytes = new Uint8Array(0);
  private topics = new Set<string>();
  private ping: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private backoff = 1000;
  private closed = false;
  private pid = 1;
  state: MqttState = 'offline';

  constructor(
    readonly url: string,
    private clientId: string,
    private onMessage: (topic: string, payload: Bytes) => void,
    private onState: (s: MqttState) => void = () => {},
  ) {}

  connect() {
    this.closed = false;
    this.setState('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url, 'mqtt');
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      // protocol "MQTT" level 4, clean session, keep-alive 30 s
      ws.send(packet(0x10, str('MQTT'), new Uint8Array([4, 0x02, 0, 30]), str(this.clientId)));
    };
    ws.onmessage = (e) => this.feed(new Uint8Array(e.data as ArrayBuffer));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.ping) clearInterval(this.ping);
      this.ping = null;
      this.buf = new Uint8Array(0);
      this.setState('offline');
      if (!this.closed) this.scheduleRetry();
    };
    ws.onerror = () => { try { ws.close(); } catch { /* already closed */ } };
  }

  subscribe(topic: string) {
    this.topics.add(topic);
    if (this.state === 'online') this.sendSubscribe(topic);
  }

  publish(topic: string, payload: Uint8Array) {
    if (this.state !== 'online' || !this.ws) return false;
    this.ws.send(packet(0x30, str(topic), payload));
    return true;
  }

  close() {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.ping) clearInterval(this.ping);
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try { if (ws.readyState === WebSocket.OPEN) ws.send(new Uint8Array([0xe0, 0])); ws.close(); } catch { /* gone */ }
    }
    this.setState('offline');
  }

  private setState(s: MqttState) {
    if (this.state === s) return;
    this.state = s;
    this.onState(s);
  }

  private scheduleRetry() {
    if (this.closed || this.retry) return;
    this.retry = setTimeout(() => { this.retry = null; if (!this.closed) this.connect(); }, this.backoff);
    this.backoff = Math.min(15000, this.backoff * 2);
  }

  private sendSubscribe(topic: string) {
    const id = this.pid = (this.pid % 65535) + 1;
    this.ws?.send(packet(0x82, new Uint8Array([id >> 8, id & 255]), str(topic), new Uint8Array([0])));
  }

  /** Collects bytes until whole packets are there (a frame can hold part of one, or several). */
  private feed(data: Bytes) {
    const all = new Uint8Array(this.buf.length + data.length);
    all.set(this.buf, 0); all.set(data, this.buf.length);
    let o = 0;
    while (all.length - o >= 2) {
      let len = 0, mul = 1, i = o + 1, done = false;
      for (; i < all.length && i < o + 5; i++) {
        len += (all[i] & 127) * mul;
        mul *= 128;
        if (!(all[i] & 128)) { done = true; i++; break; }
      }
      if (!done || all.length - i < len) break;
      this.handle(all[o], all.subarray(i, i + len));
      o = i + len;
    }
    this.buf = all.slice(o);
  }

  private handle(type: number, body: Bytes) {
    switch (type >> 4) {
      case 2: // CONNACK
        if (body[1] !== 0) { this.ws?.close(); return; }
        this.backoff = 1000;
        this.setState('online');
        for (const t of this.topics) this.sendSubscribe(t);
        if (this.ping) clearInterval(this.ping);
        this.ping = setInterval(() => { try { this.ws?.send(new Uint8Array([0xc0, 0])); } catch { /* reconnects */ } }, 20000);
        break;
      case 3: { // PUBLISH (QoS 0 only: we never subscribe with more)
        const tl = (body[0] << 8) | body[1];
        const topic = new TextDecoder().decode(body.subarray(2, 2 + tl));
        const qos = (type >> 1) & 3;
        const start = 2 + tl + (qos ? 2 : 0);
        this.onMessage(topic, body.slice(start));
        break;
      }
      default: // SUBACK, PINGRESP: nothing to do
    }
  }
}
