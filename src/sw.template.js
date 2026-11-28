// Service worker de Forxa: guarda la app en el dispositivo para que funcione sin conexión.
// Lo genera vite.config.ts al compilar (no editar dist/sw.js). Solo guarda ficheros de la propia app:
// nunca diseños ni datos de quien la usa.
const VERSION = '__VERSION__';
const FILES = '__FILES__';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)));
});

// Una versión nueva espera a que se cierren las pestañas abiertas con la anterior (comportamiento normal
// del navegador): así una pestaña abierta nunca se queda sin los ficheros con los que arrancó.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('forxa-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// El botón «Actualizar app» del pie pide que la versión nueva entre ya, sin esperar a cerrar pestañas.
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const cached = (req) => caches.match(req, { ignoreSearch: true });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // La portada se pide siempre a la red (así una versión nueva llega al momento); si no hay red,
    // o tarda más de 3 segundos, se abre la copia guardada.
    e.respondWith(
      new Promise((resolve) => {
        const fallback = () => cached('./').then((r) => resolve(r || Response.error()));
        const timer = setTimeout(fallback, 3000);
        fetch(req).then(
          (res) => { clearTimeout(timer); resolve(res); },
          () => { clearTimeout(timer); fallback(); },
        );
      }),
    );
    return;
  }
  // Lo demás (código, estilos, motor, fuentes) lleva una huella en el nombre: si está guardado, vale.
  e.respondWith(cached(req).then((r) => r || fetch(req)));
});
