// 离线缓存：应用外壳缓存优先，更新版本号即可刷新
const VERSION = 'qutu-v8'
const KEEP = ['qutu-models-v1']
const SHELL = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './favicon.ico', './icons/favicon-32.png', './icons/apple-touch-icon.png']
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (u.pathname.includes('/models/')) return  // 模型由 js/lama.js 单独缓存
  if (u.pathname.startsWith('/api/')) return   // 解析/下载接口不缓存
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)) } return r }).catch(() => hit)
    return hit || net
  }))
})
