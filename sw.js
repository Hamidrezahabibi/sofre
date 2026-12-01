/* کش برنامه برای کار بدون اینترنت. با هر تغییر در فایل‌ها، VERSION را بالا ببرید. */
const VERSION = 'sofre-v1.1.0';
const FILES = [
  './',
  './index.html',
  './core.js',
  './app.js',
  './manifest.webmanifest',
  './fonts/estedad-arabic.woff2',
  './fonts/estedad-latin.woff2',
  './fonts/lalezar-arabic.woff2',
  './fonts/lalezar-latin.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  // هر فایل جدا؛ اگر یکی (مثلاً آیکون) نرسید، بقیه باز هم کش شوند
  e.waitUntil(
    caches.open(VERSION)
      // cache: 'reload' تا نسخه‌ی تازه از سرور گرفته شود، نه از حافظه‌ی موقت مرورگر
      .then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// اول از کش (سریع و بدون اینترنت)، و در پس‌زمینه نسخه‌ی تازه را می‌گیرد
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((hit) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit || (req.mode === 'navigate' ? cache.match('./index.html') : undefined));
        return hit || net;
      })
    )
  );
});
