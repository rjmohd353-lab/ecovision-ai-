const CACHE_NAME = "ecovision-v3-static-v1";

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/manifest.json"
];

/* =========================================================
   INSTALL
   Cache only static app-shell files
   ========================================================= */

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(STATIC_ASSETS);
      })
      .then(() => {
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error(
          "EcoVision service worker install failed:",
          error
        );
      })
  );
});

/* =========================================================
   ACTIVATE
   Remove old cache versions
   ========================================================= */

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_NAME) {
              return caches.delete(cacheName);
            }

            return Promise.resolve();
          })
        );
      })
      .then(() => {
        return self.clients.claim();
      })
  );
});

/* =========================================================
   FETCH
   IMPORTANT:
   - AI API requests are NEVER cached
   - GET static assets use network-first with cache fallback
   ========================================================= */

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  /* Never interfere with AI/backend endpoints */

  if (
    url.pathname.startsWith("/analyze") ||
    url.pathname.startsWith("/verify-disposal") ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  /* Ignore requests from another origin */

  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.ok
        ) {
          const responseClone =
            networkResponse.clone();

          caches
            .open(CACHE_NAME)
            .then((cache) => {
              cache.put(
                request,
                responseClone
              );
            });
        }

        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse =
          await caches.match(request);

        if (cachedResponse) {
          return cachedResponse;
        }

        /*
          If user is trying to open a page while offline,
          fall back to cached index.html.
        */

        if (
          request.mode === "navigate"
        ) {
          return caches.match(
            "/index.html"
          );
        }

        return new Response(
          "EcoVision is offline and this resource is not available.",
          {
            status: 503,
            statusText: "Offline",
            headers: {
              "Content-Type":
                "text/plain; charset=utf-8"
            }
          }
        );
      })
  );
});