// Service worker: deixa instalar como app e recebe os avisos (push) de pedido novo.
// Ao publicar uma versão nova, aumente o número abaixo E o ?v= no index.html para os celulares baixarem os arquivos novos.
const VERSAO = 'encomendas-v10';
const ARQUIVOS = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/app.js', 'manifest.json', 'icones/icone-192.png', 'icones/icone-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Sempre tenta a internet primeiro (versão mais nova); sem internet, usa a cópia guardada.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    // "no-cache": sempre confere no site se tem arquivo novo (não usa cópia velha guardada pelo navegador)
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});

// Aviso vindo do servidor (função notificar-pedido no Supabase).
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { corpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Novo pedido', {
    body: d.corpo || '', tag: d.tag, renotify: true, requireInteraction: true, silent: false, vibrate: [500, 150, 500, 150, 500, 150, 500, 150, 500],
    icon: 'icones/icone-192.png', badge: 'icones/icone-192.png', data: { url: './index.html' }
  }));
});

// Toque no aviso: abre (ou traz para frente) o app.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(abas => {
    const aberta = abas.find(a => a.url.startsWith(self.registration.scope));
    return aberta ? aberta.focus() : self.clients.openWindow('./index.html');
  }));
});
