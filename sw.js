// Labas! service worker – offline app shell + every audio file.
// Bump VERSION whenever you change app files so phones pick up the update.
const VERSION = 'labas-v4';
const SHELL_CACHE = `${VERSION}-shell`;
const AUDIO_CACHE = 'labas-audio';          // kept across versions; new files are added, stale ones pruned

const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/store.js', 'js/text.js', 'js/audio.js', 'js/questions.js', 'js/lesson.js',
  'js/mission.js', 'js/mascot.js', 'js/fx.js', 'js/speech.js', 'js/recorder.js',
  'data/content.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

function audioIds(node, out = new Set()) {
  if (Array.isArray(node)) node.forEach((n) => audioIds(n, out));
  else if (node && typeof node === 'object') {
    if (node.id && node.lithuanian) out.add(node.id);
    for (const [k, v] of Object.entries(node)) if (k !== 'meta') audioIds(v, out);
  }
  return out;
}

async function cacheAudio() {
  const res = await fetch('data/content.json', { cache: 'no-cache' });
  const ids = [...audioIds(await res.json())];
  let words = [];
  try { words = await (await fetch('audio/words.json', { cache: 'no-cache' })).json(); } catch {}
  const cache = await caches.open(AUDIO_CACHE);
  const want = new Set([
    ...ids.map((id) => new URL(`audio/${encodeURIComponent(id)}.mp3`, self.registration.scope).href),
    ...words.map((w) => new URL(`audio/w/${encodeURIComponent(w)}.mp3`, self.registration.scope).href),
  ]);
  // prune audio for phrases that were removed
  for (const req of await cache.keys()) if (!want.has(req.url)) await cache.delete(req);
  const missing = [];
  for (const url of want) if (!(await cache.match(url))) missing.push(url);
  for (let i = 0; i < missing.length; i += 12) {
    await Promise.all(missing.slice(i, i + 12).map((u) => cache.add(u).catch(() => {})));
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL_CACHE);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await cacheAudio().catch(() => {});
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL_CACHE && k !== AUDIO_CACHE) await caches.delete(k);
    await self.clients.claim();
    cacheAudio().catch(() => {});      // top up in the background (e.g. new phrases)
  })());
});

// iOS Safari asks for audio with a Range header and needs a 206 answer.
async function withRange(req, res) {
  const range = req.headers.get('range');
  if (!range || !res || res.status !== 200) return res;
  const buf = await res.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const size = buf.byteLength;
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : size - 1;
  if (!m[1] && m[2]) { start = size - parseInt(m[2], 10); end = size - 1; }
  end = Math.min(end, size - 1);
  return new Response(buf.slice(start, end + 1), {
    status: 206, statusText: 'Partial Content',
    headers: { 'Content-Type': 'audio/mpeg', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' },
  });
}

async function audioResponse(req) {
  const cache = await caches.open(AUDIO_CACHE);
  const url = req.url.split('#')[0];
  let res = await cache.match(url);
  if (!res) {
    try {
      const net = await fetch(url);            // full file (no Range) so it can be cached
      if (net.ok) { await cache.put(url, net.clone()); res = net; }
      else return net;
    } catch { return new Response('', { status: 404 }); }
  }
  return withRange(req, res);
}

async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const net = await fetch(req);
    if (net.ok) cache.put(req, net.clone());
    return net;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  const net = fetch(req).then((r) => { if (r.ok) cache.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/audio/') && url.pathname.endsWith('.mp3')) return e.respondWith(audioResponse(req));
  if (req.mode === 'navigate' || url.pathname.endsWith('/content.json')) return e.respondWith(networkFirst(req));
  e.respondWith(staleWhileRevalidate(req));
});
