const CACHE_NAME = "asahin-shell-v7";
const CACHE_PREFIX = "asahin-";

// Aset inti yang disiapkan saat instalasi (tambahkan "./privacy-policy.html" atau ikon jika tersedia)
const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./tentang.html"
];

// File yang wajib selalu mengambil versi terbaru dari server terlebih dahulu
const NETWORK_FIRST_FILES = new Set([
  "index.html",
  "app.js",
  "style.css",
  "tentang.html",
  "privacy-policy.html"
]);

// ==========================================
// 1. INSTALL — Pre-cache versi terbaru (lewati HTTP cache browser)
// ==========================================
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL_ASSETS.map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, { cache: "no-cache" });
            if (response && response.ok && !response.redirected) {
              await cache.put(assetUrl, response);
            }
          } catch (err) {
            console.warn("[SW] Gagal pre-cache aset:", assetUrl, err);
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

// ==========================================
// 2. ACTIVATE — Hapus cache ASAHIN lama (v3 ke bawah) & ambil alih tab aktif
// ==========================================
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
            .map((oldName) => caches.delete(oldName))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ==========================================
// 3. FETCH — Network-first untuk shell utama, stale-while-revalidate untuk aset statis
// ==========================================
self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Abaikan request non-GET (POST ke GAS API, dll.) dan kasus internal browser
  if (request.method !== "GET") return;
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }

  // Abaikan protokol non-HTTP/HTTPS (mis. chrome-extension://)
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Lewati sepenuhnya request ke Google Apps Script dan domain eksternal
  if (
    url.origin !== self.location.origin ||
    url.hostname.includes("script.google.com") ||
    url.hostname.includes("script.googleusercontent.com")
  ) {
    return;
  }

  const fileName = (url.pathname.split("/").pop() || "index.html").toLowerCase();
  const isNetworkFirst =
    request.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    NETWORK_FIRST_FILES.has(fileName);

  if (isNetworkFirst) {
    event.respondWith(networkFirst(request, url));
  } else {
    event.respondWith(staleWhileRevalidate(event, request, url));
  }
});

async function networkFirst(request, url) {
  const cache = await caches.open(CACHE_NAME);
  const cacheKey = url.origin + url.pathname;

  try {
    // Revalidasi langsung ke server agar file terbaru tidak tersangkut HTTP cache
    const freshResponse = await fetch(request.url, { cache: "no-cache" });
    if (
      freshResponse &&
      freshResponse.ok &&
      freshResponse.type === "basic" &&
      !freshResponse.redirected
    ) {
      await cache.put(cacheKey, freshResponse.clone());
    }
    return freshResponse;
  } catch (err) {
    // Offline fallback: cocokkan tanpa memperhatikan query string (mis. ?tab=register)
    const cachedExact = await cache.match(cacheKey, { ignoreSearch: true });
    if (cachedExact) return cachedExact;

    if (request.mode === "navigate") {
      const fallbackIndex = await cache.match("./index.html", { ignoreSearch: true });
      if (fallbackIndex) return fallbackIndex;
    }

    return new Response("Koneksi terputus dan halaman belum tersedia di cache offline.", {
      status: 503,
      statusText: "Service Unavailable",
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

async function staleWhileRevalidate(event, request, url) {
  const cache = await caches.open(CACHE_NAME);
  const cacheKey = url.origin + url.pathname;
  const cachedResponse = await cache.match(cacheKey);

  const networkUpdate = fetch(request.url)
    .then((networkResponse) => {
      if (
        networkResponse &&
        networkResponse.ok &&
        networkResponse.type === "basic" &&
        !networkResponse.redirected
      ) {
        return cache.put(cacheKey, networkResponse.clone()).then(() => networkResponse);
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cachedResponse) {
    event.waitUntil(networkUpdate);
    return cachedResponse;
  }

  const fresh = await networkUpdate;
  return fresh || new Response("", { status: 504, statusText: "Offline" });
}

// Opsional: dukung pemicu aktivasi instan dari app.js bila diperlukan
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
