/* 電波が切れても開けるように、アプリの部品を iPad の中に置いておく。
   部品を直したら VERSION の数字を上げる（古い控えが入れ替わる）。 */
var VERSION = 'salon-regi-v13';
var FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/db.js', 'js/kaikeio.js', 'js/square.js', 'js/app.js', 'js/register.js',
  'js/booking.js', 'js/sales.js', 'js/closing.js', 'js/settings.js',
  'js/firebase-config.js', 'js/sync.js', 'js/cloud.js',
  'icons/icon-180.png', 'icons/icon-512.png', 'icons/logo-wide.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* つながるときは新しい部品を取りに行き、だめなら控えを使う */
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var own = new URL(e.request.url).origin === location.origin;
  // 連携の部品（Firebase）も控えておき、電波が無いときに開けるようにする
  var firebaseLib = e.request.url.indexOf('https://www.gstatic.com/firebasejs/') === 0;
  e.respondWith(
    // 自分の部品は、ブラウザの古い控えを使わずサーバーに確かめる（直した版がすぐ届くように）
    (own ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request)).then(function (res) {
      if (res && res.ok && (own || firebaseLib)) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
    })
  );
});
