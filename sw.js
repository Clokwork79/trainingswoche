// Hält die Hülle der App auf dem Gerät, damit sie ohne Netz startet. Trainingsdaten liegen in IndexedDB. Nur was eine andere App hierher teilt (Datei der Uhr, Antwort der KI), liegt kurz im Speicher „geteilt“, bis boot.js es abholt.
// Bei jeder Änderung an einer Datei die Version hochzählen.
const V = 'tw-24', FILES = ['index.html', 'rad.html', 'style.css', 'config.js', 'figuren.js', 'store.js', 'planer.js', 'uhr.js', 'statistik.js', 'boot.js', 'app.js', 'vendor/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png', 'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlowcondensed-600.woff2', 'fonts/barlowcondensed-700.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('tw-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
async function keep(q) {
  const f = await q.formData(), c = await caches.open('geteilt'); for (const k of await c.keys()) await c.delete(k); let i = 0;
  for (const x of f.getAll('datei')) if (x.size && x.size < 40e6) await c.put(`geteilt/${i++}`, new Response(x, { headers: { 'x-name': encodeURIComponent(x.name) } }));
  const t = f.get('text'); if (t) await c.put('geteilt/text', new Response(t)); return Response.redirect('./?geteilt', 303);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method === 'POST' && u.origin === location.origin && u.pathname.endsWith('/teilen')) { e.respondWith(keep(e.request)); return; }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async c => (e.request.mode === 'navigate' ? await c.match(u.pathname.endsWith('/rad.html') ? 'rad.html' : 'index.html') : await c.match(e.request, { ignoreSearch: true })) || fetch(e.request)));
});
