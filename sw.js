// App-shell cache. Network-first so updates show immediately; Supabase/API calls are never cached.
const CACHE = 'sc-shell-v8';
const SHELL = ['./', './index.html', './styles.css', './icon.svg', './manifest.webmanifest',
  './src/app.js', './src/ui.js', './src/theme.js', './src/config.js', './src/supabase.js', './src/docs.js', './src/jobs.js',
  './src/pdf/analyze.js', './src/pdf/extract.js', './src/pages/auth.js', './src/pages/home.js', './src/pages/library.js',
  './src/pages/document.js', './src/pages/settings.js', './src/pages/tutor.js', './src/ai.js', './src/md.js', './src/speak.js', './src/fsrs.js', './src/study.js', './src/studylogic.js', './src/pages/picker.js', './src/pages/tests.js', './src/pages/cards.js', './src/analytics.js', './src/tracker.js', './src/perfdata.js', './src/pages/performance.js', './src/pages/revision.js', './src/voice.js', './src/plus.js', './src/pages/visual.js', './src/pages/graph.js', './src/pages/viva.js', './src/graphlayout.js', './src/backup.js', './src/backuplogic.js', './src/pages/health.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
});
