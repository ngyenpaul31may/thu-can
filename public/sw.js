const root = self.registration.scope;
const prefix = 'thu-can-shell:' + root + ':';
// GitHub Pages stamps each deployment. The suffix also versions local previews.
const version = prefix + '__PAGES_REVISION__-v13';
const shell = ['index.html', 'styles.css', 'app.js', 'storage.js', 'fonts/nunito.woff2'];
const urls = shell.map((file) => new URL(file, root).href);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll(urls.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== version).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const canonical = url.origin + url.pathname;
  const navigation = event.request.mode === 'navigate' && (canonical === root || canonical === urls[0]);
  if (!navigation && !urls.includes(canonical)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    return (await cache.match(navigation ? urls[0] : canonical)) ?? fetch(event.request);
  })());
});
