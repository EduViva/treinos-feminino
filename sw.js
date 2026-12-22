/* Service worker — Meus Treinos. Cache-first: o app abre e funciona sem internet.
   A lista abaixo é gerada por `npm run stamp` (scripts/stamp-sw.mjs). */
const VERSION = '1c640feb40';
const CACHE = 'treinos-' + VERSION;
const PRECACHE = [/*PRECACHE_START*/'./', './css/app.css', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/icon.svg', './index.html', './js/alternatives.js', './js/app.js', './js/auth.js', './js/biset.js', './js/charts.js', './js/config.js', './js/data/legacy-map.js', './js/data/seed.js', './js/data/taxonomy.js', './js/data/wellbeing.js', './js/db.js', './js/edit.js', './js/figure/arts.js', './js/figure/arts2.js', './js/figure/arts3.js', './js/figure/arts4.js', './js/figure/kit.js', './js/figure/rig.js', './js/figure/scene.js', './js/importer.js', './js/legacy.js', './js/main.js', './js/progression.js', './js/records.js', './js/search.js', './js/session.js', './js/stats.js', './js/store.js', './js/sync/engine.js', './js/sync/mappers.js', './js/sync/uuid.js', './js/ui.js', './js/util.js', './js/vendor/supabase.js', './js/views/activities.js', './js/views/calendar.js', './js/views/common.js', './js/views/evolution.js', './js/views/exercises.js', './js/views/finder.js', './js/views/home.js', './js/views/login.js', './js/views/profile.js', './js/views/session.js', './js/views/suggestion.js', './js/views/wellbeing.js', './js/views/workouts.js', './js/visual.js', './manifest.webmanifest'/*PRECACHE_END*/];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('treinos-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // nada de terceiros
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      const shell = await cache.match(new URL('index.html', self.registration.scope).href);
      if (shell) return shell;
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') { const shell = await cache.match(new URL('index.html', self.registration.scope).href); if (shell) return shell; }
      return new Response('Sem conexão.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
