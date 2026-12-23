/* Service worker — Meus Treinos. Cache-first: o app abre e funciona sem internet.
   A lista abaixo é gerada por `npm run stamp` (scripts/stamp-sw.mjs). */
const VERSION = 'f96eaafa85';
const CACHE = 'treinos-' + VERSION;
const PRECACHE = [/*PRECACHE_START*/'./', './css/app.css', './icons/apple-touch-icon.png', './icons/exercicios/abdominal-curto-solo-mini.webp', './icons/exercicios/abdominal-curto-solo.webp', './icons/exercicios/abdominal-infra-solo-mini.webp', './icons/exercicios/abdominal-infra-solo.webp', './icons/exercicios/afundo-smith-mini.webp', './icons/exercicios/afundo-smith.webp', './icons/exercicios/afundo-step-pe-da-frente-mini.webp', './icons/exercicios/afundo-step-pe-da-frente.webp', './icons/exercicios/agachamento-hack-mini.webp', './icons/exercicios/agachamento-hack.webp', './icons/exercicios/agachamento-smith-mini.webp', './icons/exercicios/agachamento-smith.webp', './icons/exercicios/agachamento-sumo-step-mini.webp', './icons/exercicios/agachamento-sumo-step.webp', './icons/exercicios/cadeira-abdutora-mini.webp', './icons/exercicios/cadeira-abdutora.webp', './icons/exercicios/cadeira-adutora-mini.webp', './icons/exercicios/cadeira-adutora.webp', './icons/exercicios/cadeira-extensora-mini.webp', './icons/exercicios/cadeira-extensora.webp', './icons/exercicios/desenvolvimento-maquina-mini.webp', './icons/exercicios/desenvolvimento-maquina.webp', './icons/exercicios/elevacao-frontal-barra-mini.webp', './icons/exercicios/elevacao-frontal-barra.webp', './icons/exercicios/elevacao-lateral-halteres-mini.webp', './icons/exercicios/elevacao-lateral-halteres.webp', './icons/exercicios/elevacao-pelvica-barra-mini.webp', './icons/exercicios/elevacao-pelvica-barra.webp', './icons/exercicios/esteira-mini.webp', './icons/exercicios/esteira.webp', './icons/exercicios/extensao-quadril-polia-mini.webp', './icons/exercicios/extensao-quadril-polia.webp', './icons/exercicios/face-pull-corda-mini.webp', './icons/exercicios/face-pull-corda.webp', './icons/exercicios/flexora-deitada-mini.webp', './icons/exercicios/flexora-deitada.webp', './icons/exercicios/flexora-em-pe-unilateral-mini.webp', './icons/exercicios/flexora-em-pe-unilateral.webp', './icons/exercicios/gluteo-quatro-apoios-mini.webp', './icons/exercicios/gluteo-quatro-apoios.webp', './icons/exercicios/leg-press-45-mini.webp', './icons/exercicios/leg-press-45.webp', './icons/exercicios/leg-press-horizontal-mini.webp', './icons/exercicios/leg-press-horizontal.webp', './icons/exercicios/prancha-abdominal-mini.webp', './icons/exercicios/prancha-abdominal.webp', './icons/exercicios/puxada-fechada-supinada-mini.webp', './icons/exercicios/puxada-fechada-supinada.webp', './icons/exercicios/remada-alta-polia-mini.webp', './icons/exercicios/remada-alta-polia.webp', './icons/exercicios/rosca-direta-barra-w-mini.webp', './icons/exercicios/rosca-direta-barra-w.webp', './icons/exercicios/serrote-na-maquina-mini.webp', './icons/exercicios/serrote-na-maquina.webp', './icons/exercicios/simulador-de-escada-mini.webp', './icons/exercicios/simulador-de-escada.webp', './icons/exercicios/supino-inclinado-articulado-mini.webp', './icons/exercicios/supino-inclinado-articulado.webp', './icons/exercicios/supino-reto-barra-mini.webp', './icons/exercicios/supino-reto-barra.webp', './icons/exercicios/triceps-corda-polia-mini.webp', './icons/exercicios/triceps-corda-polia.webp', './icons/exercicios/triceps-frances-unilateral-halter-mini.webp', './icons/exercicios/triceps-frances-unilateral-halter.webp', './icons/exercicios/voador-invertido-mini.webp', './icons/exercicios/voador-invertido.webp', './icons/exercicios/voador-peitoral-mini.webp', './icons/exercicios/voador-peitoral.webp', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/icon.svg', './index.html', './js/alternatives.js', './js/app.js', './js/auth.js', './js/biset.js', './js/charts.js', './js/config.js', './js/data/legacy-map.js', './js/data/seed.js', './js/data/taxonomy.js', './js/data/wellbeing.js', './js/db.js', './js/edit.js', './js/figure/arts.js', './js/figure/arts2.js', './js/figure/arts3.js', './js/figure/arts4.js', './js/figure/images.js', './js/figure/kit.js', './js/figure/rig.js', './js/figure/scene.js', './js/importer.js', './js/legacy.js', './js/main.js', './js/progression.js', './js/records.js', './js/search.js', './js/session.js', './js/stats.js', './js/store.js', './js/sync/engine.js', './js/sync/mappers.js', './js/sync/uuid.js', './js/ui.js', './js/util.js', './js/vendor/supabase.js', './js/views/activities.js', './js/views/calendar.js', './js/views/common.js', './js/views/evolution.js', './js/views/exercises.js', './js/views/finder.js', './js/views/home.js', './js/views/login.js', './js/views/profile.js', './js/views/session.js', './js/views/suggestion.js', './js/views/wellbeing.js', './js/views/workouts.js', './js/visual.js', './manifest.webmanifest'/*PRECACHE_END*/];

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
