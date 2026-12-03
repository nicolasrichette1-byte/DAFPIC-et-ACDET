/* Service worker minimal — permet l'installation comme application (bureau / écran d'accueil).
   Stratégie « réseau d'abord » : la page affichée est toujours la plus récente ;
   la copie en cache ne sert qu'en cas de coupure internet. */
var CACHE = "dafpic-v3-5";

self.addEventListener("install", function () { self.skipWaiting(); });

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url;
  try { url = new URL(e.request.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(function (r) {
      try {
        var c = r.clone();
        caches.open(CACHE).then(function (cache) { cache.put(e.request, c); });
      } catch (err) {}
      return r;
    }).catch(function () {
      return caches.match(e.request).then(function (m) { return m || caches.match("./"); });
    })
  );
});
