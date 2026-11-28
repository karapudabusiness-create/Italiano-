// Stary service worker z GitHub Pages: wyrejestrowuje się i przenosi otwarte okna na nowy adres
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const c of clients) c.navigate('https://parliamo-three.vercel.app/');
    })(),
  );
});
