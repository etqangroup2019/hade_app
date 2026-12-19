'use strict';

const CACHE_NAME = 'hade-pwa-cache-v1';
const APP_SHELL_URLS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.png',
  './icons/Icon-192.png',
  './icons/Icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_URLS)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

// Cache-first for heavy immutable assets (wasm, fonts, canvaskit, audio, images)
// Network-first (with cache fallback) for HTML / JS / JSON so updates land quickly
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isCanvasKitCdn = url.hostname === 'www.gstatic.com' && url.pathname.includes('flutter-canvaskit');

  if (!isSameOrigin && !isCanvasKitCdn) return;

  // Never cache the service worker script itself
  if (isSameOrigin && (url.pathname.endsWith('/sw.js') || url.pathname.endsWith('/flutter_service_worker.js'))) {
    return;
  }

  const isHeavyStatic =
    isCanvasKitCdn ||
    /\.(wasm|ttf|otf|woff2?|png|svg|ico|mp3|wav|webp|jpg|jpeg)$/i.test(url.pathname);

  if (isHeavyStatic) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // Network-first for app shell / main.dart.js / manifest / json
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// Receive Web Push messages (ready for VAPID push server integration)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'هَدْي',
    body: 'لديك تنبيه جديد',
    tag: 'hade_push',
    url: './',
  };
  if (event.data) {
    try {
      const data = event.data.json();
      payload = Object.assign(payload, data);
    } catch (_) {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/Icon-192.png',
      badge: './icons/Icon-192.png',
      tag: payload.tag || 'hade_push',
      renotify: true,
      dir: 'rtl',
      lang: 'ar',
      data: { url: payload.url || './' },
    })
  );
});

// Focus existing window or open the app when a notification is clicked
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Allow the web page to ask the SW to display notifications directly
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_NOTIFICATION') return;
  event.waitUntil(
    self.registration.showNotification(data.title || 'هَدْي', {
      body: data.body || '',
      icon: './icons/Icon-192.png',
      badge: './icons/Icon-192.png',
      tag: data.tag || 'hade_notif',
      renotify: true,
      dir: 'rtl',
      lang: 'ar',
      data: { url: './' },
    })
  );
});
