/**
 * Update-safe Offline Service Worker for Sahay (PWA).
 *
 * Strategy:
 * - HTML, JS, CSS, JSON: Network-First with Cache Fallback (always gets latest Vercel deploy online;
 *   works seamlessly offline once visited).
 * - Local fonts (*.woff2) & icon.svg: Cache-First (immutable static assets).
 * - /api/*, Firebase CDN, Google Auth/APIs: Always Network-Only (never cached).
 */

const CACHE_NAME = "sahay-app-v13";

const CORE_PRECACHE = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/assets/icon.svg",
  "/assets/icon-maskable.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/icon-maskable-192.png",
  "/assets/icon-maskable-512.png",
  "/css/fonts.css",
  "/css/tokens.css",
  "/css/layout.css",
  "/css/keyboard.css",
  "/css/pages.css",
  "/css/themes.css",
  "/fonts/baloo-da-2-bengali-400.woff2",
  "/fonts/baloo-da-2-latin-400.woff2",
  "/fonts/hind-siliguri-bengali-400.woff2",
  "/fonts/hind-siliguri-bengali-600.woff2",
  "/fonts/hind-siliguri-bengali-700.woff2",
  "/fonts/hind-siliguri-latin-400.woff2",
  "/fonts/hind-siliguri-latin-600.woff2",
  "/fonts/hind-siliguri-latin-700.woff2",
  "/fonts/noto-sans-bengali-bengali-400.woff2",
  "/fonts/noto-sans-bengali-latin-400.woff2",
  "/fonts/noto-serif-bengali-bengali-400.woff2",
  "/fonts/noto-serif-bengali-latin-400.woff2",
  "/data/words_bn.json",
  "/data/bigram_bn.json",
  "/data/phrases.json",
  "/js/app.js",
  "/js/adaptive.js",
  "/js/bangla.js",
  "/js/bodymap.js",
  "/js/call_client.js",
  "/js/editor.js",
  "/js/evaluation.js",
  "/js/export_docx.js",
  "/js/export_pdf.js",
  "/js/firebase_sync.js",
  "/js/icons.js",
  "/js/layout.js",
  "/js/logger.js",
  "/js/personal_model.js",
  "/js/phrases.js",
  "/js/predictor.js",
  "/js/scanner.js",
  "/js/storage.js",
  "/js/tts.js",
  "/js/usage.js",
  "/js/ui/render.js",
  "/js/ui/settings_view.js",
  "/js/ui/phrases_view.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Never intercept cross-origin requests, serverless APIs, or Firebase OAuth proxy routes
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/__/")
  ) {
    return;
  }

  // Immutable local fonts & app icons: Cache-First
  if (url.pathname.endsWith(".woff2") || url.pathname.startsWith("/assets/icon")) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // App shell, JS, CSS, JSON: Network-First so new deployments arrive immediately
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate") return caches.match("/index.html");
          return new Response("", { status: 504 });
        })
      )
  );
});
