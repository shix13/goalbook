// Cache only the public planner bundle. Never intercept Firebase, Drive or user media.
const scope = self.registration.scope;
const cacheName = "goalbook-ui-" + VERSION;
const assets = new Set(FILES.map(path => new URL(path,scope).href));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...assets].map(url => new Request(url,{cache:"reload"})))));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("goalbook-ui-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";
  const path = url.href === scope ? scope+"index.html" : url.href;
  if (!assets.has(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const local = await cache.match(path);
    if (request.mode === "navigate" || request.cache === "reload") {
      try {
        const fresh = await fetch(request);
        if (fresh.ok) return fresh;
      } catch { /* offline */ }
    }
    if (url.href !== request.url && url.href !== scope && !request.url.endsWith("?v=" + FILE_HASHES[url.href.slice(scope.length)])) {
      try { return await fetch(request); } catch { /* offline */ }
    }
    return local || fetch(request);
  })());
});
