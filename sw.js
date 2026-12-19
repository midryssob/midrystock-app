// Service worker webové aplikace Midrystock (iPhone).
// - index.html a version.json: vždy nejdřív ze sítě → každé spuštění má nejnovější verzi,
//   bez sítě se použije uložená kopie.
// - ostatní soubory aplikace (knihovna grafu, ikony): z mezipaměti dané verze.
// - Data portfolia (api.github.com) service worker neřeší – jdou vždy přímo na GitHub.
const BUILD = "04126520ea";
const CACHE = "midrystock-" + BUILD;
const SHELL = ["./", "lightweight-charts.js", "manifest.webmanifest", "apple-touch-icon.png", "icon-pwa-192.png", "icon-pwa-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("midrystock-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  const rel = url.pathname.startsWith(scope.pathname) ? url.pathname.slice(scope.pathname.length) : url.pathname;

  if (req.mode === "navigate" || rel === "" || rel === "index.html") {
    e.respondWith(
      fetch(url.origin + scope.pathname, { cache: "no-store" })
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); } return res; })
        .catch(() => caches.match("./", { ignoreSearch: true }))
    );
    return;
  }
  if (rel === "version.json" || rel === "sw.js") return;  // vždy síť (stránka posílá cache: no-store)

  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});

// ---------- upozornění (Web Push) – signály RSI × MA z kontroly v GitHub Actions
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Midrystock", {
    body: d.body || "",
    icon: "icon-pwa-192.png",
    badge: "icon-pwa-192.png",
    tag: d.tag || "midrystock",
    data: { symbol: d.symbol || null, url: d.url || null },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const sym = e.notification.data && e.notification.data.symbol;
  const link = e.notification.data && e.notification.data.url;
  if (link && /^https:\/\//.test(link)) { e.waitUntil(self.clients.openWindow(link)); return; }  // článek / hlášení
  const url = new URL(self.registration.scope);
  if (sym) url.searchParams.set("sym", sym);
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (sym) c.postMessage({ open: sym });
      return c.focus();
    }
    return self.clients.openWindow(url.href);
  }));
});
