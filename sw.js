/* Opens at once from the phone, also without a connection. A new version (another NAME) is fetched whole in the background and then takes over. Data calls are never cached here. */
const NAME = 'dootang-beta-0.0.12-c5cfa4';
const SHELL = ['./', 'styles.css', 'engine.js', 'lib.js', 'motion.js', 'app.js', 'folio.js', 'work.js', 'settings.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'fonts/anuphan-latin.woff2', 'fonts/anuphan-thai.woff2', 'logos/aapl.png', 'logos/googl.png', 'logos/kkp.png', 'logos/nvda.png', 'logos/tsla.png'];
/* Written by backend/build.js: what each file must be. During an update a cache on the way can still give out an old one; mixed with new ones it would stay until the next version. */
const SUM = {"./":"a95360d12fa2","styles.css":"e09905ceab0b","engine.js":"151486a9618f","lib.js":"e5cb5231f25c","motion.js":"a598fd9c2083","app.js":"467777ab15be","folio.js":"25b9762d8d4a","work.js":"d4f36c2305d8","settings.js":"dbf8d030a73f","manifest.webmanifest":"0450033e57f7","icon.svg":"41d29dd544b2","icon-180.png":"2637bba3081c","fonts/anuphan-latin.woff2":"ebfb9e9984ac","fonts/anuphan-thai.woff2":"696623324309","logos/aapl.png":"eb7f4b32c3d7","logos/googl.png":"07e659b8dad5","logos/kkp.png":"5c0218ed7012","logos/nvda.png":"24c21375cca3","logos/tsla.png":"1ee08c779f73"};
const sum = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 6).map((x) => x.toString(16).padStart(2, '0')).join('');
/** Nothing is stored before all of it is there and right. Until then the version before stays, and the phone tries again by itself. */
const load = async (u) => { const r = await fetch(new Request(u, { cache: 'reload' })); if (!r.ok || await sum(await r.clone().arrayBuffer()) !== SUM[u]) throw new Error('not the new ' + u); return [u, r]; };
self.addEventListener('install', (e) => { e.waitUntil(Promise.all(SHELL.map(load)).then((l) => caches.open(NAME).then((c) => Promise.all(l.map(([u, r]) => c.put(u, r))))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('dootang-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
