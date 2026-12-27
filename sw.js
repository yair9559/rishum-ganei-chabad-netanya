// Service worker לאפליקציית ההורים בלבד.
// שומר במטמון רק את שלד העמוד והלוגואים — לעולם לא נתונים אישיים,
// לא תשובות מהשרת ולא בקשות POST. הרשת קודמת למטמון, כדי שעדכוני
// האתר ומצב פתיחה/סגירה של הרישום יגיעו מיד.
var CACHE = 'parents-shell-v11';
var SHELL = [
  'index.html',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'logo-main.jpeg',
  'logo-secondary.jpg',
  'hero-boy.jpg',
  'hero-girl.jpg',
  'hero-boat.jpg',
  'hero-lego.jpg',
  'rebbe.jpg',
  'step-boy.jpg',
  'step-girl.jpg',
  'step-boat.jpg',
  'step-lego.jpg'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  // רק בקשות GET מאותו מקור, ורק קבצי שלד מוכרים. כל השאר — רשת בלבד, בלי מטמון.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  var file = url.pathname.split('/').pop() || 'index.html';
  if (SHELL.indexOf(file) === -1) return;
  e.respondWith(
    fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request);
    })
  );
});
