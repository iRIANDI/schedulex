const CACHE_NAME = "hst-offline-v3";
const PRECACHE_URLS = [
  "/offline.html",
  "/manifest.webmanifest",
  "/globe.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)))
      )
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .catch(() => undefined)
  );
  self.clients.claim();
});

function isCacheableStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/data/") ||
    url.pathname.startsWith("/docs/") ||
    /\.(?:svg|png|jpg|jpeg|webp|ico|woff2?|css|js|json|webmanifest)$/i.test(
      url.pathname
    )
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== self.location.origin) return;

  // Never intercept API routes, Next.js RSC data fetches, router prefetches, or auth callbacks.
  // Intercepting aborted Next.js RSC prefetches was the root cause of TypeError: Failed to convert value to 'Response'.
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/data/") ||
    url.pathname.startsWith("/_next/webpack-hmr") ||
    url.searchParams.has("_rsc") ||
    request.headers.get("RSC") === "1" ||
    request.headers.get("Next-Router-Prefetch") === "1" ||
    request.headers.get("Next-Router-State-Tree") !== null
  ) {
    return;
  }

  // Network-first for full document navigations with guaranteed valid Response fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return res;
        })
        .catch(async () => {
          try {
            const exact = await caches.match(request);
            if (exact) return exact;
            const offline = await caches.match("/offline.html");
            if (offline) return offline;
          } catch {
            // Fall through to synthetic Response below
          }
          return new Response(
            "<!doctype html><html><body style='font-family:system-ui;padding:2rem;background:#0a0b10;color:#f8fafc'><h2>Offline</h2><p>Koneksi terputus. Muat ulang saat internet kembali aktif.</p></body></html>",
            {
              status: 503,
              statusText: "Service Unavailable",
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          );
        })
    );
    return;
  }

  // Only apply stale-while-revalidate to static assets; let dynamic requests go straight to network
  if (!isCacheableStaticAsset(url)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return res;
        })
        .catch(
          () =>
            cached ||
            new Response("", {
              status: 504,
              statusText: "Offline Asset Unavailable",
            })
        );

      return cached || networkFetch;
    })
  );
});
