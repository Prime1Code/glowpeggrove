// Glowpeg Grove service worker: makes the installed app start and play offline.
// Generated at build time by the `pwa` plugin in vite.config.ts (VERSION and PRECACHE are filled in).
const VERSION = __VERSION__;
const PRECACHE = __PRECACHE__;
const MUSIC_FILES = __MUSIC__;
const scope = self.registration.scope;
const abs = (p) => new URL(p, scope).href;
// The cache is named after the folder the game is served from (kept so installed apps keep their cache).
const CORE_PREFIX = 'gg-core-' + new URL(scope).pathname + '@';
const CORE = CORE_PREFIX + VERSION;
const MUSIC = 'gg-music-v1'; // music is cached the first time a track plays

// Every file is fetched with this version in the query: GitHub Pages and its CDN keep files for up to
// 10 minutes, so right after a deploy a plain request could still return the previous copy of a file whose
// name did not change (e.g. a re-made sound effect), and that stale copy would then stay in this version's
// cache. The query makes each deploy a fresh URL; the response is stored under the plain URL.
async function precache() {
  const c = await caches.open(CORE);
  await Promise.all(PRECACHE.map(async (p) => {
    const url = abs(p);
    const res = await fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' });
    if (!res.ok) throw new Error('precache failed: ' + p);
    await c.put(url, res);
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // this copy's older versions, and caches from before the folder was part of the name ('gg-core-<version>')
      .then((keys) => Promise.all(keys.filter((k) => k !== CORE && (k.startsWith(CORE_PREFIX) || /^gg-core-[^/]/.test(k))).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Answer a media Range request from a full cached response. */
async function ranged(req, res) {
  const range = req.headers.get('range');
  if (!range) return res;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  let start = m && m[1] ? +m[1] : 0;
  let end = m && m[2] ? +m[2] : size - 1;
  if (m && !m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

async function music(req) {
  const url = req.url.split('#')[0];
  const cache = await caches.open(MUSIC);
  let res = await cache.match(url, { ignoreVary: true });
  if (!res) {
    try {
      res = await fetch(url); // the whole file, so it can be cached and replayed offline
    } catch {
      return Response.error();
    }
    if (!res.ok) return res;
    await cache.put(url, res.clone());
  }
  return ranged(req, res);
}

async function page(req) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(CORE)).put(abs('index.html'), res.clone());
    return res;
  } catch {
    return (await caches.match(abs('index.html'), { ignoreVary: true })) || Response.error();
  }
}

async function asset(req) {
  const hit = await caches.match(req, { ignoreSearch: true, ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) (await caches.open(CORE)).put(req, res.clone());
  return res;
}

// The installed app asks for all music up front so it also plays offline.
self.addEventListener('message', (e) => {
  if (e.data !== 'cache-music') return;
  e.waitUntil((async () => {
    const cache = await caches.open(MUSIC);
    for (const f of MUSIC_FILES) {
      const url = abs(f);
      if (await cache.match(url, { ignoreVary: true })) continue;
      try {
        const res = await fetch(url);
        if (res.ok) await cache.put(url, res);
      } catch { return; } // offline: try again next start
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  // the trailer page and the relic editor (trailer/, editor/, added by the Pages workflow) are not part of the
  // game: never cached, and their pages must never be stored as the game's offline index.html
  // (also without the closing slash: GitHub Pages redirects that to the page, which must not be stored either)
  const path = req.url.slice(scope.length).split(/[?#]/)[0];
  if (/^(trailer|editor)(\/|$)/.test(path)) return;
  if (req.mode === 'navigate') e.respondWith(page(req));
  else if (req.url.includes('/audio/music/')) e.respondWith(music(req));
  else e.respondWith(asset(req));
});
