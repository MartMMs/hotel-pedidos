// Só funciona com HTTPS (ou em localhost). Duas funções: abrir o sistema sem conexão e avisar com a tela apagada.
const CASCA = 'casca';

// Guarda a página e os arquivos que ela usa; apaga os da versão anterior.
async function guardar(pagina) {
  const c = await caches.open(CASCA), html = await pagina.clone().text();
  const usa = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
  const tem = (await c.keys()).map((r) => new URL(r.url).pathname);
  await c.addAll(usa.filter((u) => !tem.includes(u)));
  await c.put('/', pagina); // por último: página nova sem os arquivos dela não abriria
  await Promise.all(tem.filter((u) => u !== '/' && !usa.includes(u)).map((u) => c.delete(u)));
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(fetch('/', { cache: 'no-store' }).then(guardar)); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate')
    // Rede primeiro, para pegar a versão nova; Wi-Fi mudo não pode deixar a tela branca.
    e.respondWith(fetch('/', { signal: AbortSignal.timeout(4000) })
      .then((r) => { if (!r.ok) throw r; e.waitUntil(guardar(r.clone()).catch(() => {})); return r; })
      .catch(async () => (await caches.match('/')) ?? Response.error()));
  else e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)));
});

self.addEventListener('push', (e) => e.waitUntil((async () => {
  const a = e.data.json();
  const vendo = (await self.clients.matchAll({ type: 'window' })).some((c) => c.visibilityState === 'visible');
  // O iPhone corta os avisos de quem recebe e não mostra: com a tela aberta mostra calado e tira em seguida, porque a própria tela já toca.
  await self.registration.showNotification(a.titulo, {
    body: a.texto, tag: a.id, renotify: !vendo, silent: vendo, requireInteraction: a.grave, icon: '/icone-192.png', badge: '/selo-96.png',
    ...(!vendo && { vibrate: a.grave ? [500, 150, 500, 150, 500] : [250, 120, 250] }),
  });
  if (vendo) for (const n of await self.registration.getNotifications({ tag: a.id })) n.close();
})()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(([c]) => (c ? c.focus() : self.clients.openWindow('/'))));
});
