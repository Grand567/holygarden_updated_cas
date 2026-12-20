const CACHE_NAME = 'holy-emis-cache-v19';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/login.html',
  '/admin.html',
  '/accountant.html',
  '/parent.html',
  '/manifest.json',
  '/cinematic-splash.css',
  '/teacher-mobile.css',
  '/teacher-desktop.css',
  '/parent-mobile.css',
  '/parent-desktop.css',
  '/admin-desktop.css',
  '/admin-mobile.css',
  '/accountant-mobile.css',
  '/accountant-desktop.css',
  '/shared.js',
  '/config.js',
  '/supabase.js',
  '/brand-injector.js',
  '/accounts-engine.js',
  '/notification-hub.js',
  '/app-core.js',
  '/app-views.js',
  '/admin-app.js',
  '/accountant-app.js',
  '/parent-app.js',
  '/ai-report.js',
  '/cas-config.js',
  '/nepali-calendar.js',
  '/portfolio-core.js',
  '/subject-cas-evaluator.js',
  '/switch-mode-patch.js',
  '/native-bridge.js',
  '/eduscore/index.html',
  '/exam-portal/index.html',
  '/libs/supabase.umd.js',
  '/libs/lucide.min.js',
  '/libs/xlsx.full.min.js',
  '/nepali.datepicker.v3.0.0.min.css',
  '/nepali.datepicker.v3.0.0.min.js'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return Promise.allSettled(
        ASSETS_TO_CACHE.map(url => cache.add(url).catch(err => console.warn('SW cache add skipped:', url, err)))
      );
    })
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  // Only intercept GET requests
  if (event.request.method !== 'GET') return;
  
  const url = new URL(event.request.url);
  
  // Do not cache or intercept API, Supabase, external CDN, or build-version probe calls
  if (url.hostname.includes('supabase.co') || url.hostname.includes('googleapis.com') || url.pathname.endsWith('/build.json')) {
    return;
  }
  
  // Network-First for HTML, JS, CSS, and same-origin assets so updates apply immediately
  if (event.request.mode === 'navigate' || event.request.destination === 'document' || url.pathname.endsWith('.html') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css') || url.pathname === '/') {
    event.respondWith(
      fetch(event.request)
        .then(fetchResponse => {
          if (fetchResponse && fetchResponse.status === 200) {
            const copy = fetchResponse.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return fetchResponse;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }).then(cached => {
          if (cached) return cached;
          if (event.request.mode === 'navigate') {
            return caches.match('/login.html', { ignoreSearch: true }).then(r => r || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }));
          }
          return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        }))
    );
    return;
  }

  // Stale-While-Revalidate for images, fonts, and static media
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cachedResponse => {
      const fetchPromise = fetch(event.request).then(networkResponse => {
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseClone));
        }
        return networkResponse;
      }).catch(err => {
        // Offline network error handled gracefully
        return cachedResponse;
      });

      return cachedResponse || fetchPromise;
    })
  );
});

// ============================================================
// MOBILE STATUS BAR NOTIFICATION INTERACTION
// ============================================================
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      // 1. If an existing window is open, focus it and post a message
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'NOTIFICATION_ACTION_CLICK',
            data: notifData
          });
          return;
        }
      }
      // 2. Otherwise open a new window to the destination
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('push', event => {
  if (!event.data) return;
  try {
    const payload = event.data.json();
    const title = payload.title || 'Holy Garden School';
    const options = {
      body: payload.body || '',
      icon: payload.icon || '512.png',
      badge: payload.badge || '96.png',
      vibrate: [200, 100, 200],
      tag: payload.tag || 'push-' + Date.now(),
      data: payload.data || {}
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {
    console.warn('[SW Push] Failed to parse push notification payload:', err);
  }
});