// Obsługa powiadomień push (dołączana do service workera generowanego przez vite-plugin-pwa)
self.addEventListener('push', (event) => {
  let data = { title: 'Parliamo', body: 'Czas na włoski!', url: self.registration.scope };
  try {
    data = { ...data, ...event.data.json() };
  } catch (e) {
    /* zwykły tekst */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: self.registration.scope + 'icon-192.png',
      badge: self.registration.scope + 'favicon-32.png',
      data: { url: data.url },
      tag: 'italiano-reminder',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
      return self.clients.openWindow(url);
    }),
  );
});
