// Service worker: بيخلي التطبيق يفتح بسرعة ويتثبت. الداتا دايماً من الإنترنت.
const CACHE = "wm-v16";
const SHELL = ["./", "manifest.webmanifest", "icons/logo-mark.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // Supabase والخريطة دايماً من الشبكة
  // الشبكة أولاً، وإذا ما في إنترنت منرجّع النسخة المحفوظة
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request))
  );
});

// الإشعارات
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: "وين مقطوعة؟", body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "وين مقطوعة؟", {
    body: d.body || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png",
    tag: d.tag, dir: "rtl", lang: "ar", data: { url: d.url || "./" },
    actions: Array.isArray(d.actions) ? d.actions.slice(0, 2) : [], timestamp: d.ts || Date.now(), renotify: !!d.tag
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  let url = (e.notification.data && e.notification.data.url) || "./";
  if (e.action === "alt") url += (url.includes("?") ? "&" : "?") + "alt=1";
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) return c.focus().then(w => (w && w.navigate) ? w.navigate(url) : w);
    return clients.openWindow(url);
  }));
});
