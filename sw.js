/* 我的学习导航 PWA Service Worker
 * 作用：让安卓平板/手机可以把站点安装成桌面应用，并缓存已访问页面便于快速打开。
 * 策略：页面导航走网络优先（保证更新及时），静态资源走缓存优先并后台更新。
 */
const CACHE = 'study-nav-pwa-v1';
const MAX_ENTRIES = 240;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.allSettled(SHELL.map((u) => cache.add(u)))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf('study-nav-pwa-') === 0 && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isCacheableAsset(url) {
  return /\.(?:css|js|mjs|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|json|webmanifest)$/i.test(url.pathname);
}

async function trimCache(cache) {
  try {
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
  } catch (e) { /* ignore */ }
}

async function putSafe(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return;
  const len = Number(response.headers.get('content-length') || 0);
  if (len > 6 * 1024 * 1024) return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
    trimCache(cache);
  } catch (e) { /* 存储满了就跳过，不影响网络访问 */ }
}

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    putSafe(request, res.clone());
    return res;
  } catch (e) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const fallback = await caches.match('./index.html');
    if (fallback) return fallback;
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>暂时离线</title><body style="font-family:sans-serif;padding:40px;text-align:center;color:#1c2834"><h2>暂时连不上网络</h2><p>这个页面还没缓存过，联网后再打开试试。</p><p><a href="./index.html">返回学习导航</a></p></body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
    );
  }
}

async function staleWhileRevalidate(event) {
  const request = event.request;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((res) => {
    putSafe(request, res.clone());
    return res;
  }).catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const fresh = await network;
  return fresh || new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }
  if (isCacheableAsset(url)) {
    event.respondWith(staleWhileRevalidate(event));
  }
});