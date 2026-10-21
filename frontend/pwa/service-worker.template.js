const CACHE = __CACHE__;
const ASSETS = __ASSETS__;
// Cache only this application's known shell; never cache login redirects or APIs.
async function verified(response, path) {
  if (!response.ok || response.redirected || response.type === 'opaque') return false;
  if (path === '/') return response.headers.get('content-type')?.includes('text/html') && (await response.clone().text()).includes('id="taskForm"');
  if (path.endsWith('.css')) return response.headers.get('content-type')?.includes('text/css');
  if (path.endsWith('.js')) return /javascript/.test(response.headers.get('content-type') || '');
  if (/\.(png|ico)$/.test(path)) return response.headers.get('content-type')?.startsWith('image/');
  return /json|manifest/.test(response.headers.get('content-type') || '');
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const responses = await Promise.all(ASSETS.map(async path => {
      const response = await fetch(new Request(path, {cache: 'reload', credentials: 'same-origin'}));
      if (!await verified(response, path)) throw new Error('Invalid app shell: ' + path);
      return [path, response];
    }));
    const cache = await caches.open(CACHE);
    await Promise.all(responses.map(([path, response]) => cache.put(path, response)));
  })());
});
self.addEventListener('message', event => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => (key.startsWith('ba-dayplan-shell-') || key.startsWith('ba-dayplan-local-')) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Authentication and all non-app paths always go to the network.
  if (event.request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith((async () => {
      try { return await fetch(event.request); }
      catch { return (await caches.match('/')) || Response.error(); }
    })());
  } else if (ASSETS.includes(url.pathname) && url.pathname !== '/') {
    event.respondWith((async () => (await caches.match(url.pathname)) || fetch(event.request))());
  }
});
