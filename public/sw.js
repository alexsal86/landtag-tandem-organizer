// Unified Service Worker: Push Notifications + Cross-Origin Isolation
// Only public application assets enter Cache Storage. Notes and tokens never do.
try { importScripts('/quick-notes-shell.js'); } catch { /* Vite development has no build manifest. */ }
const SHELL = self.QUICK_NOTES_SHELL;
const CACHE_PREFIX = 'quick-notes-shell-';
const CACHE_NAME = CACHE_PREFIX + (SHELL?.version || 'dev');
async function shellFetch(request) {
  const url = new URL(request.url);
  const isAsset = request.method === 'GET' && url.pathname.startsWith('/assets/') && /\.(js|css|woff2?|png|svg|ico)$/.test(url.pathname);
  if (SHELL && isAsset) {
    const cached = await caches.match(request, { cacheName: CACHE_NAME });
    if (cached) return cached;
  }
  try {
    const response = await fetch(request);
    if (SHELL && isAsset && response.ok && response.type === 'basic') {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    if (SHELL && request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
      const cached = await caches.match('/index.html', { cacheName: CACHE_NAME });
      if (cached) return cached;
    }
    throw error;
  }
}

// ── COI Configuration ──
let coepCredentialless = false;

// Install event
self.addEventListener('install', (event) => {
  console.log('Service Worker installing');
  event.waitUntil((SHELL ? caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL.assets)) : Promise.resolve()).then(() => self.skipWaiting()));
});

// Activate event
self.addEventListener('activate', (event) => {
  console.log('Service Worker activating');
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

// Message handler (COI deregister + credentialless toggle)
self.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.type === 'deregister') {
    self.registration.unregister().then(() => self.clients.matchAll()).then((clients) => {
      clients.forEach((c) => c.navigate(c.url));
    });
  } else if (e.data.type === 'coepCredentialless') {
    coepCredentialless = e.data.value;
  }
});

// ── Fetch handler: COI header injection ──
self.addEventListener('fetch', function (e) {
  const r = e.request;
  if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return;

  // Skip Vite dev requests
  const url = new URL(r.url);
  const isViteDevRequest =
    url.pathname.includes('node_modules/.vite/') ||
    url.pathname.includes('/@vite/') ||
    url.pathname.includes('/@react-refresh') ||
    url.pathname.startsWith('/src/') ||
    url.searchParams.has('t');
  if (isViteDevRequest) return;

  // Skip cross-origin requests — let browser handle CORS natively
  if (url.origin !== self.location.origin) return;

  // Determine if we should add COOP/COEP headers
  const secFetchDest = r.headers.get('Sec-Fetch-Dest');
  const secFetchSite = r.headers.get('Sec-Fetch-Site');

  const isIframeNavigation = secFetchDest === 'iframe' || secFetchDest === 'frame';
  const isTopLevelUserNav = r.mode === 'navigate'
    && secFetchDest === 'document'
    && secFetchSite === 'none';
  const skipIsolation = isIframeNavigation || !isTopLevelUserNav;

  const s = coepCredentialless && r.mode === 'no-cors'
    ? new Request(r, { credentials: 'omit' })
    : r;

  e.respondWith(
    shellFetch(s).then(function (response) {
      if (response.status === 0) return response;

      const headers = new Headers(response.headers);

      if (!skipIsolation) {
        headers.set('Cross-Origin-Embedder-Policy',
          coepCredentialless ? 'credentialless' : 'require-corp');
        if (!coepCredentialless) {
          headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        }
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      }

      const noBody = [101, 204, 205, 304].includes(response.status);
      return new Response(noBody ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: headers,
      });
    }).catch(function (err) {
      console.error('[SW] fetch error:', err);
      return Response.error();
    })
  );
});

// ── Push notification handler ──
// Eine geöffnete App ist kein Grund, den Systemhinweis zu unterdrücken. Der
// Service Worker fragt die offenen Fenster, ob die Meldung tatsächlich als Toast
// übernommen oder persönlich bewusst zurückgehalten wurde. Nur dann bleibt der
// Push aus; sonst zeigt er den Hinweis, damit nichts verloren geht. Ein bereits
// gezeigter Systemhinweis verhindert danach den doppelten Toast.
const PUSH_HANDOVER_ANSWER_TIMEOUT_MS = 1200;

const pushHandoverPayload = (data, payloadData) => ({
  title: data.title || '',
  body: data.body || data.message || '',
  priority: data.priority || null,
  data: payloadData || {},
});

