// dosis service worker (the download from unfunded.ai): shows reminders and keeps the app working offline
const CACHE = 'dosis-app-v3';
const HOME = new URL('./', self.location).pathname;            // the app's own folder
const SHELL = ['./', 'app.css', 'app.js', 'logic.js', 'strip.js', 'local.js', 'info.js', 'talk.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.indexOf('dosis-app-') === 0 && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.indexOf(HOME) !== 0 && url.pathname.indexOf('/fonts/') !== 0) return;   // only the app's own files and its letters
  // Network first, so updates show up right away; the saved copy when offline
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(url.pathname === HOME + 'index.html' ? HOME : e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match(HOME) : Response.error())))
  );
});

self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (_) {}
  e.waitUntil(self.registration.showNotification(data.title || 'Your reminder', {
    body: data.body || 'Open dosis to see it',
    tag: data.tag || 'dosis',
    silent: data.silent === true,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    data: { url: data.url || HOME }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  let target = (e.notification.data && e.notification.data.url) || HOME;
  try { if (new URL(target, self.location).pathname.indexOf(HOME) !== 0) target = HOME; } catch (_) { target = HOME; }   // a reminder only ever opens Dosis itself
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).pathname.indexOf(HOME) !== 0) continue;   // never a page of the website, only Dosis itself
      if ('focus' in c) {
        await c.focus();
        c.postMessage({ type: 'open', url: target });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
