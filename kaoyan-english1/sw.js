/* 英语一站：缓存每年真题正文与词库到本机，二次打开同一套题直接秒开（离线也可读）。
   只缓存 data/ 下的静态 JSON，不缓存 HTML/JS，避免脚本更新后被旧缓存卡住。 */
const CACHE = 'eng-data-v1';
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k.indexOf('eng-data-') === 0 && k !== CACHE).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin || url.pathname.indexOf('/kaoyan-english1/data/') < 0) return;
  event.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req).then(hit => {
        if (hit) return hit;
        return fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        });
      })
    )
  );
});