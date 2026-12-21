// Service worker do GRILLATO OS: SÓ recebe alertas (push) e abre o app ao tocar.
// Não guarda páginas nem dados em cache: sem internet o app não abre, e nada do banco
// fica salvo no aparelho (mesma regra de "sair apaga os dados" do site).
'use strict'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let m = {}
  try { m = event.data ? event.data.json() : {} } catch { m = { corpo: event.data ? event.data.text() : '' } }
  const titulo = String(m.titulo || 'GRILLATO OS').slice(0, 120)
  const url = typeof m.url === 'string' && m.url.startsWith('#/') ? m.url : '#/'
  event.waitUntil(self.registration.showNotification(titulo, {
    body: String(m.corpo || '').slice(0, 600),
    tag: typeof m.tag === 'string' ? m.tag : undefined,
    renotify: !!m.tag,
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    lang: 'pt-BR',
    data: { url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL('./' + ((event.notification.data && event.notification.data.url) || '#/'), self.registration.scope).href
  event.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of abertas) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus()
        if ('navigate' in c) { try { await c.navigate(destino) } catch { /* outra origem */ } }
        return
      }
    }
    await self.clients.openWindow(destino)
  })())
})
