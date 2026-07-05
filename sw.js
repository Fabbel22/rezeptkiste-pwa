/* Rezeptkiste Service Worker – macht die App offline nutzbar */
const CACHE = "rezeptkiste-v5";
const DATEIEN = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // API-Aufrufe (Anthropic) und fremde Domains gehen immer direkt ins Netz
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request).then(
      (treffer) =>
        treffer ||
        fetch(e.request)
          .then((res) => {
            const kopie = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, kopie));
            return res;
          })
          .catch(() => caches.match("./index.html"))
    )
  );
});
