// Glowpeg Grove replay links: keeps a shared replay under a short id, so a link is "#r=<id>" instead of the whole
// replay. No dependencies, no database: one file per replay. The game packs a replay as "z" + base64url(deflate-raw
// JSON) or "j" + base64url(JSON) (src/replay.ts); only text that unpacks to a replay is kept.
//
//   POST /r        body: the packed replay (text)  → 200 {"id":"…"} (the same replay always gets the same id)
//   GET  /r/<id>   → 200 the packed replay as text, 404 if not kept
//   GET  /health   → 200 ok
import http from 'node:http';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { mkdir, readFile, writeFile, rename, stat, utimes, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';

const env = (k, d) => process.env[k] ?? d;
const PORT = Number(env('PORT', 8080));
const DATA = env('DATA_DIR', '/data');
const ORIGINS = env('ALLOW_ORIGINS', 'https://prime1code.github.io,app://glowpeg').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_BYTES = Number(env('MAX_BYTES', 65536));          // one packed replay (links are 10–20 KB today)
const MAX_TOTAL_MB = Number(env('MAX_TOTAL_MB', 1024));     // all replays together; above it new ones are refused
const KEEP_DAYS = Number(env('KEEP_DAYS', 0));              // 0: keep forever; else delete when not opened for so long
const PER_HOUR = Number(env('UPLOADS_PER_HOUR', 60));       // new replays per client address and hour
const ID_LEN = 12;                                          // base64url of sha256: 72 bits

const log = (...a) => console.log(new Date().toISOString(), ...a);
const fileOf = (id) => path.join(DATA, id.slice(0, 2), id);

/** Does this text unpack to a replay (as the game's unpackReplay checks: header version 1 or 2, list of entries)? */
function isReplay(d) {
  if (!/^[zj][A-Za-z0-9_-]+$/.test(d)) return false;
  try {
    const bytes = Buffer.from(d.slice(1), 'base64url');
    const raw = d[0] === 'z' ? inflateRawSync(bytes, { maxOutputLength: 8 * 1024 * 1024 }) : bytes;
    const r = JSON.parse(raw.toString('utf8'));
    return (r?.h?.v === 1 || r?.h?.v === 2) && Array.isArray(r.m);
  } catch {
    return false; // not deflate, not JSON or too large unpacked: not a replay
  }
}

// ---- total size (counted at start, then per new file) ----
let total = 0;
async function walk(fn) {
  let dirs;
  try { dirs = await readdir(DATA); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  for (const d of dirs) {
    if (d.length !== 2) continue;
    for (const f of await readdir(path.join(DATA, d))) if (f.length === ID_LEN) await fn(path.join(DATA, d, f));
  }
}

// ---- uploads per address ----
const seen = new Map(); // address → [hour, count]
function allowed(addr) {
  const hour = Math.floor(Date.now() / 3600000), s = seen.get(addr);
  if (!s || s[0] !== hour) { seen.set(addr, [hour, 1]); return true; }
  return ++s[1] <= PER_HOUR;
}
setInterval(() => { const hour = Math.floor(Date.now() / 3600000); for (const [a, s] of seen) if (s[0] !== hour) seen.delete(a); }, 600000).unref();

// ---- removing replays not opened for KEEP_DAYS ----
async function sweep() {
  if (!(KEEP_DAYS > 0)) return;
  const before = Date.now() - KEEP_DAYS * 86400000;
  let n = 0;
  await walk(async (f) => {
    const s = await stat(f);
    if (s.mtimeMs < before) { await unlink(f); total -= s.size; n++; }
  });
  if (n) log(`removed ${n} replays not opened for ${KEEP_DAYS} days`);
}

function send(res, code, body, type = 'application/json', extra = {}) {
  res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(req) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX_BYTES) return null; parts.push(c); }
  return Buffer.concat(parts).toString('utf8').trim();
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ORIGINS.includes(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') {
      return send(res, 204, '', 'text/plain', { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
    }
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, 'ok', 'text/plain');
    const get = url.pathname.match(/^\/r\/([A-Za-z0-9_-]{12})$/);
    if (req.method === 'GET' && get) {
      const f = fileOf(get[1]);
      let d;
      try { d = await readFile(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return send(res, 404, { error: 'not found' }); throw e; }
      if (KEEP_DAYS > 0) { const now = new Date(); utimes(f, now, now).catch((e) => log('could not mark as opened', f, e.message)); }
      return send(res, 200, d, 'text/plain', { 'Cache-Control': 'public, max-age=31536000, immutable' });
    }
    if (req.method === 'POST' && url.pathname === '/r') {
      if (origin && !ORIGINS.includes(origin)) return send(res, 403, { error: 'origin not allowed' });
      const addr = String(req.headers['x-real-ip'] || req.socket.remoteAddress);
      const d = await readBody(req);
      if (d === null) return send(res, 413, { error: 'too large' });
      if (!isReplay(d)) return send(res, 400, { error: 'not a replay' });
      const id = createHash('sha256').update(d).digest('base64url').slice(0, ID_LEN), f = fileOf(id);
      try {
        const old = await readFile(f, 'utf8');
        if (old !== d) { log('id collision', id); return send(res, 409, { error: 'id taken' }); }
        if (KEEP_DAYS > 0) { const now = new Date(); await utimes(f, now, now); }
        return send(res, 200, { id });
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (!allowed(addr)) return send(res, 429, { error: 'too many uploads, try later' });
      if (total + d.length > MAX_TOTAL_MB * 1048576) { log('storage cap reached'); return send(res, 507, { error: 'storage full' }); }
      await mkdir(path.dirname(f), { recursive: true });
      const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, d, { flag: 'wx' });
      await rename(tmp, f);
      total += d.length;
      return send(res, 200, { id });
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    log('error', req.method, req.url, e.stack || e);
    if (!res.headersSent) send(res, 500, { error: 'server error' });
  }
});

await mkdir(DATA, { recursive: true });
await walk(async (f) => { total += (await stat(f)).size; });
await sweep();
setInterval(() => sweep().catch((e) => log('sweep failed', e.stack || e)), 6 * 3600000).unref();
server.listen(PORT, () => log(`replay links on :${PORT}, ${(total / 1048576).toFixed(1)} MB kept, origins ${ORIGINS.join(' ')}, keep ${KEEP_DAYS > 0 ? KEEP_DAYS + ' days' : 'forever'}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