function askOpenClients(clients, payload) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (handled) => {
      if (settled) return;
      settled = true;
      resolve(handled);
    };
    const timer = setTimeout(() => finish(false), PUSH_HANDOVER_ANSWER_TIMEOUT_MS);

    clients.forEach((client) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => {
        const outcome = event.data && event.data.outcome;
        // privacy-hold: Der Tab ist im Präsentationsschutz; der Systemhinweis
        // mit vollem Inhalt unterbleibt.
        if (outcome === 'taken-over' || outcome === 'muted' || outcome === 'push-shown' || outcome === 'privacy-hold') {
          clearTimeout(timer);
          finish(true);
        }
      };
      try {
        client.postMessage({ type: 'PUSH_HANDOVER_QUERY', payload }, [channel.port2]);
      } catch (error) {
        // Kanal nicht verfügbar: nach dem Zeitlimit gilt der Standardweg.
      }
    });
  });
}

self.addEventListener('push', (event) => {
  console.log('Push received:', event);

  event.waitUntil((async () => {
    let data = {};
    try {
      if (event.data) data = event.data.json() || {};
    } catch (error) {
      console.error('Error parsing push data:', error);
    }

    const payloadData = data.data && typeof data.data === 'object' ? data.data : {};
    const handoverPayload = pushHandoverPayload(data, payloadData);
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const visibleClients = clientList.filter((client) => client.visibilityState === 'visible');

    if (visibleClients.length > 0) {
      const handledInApp = await askOpenClients(visibleClients, handoverPayload);
      if (handledInApp) {
        // Übernommen oder bewusst zurückgehalten: keine zweite Anzeige.
        visibleClients.forEach((client) => {
          client.postMessage({ type: 'PUSH_HANDLED_IN_APP', notification: payloadData });
        });
        return;
      }
      // Die App ist offen, hat die Meldung aber nicht übernommen (etwa wegen
      // einer offenen Zentrale oder eines offenen Arbeitsbereichs): Der
      // Systemhinweis zeigt sie trotzdem.
    }

    // Eine Systembenachrichtigung je Meldung bzw. Vorgang: erneute Zustellungen
    // ersetzen den vorhandenen Hinweis, statt weitere Stapel zu erzeugen.
    const entityId = payloadData.notification_id || payloadData.task_id || payloadData.case_item_id
      || payloadData.decision_id || payloadData.document_id || payloadData.appointment_id
      || payloadData.message_id || payloadData.poll_id || payloadData.request_id;
    const tag = data.tag
      || (entityId ? String(entityId) : [data.type, payloadData.type].filter(Boolean).join(':'))
      || 'notification';

    const options = {
      // Ein leerer Text ist im Modus „Nur Hinweis“ beabsichtigt und darf nicht
      // durch einen Standardtext ersetzt werden.
      body: typeof data.body === 'string' ? data.body : (data.message || 'Sie haben eine neue Benachrichtigung erhalten.'),
      icon: data.icon || '/favicon.ico',
      badge: data.badge || '/favicon.ico',
      data: payloadData,
      tag,
      renotify: false,
      requireInteraction: data.requireInteraction || data.priority === 'urgent' || data.priority === 'high',
      actions: [
        { action: 'view', title: 'Anzeigen' },
        { action: 'dismiss', title: 'Schließen' }
      ]
    };

    await self.registration.showNotification(data.title || 'Neue Benachrichtigung', options);

    // Offene Fenster erfahren vom Systemhinweis und sparen ihren Toast.
    if (visibleClients.length > 0) {
      visibleClients.forEach((client) => {
        client.postMessage({ type: 'PUSH_SHOWN', payload: handoverPayload });
      });
    }
  })());
});

// ── Notification click handler ──
self.addEventListener('notificationclick', (event) => {
  console.log('Notification clicked:', event);

  event.notification.close();

  const action = event.action;
  const data = event.notification.data || {};

  if (action === 'dismiss') return;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.focus();
          client.postMessage({ type: 'NOTIFICATION_CLICKED', data });
          return;
        }
      }

      if (clients.openWindow) {
        let url = self.location.origin;

        if (data.type) {
          switch (data.type) {
            case 'task_created':
            case 'task_due':
              url += '#/tasks';
              break;
            case 'appointment_reminder':
              url += '#/calendar';
              break;
            case 'message_received':
              url += '#/messages';
              break;
            default:
              url += '#/';
          }
        }

        return clients.openWindow(url);
      }
    })
  );
});

// Background sync
self.addEventListener('sync', (event) => {
  console.log('Background sync:', event.tag);

  if (event.tag === 'notification-sync') {
    event.waitUntil(syncNotifications());
  }
});

async function syncNotifications() {
  try {
    console.log('Syncing notifications...');
  } catch (error) {
    console.error('Error syncing notifications:', error);
  }
}
