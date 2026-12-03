/* YoshiSketch · Service Worker
   - Precarga la app (HTML, manifest, íconos) y las librerías externas para funcionar sin conexión.
   - Navegación: copia instalada primero (offline total) y actualización en segundo plano.
   - Recursos: caché primero y actualización en segundo plano (stale-while-revalidate). */
const VERSION = 'yoshisketch-v12';
const APP_MARKER = '<meta name="application-name" content="YoshiSketch">';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];
const EXTERNAL = [
  'https://cdn.tailwindcss.com/',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Playfair+Display:ital,wght@0,600;0,700;1,600&display=swap'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE);
    // Externos sin CORS: se guardan como respuestas opacas (válidas para <script>/<link>)
    await Promise.all(EXTERNAL.map(async (url) => {
      try { await cache.put(url, await fetch(new Request(url, { mode: 'no-cors' }))); } catch (e) {}
    }));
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

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Páginas: la app instalada abre SIEMPRE su copia guardada (funciona aunque el servidor ya no exista)
  // y en segundo plano se actualiza, solo si el servidor entrega de verdad YoshiSketch.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./index.html')) || (await cache.match('./'));
      const update = fetch(req).then(async (res) => {
        if (res && res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
          const html = await res.clone().text();
          if (html.includes(APP_MARKER)) {
            await cache.put('./index.html', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
            await cache.put('./', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
            return res;
          }
        }
        return null;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(update);
        return cached;
      }
      return (await update) || Response.error();
    })());
    return;
  }

  // Resto: caché primero + actualización en segundo plano
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => cached);
    return cached || network;
  })());
});
