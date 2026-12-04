const CACHE_NAME = "fazenda-mais-static-v5";
const OFFLINE_URL = "/offline.html";
const OFFLINE_PAGES = new Set([
  "/home/agenda",
  "/home/seguimento/pecuaria-leiteira/leite",
]);
const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/pwa-leaf-v2-192x192.png",
  "/pwa-leaf-v2-512x512.png",
  "/pwa-leaf-v2-maskable-512x512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("fazenda-mais-static-") && key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.kind !== "prepare-offline-page" || !OFFLINE_PAGES.has(event.data.path)) return;
  const path = event.data.path;
  event.waitUntil((async () => {
    try {
      const response = await fetch(path, { credentials: "omit" });
      if (response.ok && !response.redirected && response.headers.get("content-type")?.includes("text/html")) {
        await (await caches.open(CACHE_NAME)).put(path, response);
      }
    } catch { /* Keep the last prepared shell. */ }
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        try {
          // Páginas Next.js mudam a cada publicação; sempre priorize o HTML atual.
          const response = await fetch(request);
          if (response.ok && !response.redirected && OFFLINE_PAGES.has(url.pathname)) {
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          if ((url.pathname === "/login" || url.pathname === "/") && url.searchParams.get("source") === "pwa") {
            return caches.match(OFFLINE_URL);
          }
          const prepared = cached ?? (OFFLINE_PAGES.has(url.pathname) ? await cache.match(url.pathname) : undefined);
          return prepared ?? caches.match(OFFLINE_URL);
        }
      })(),
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    /\.(?:css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname);

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
