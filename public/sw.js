/* Academia — service worker des notifications push */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = { title: "Academia", body: "Vous avez une nouvelle notification", url: "/notifications" };
  try {
    if (event.data) d = { ...d, ...event.data.json() };
  } catch (e) {
    if (event.data) d.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(d.title, {
      body: d.body,
      icon: "/brand/logo-256.png",
      badge: "/brand/logo-64.png",
      tag: d.tag || undefined,
      renotify: Boolean(d.tag),
      data: { url: d.url || "/notifications" },
    })
  );
});

// Clic : on revient sur un onglet déjà ouvert de l'app, sinon on en ouvre un
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/notifications", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          c.focus();
          if ("navigate" in c) return c.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
