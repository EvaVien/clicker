// Офлайн-оболочка игры. HTML берём из сети (чтобы видеть новые версии),
// хешированные файлы — из кэша (они неизменяемые). Игра полностью клиентская:
// после первого захода сеть ей не нужна.
const VERSION = 'ashen-v2';
const SHELL = VERSION + '-shell';
const ASSETS = VERSION + '-assets';
const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];
const ASSET_LIMIT = 120;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      // Один недоступный файл не должен ломать установку
      await Promise.allSettled(PRECACHE.map((url) => cache.add(url)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== SHELL && key !== ASSETS).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  const extra = keys.length - ASSET_LIMIT;
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Переход по адресу: сначала сеть, при её отсутствии — сохранённая оболочка
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const shell = await caches.open(SHELL);
        try {
          const fresh = await fetch(request);
          if (fresh.ok) await shell.put('/index.html', fresh.clone());
          return fresh;
        } catch {
          const cached = (await shell.match('/index.html')) || (await shell.match('/'));
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  // Хешированные файлы сборки (/assets/…) неизменяемы: сначала кэш
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const assets = await caches.open(ASSETS);
        const hit = await assets.match(request);
        if (hit) return hit;
        try {
          const fresh = await fetch(request);
          if (fresh.ok && fresh.type === 'basic') {
            await assets.put(request, fresh.clone());
            await trim(assets);
          }
          return fresh;
        } catch {
          return Response.error();
        }
      })()
    );
    return;
  }

  // Остальное (манифест, иконки, og.png) может меняться: сначала сеть, кэш только при её отсутствии
  event.respondWith(
    (async () => {
      const shell = await caches.open(SHELL);
      try {
        const fresh = await fetch(request);
        if (fresh.ok && fresh.type === 'basic') await shell.put(request, fresh.clone());
        return fresh;
      } catch {
        return (await shell.match(request)) || Response.error();
      }
    })()
  );
});