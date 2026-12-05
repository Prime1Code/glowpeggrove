// The /mp/ preview has moved into the game: this worker replaces the preview's worker once, deletes its caches,
// unregisters itself and reloads its pages (which then forward to the game).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const prefix = 'gg-core-' + new URL(self.registration.scope).pathname;
    for (const k of await caches.keys()) if (k.startsWith(prefix)) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
