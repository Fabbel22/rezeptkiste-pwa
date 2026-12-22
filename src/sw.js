/* Rezeptkiste Service Worker – macht die App offline nutzbar
 *
 * Vorlage: Diese Datei liegt in src/. "npm run build" ersetzt __CACHE_VERSION__
 * durch einen Hash über alle ausgelieferten Dateien und schreibt das Ergebnis
 * nach sw.js. Ändert sich irgendetwas an der App, ändert sich damit auch sw.js,
 * der Browser installiert den neuen Service Worker und die App zeigt
 * "Neue Version verfügbar" an.
 */
const CACHE = "rezeptkiste-__CACHE_VERSION__";
const DATEIEN = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png", "./naehrwerte.json", "./schrift/inter-latin.woff2"];

self.addEventListener("install", (e) => {
  // cache: "reload" umgeht den HTTP-Cache, sonst landet evtl. die alte index.html im neuen Cache
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" }))))
  );
  // Kein skipWaiting() hier: der neue Service Worker wartet, bis die App
  // "Neu laden" sendet (oder alle Tabs geschlossen sind).
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("rezeptkiste-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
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
            if (res.ok) {
              const kopie = res.clone();
              caches.open(CACHE).then((c) => c.put(e.request, kopie));
            }
            return res;
          })
          .catch(() => caches.match("./index.html"))
    )
  );
});

// Kochtimer abgelaufen, während das Handy gesperrt oder die App zu war (siehe worker/wecker.mjs).
// Safari entzieht die Erlaubnis, wenn auf eine Push-Nachricht keine Mitteilung folgt, deshalb immer eine zeigen.
// Neuere iPhones zeigen sie selbst und öffnen beim Antippen "navigate", dann laufen diese Funktionen nicht.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json() || {}; } catch (x) {}
  const n = d.notification || e.notification || {};
  e.waitUntil(self.registration.showNotification(n.title || "⏰ Timer fertig", {
    body: n.body || "", lang: "de", tag: "timer-" + (d.id || ""), icon: "./icon-192.png", data: { url: n.navigate || "./" },
    requireInteraction: true, vibrate: [180, 60, 180, 60, 180],
  }));
});

// Antippen führt zum Schritt mit dem Timer. Ist die App schon offen, wird sie nicht neu geladen,
// sondern holt sich das Ziel aus der Ablage (holeTimerZiel in src/wecker.mjs).
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil((async () => {
    const fenster = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!fenster.length) return self.clients.openWindow(url);
    const ablage = await caches.open("timer-ziel");
    await ablage.put("./timer-ziel", new Response(JSON.stringify({ url, zeit: Date.now() })));
    fenster[0].postMessage({ type: "TIMER_ZIEL" });
    return fenster[0].focus();
  })());
});
