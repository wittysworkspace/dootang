/* Opens instantly and offline. Fresh files win when the network answers within 4 seconds. Data calls are never cached here. */
const NAME = 'dootang-9';
const SHELL = ['./', 'styles.css', 'lib.js', 'motion.js', 'app.js', 'folio.js', 'work.js', 'settings.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'logos/aapl.png', 'logos/googl.png', 'logos/kkp.png', 'logos/nvda.png', 'logos/tsla.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(NAME).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  const saved = () => caches.match(e.request, { ignoreSearch: !font });
  const net = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(NAME).then((x) => x.put(e.request, c)); } return r; });
  net.catch(() => {}); // a font that is already saved needs no network
  if (font) { e.respondWith(saved().then((r) => r || net)); return; }
  const slow = new Promise((ok) => setTimeout(ok, 4000)).then(saved);
  e.respondWith(Promise.race([net, slow.then((r) => r || net)]).catch(() => saved().then((r) => r || Response.error())));
});
