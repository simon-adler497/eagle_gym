const CACHE_NAME = 'eagle-gym-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/main.css',
  './js/app.js',
  './js/types.js',
  './js/firebase-config.js',
  './js/store.js',
  './js/utils/calculations.js',
  './js/services/openfoodfacts.js',
  './js/services/gemini.js',
  './js/services/hevyImport.js',
  './js/views/homeView.js',
  './js/views/nutritionView.js',
  './js/views/workoutView.js',
  './js/views/calendarView.js',
  './js/views/healthView.js',
  './js/views/progressView.js',
  './js/views/settingsView.js',
  './js/components/aiCoachDrawer.js',
  './assets/eagle-icon.png',
  './assets/eagle-icon-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
