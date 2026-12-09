// Service Worker mínimo para habilitar instalación PWA sin cachear respuestas autenticadas ni APIs
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
