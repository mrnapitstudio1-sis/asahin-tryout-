const CACHE_NAME = "asahin-shell-v10";

const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./tentang.html",
  "./privacy-policy.html"
];

// 1. INSTALL: Simpan kerangka antarmuka aplikasi versi terbaru ke cache
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const freshRequests = STATIC_ASSETS.map(
        (asset) => new Request(asset, { cache: "reload" })
      );
      return cache.addAll(freshRequests);
    })
  );
});

// 2. ACTIVATE: Hapus cache versi lama saat ada pembaruan
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// 3. FETCH: Tangani permintaan jaringan (Network-First) dan fallback offline
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Abaikan request non-GET (seperti POST ke Google Apps Script) dan domain Google Script
  if (
    req.method !== "GET" ||
    url.hostname.includes("script.google.com") ||
    url.hostname.includes("script.googleusercontent.com")
  ) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        // Simpan salinan respons terbaru ke cache jika valid
        if (networkResponse && networkResponse.status === 200 && url.origin === self.location.origin) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        // Saat offline, ambil dari cache
        return caches.match(req).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (req.mode === "navigate") {
            return caches.match("./index.html");
          }
        });
      })
  );
});
