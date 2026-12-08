// Service Worker mínimo para habilitar instalación PWA sin cachear respuestas autenticadas ni APIs
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Delegamos las peticiones a la red para garantizar datos y tasa BCV en tiempo real
});
