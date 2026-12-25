// Saves the app on the phone so it opens with no signal.
// Bump VERSION whenever any app file changes so phones pick up the update.
const VERSION = 'fan-v5';
const SHELL = './';
const ASSETS = [
  './manifest.webmanifest',
  './nebula.jpg',
  './stars.png',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

// iPhone (and Chrome) refuse to open a saved page that arrived through a redirect,
// which is what broke every open after the first. Always store a clean copy.
async function clean(res) {
  if (!res || !res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: 200, statusText: 'OK', headers: res.headers });
}

async function save(cache, url) {
  const res = await fetch(new Request(url, { cache: 'reload' }));
  if (!res.ok) throw new Error('Could not save ' + url);
  await cache.put(url, await clean(res));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await save(cache, SHELL);                                     // the app itself must be saved
    await Promise.allSettled(ASSETS.map((u) => save(cache, u)));  // pictures are best effort
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), ms));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Try the internet briefly (so updates arrive), otherwise open the saved copy.
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const res = await Promise.race([fetch(req), timeout(3000)]);
        if (res.ok && !res.redirected && res.type === 'basic') {
          cache.put(SHELL, res.clone()).catch(() => {});
          return res;
        }
      } catch (e) { /* offline or slow: use the saved copy */ }
      const saved = await cache.match(SHELL);
      if (saved) return clean(saved);
      return fetch(req);
    })());
    return;
  }

  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
