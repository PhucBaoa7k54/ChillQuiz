const CACHE = 'chill-english-shell-v34';
const SHELL = ['./index.html', './pronunciationService.js', './appEnhancements.js', './lucian-uxui.css', './lucian-uxui.js', './lucian-components.css', './lucian-components.js', './manifest.webmanifest', './apple-touch-icon.png', './favicon-32x32.png', './favicon-16x16.png', './icon-192.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key !== CACHE).map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL('./index.html#home', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const existing = clients.find(client => 'focus' in client);
    if (existing) return existing.navigate(target).then(() => existing.focus());
    return self.clients.openWindow(target);
  }));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    const refresh = fetch(event.request).then(response => {
      if (!response.ok) throw new Error('Page request failed');
      return caches.open(CACHE).then(cache => cache.put('./index.html', response.clone())).then(() => response);
    }).catch(() => null);
    event.waitUntil(refresh.then(() => {}));
    event.respondWith(caches.match('./index.html').then(cached => cached || refresh).then(response =>
      response || new Response('Không có kết nối. Hãy thử mở lại khi có mạng.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      })
    ));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
