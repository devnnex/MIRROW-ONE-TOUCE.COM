const CACHE = "mirrow-" + SW_VERSION;
const ASSETS = SW_FILES;
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("mirrow-") && k !== CACHE)
    .map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin || request.method !== "GET") return;
  const page = ["/", "/app", "/pago", "/acceso"].includes(url.pathname);
  if (!page && !ASSETS.includes(url.pathname)) return;
  const path = page ? "/index.html" : url.pathname;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(path)).then(hit => hit || fetch(request)));
});
