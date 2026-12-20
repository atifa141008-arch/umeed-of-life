// Provide only an offline notice. Never cache an authenticated page, API
// response, receipt, photo or session. The same worker has two separate scopes.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || request.mode !== 'navigate' || !request.url.startsWith(self.registration.scope)) return
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Umeed</title>' +
    '<body style="font:17px/1.6 system-ui;color:#14201a;margin:20vh auto;padding:24px;max-width:370px;text-align:center">' +
    '<h1>You’re offline</h1><p>Connect to the internet to open your dashboard.</p>' +
    '<button style="font:inherit;background:#0b4529;color:white;border:0;border-radius:30px;padding:12px 32px" onclick="location.reload()">Try again</button></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )))
})
