const CACHE = "suzi-v41";
const SHELL = ["./", "index.html", "styles.css", "app.js", "config.js", "manifest.webmanifest", "icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // רק קבצי האפליקציה עצמה מהמטמון; נתונים וחישובים תמיד מהרשת
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // פתיחה מיידית מהמטמון, ועדכון ברקע לפעם הבאה
  e.respondWith(
    caches.match(e.request).then(async (exact) => {
      const cached = exact || (url.search ? null : await caches.match(e.request, { ignoreSearch: true }));
      const network = fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      });
      return cached || network;
    })
  );
});
