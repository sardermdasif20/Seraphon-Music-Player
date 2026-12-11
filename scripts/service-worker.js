const key = 'seraphon-shell-' + version;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(key).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(name => name.startsWith('seraphon-shell-') && name !== key)
    .map(name => caches.delete(name)))).then(() => self.clients.claim()));
});

async function partial(response, header) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  const bytes = await response.arrayBuffer();
  const size = bytes.byteLength;
  let start, end;
  if (match && (match[1] || match[2])) {
    start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    end = Math.min(size - 1, match[1] && match[2] ? Number(match[2]) : size - 1);
  }
  if (!(start <= end)) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(bytes.slice(start, end + 1), { status: 206, headers: {
    'Content-Range': 'bytes ' + start + '-' + end + '/' + size, 'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1), 'Content-Type': response.headers.get('content-type') || 'audio/mpeg',
  } });
}

const known = new Set(assets);
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(key)).match('/')));
    return;
  }
  if (!known.has(url.pathname)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(key)).match(url.pathname);
    const range = request.headers.get('range');
    if (range && cached && url.pathname.startsWith('/music/')) return partial(cached, range);
    return cached || fetch(request);
  })());
});
