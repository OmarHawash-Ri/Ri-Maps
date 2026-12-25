const VERSION = '0d6608a67c'
const FILES = ["/app/","/app/icon.svg","/app/manifest.webmanifest","/app/assets/index-BPkD-Yk3.js","/app/assets/location-button-B-32oTle.js","/app/assets/web-58xnuo6Y.js","/app/assets/web-B28TKZ_R.js","/app/assets/web-B_fWtkAb.js","/app/assets/web-Bqtvs2_Z.js","/app/assets/web-Cg5cYuuE.js","/app/assets/web-D4wwVTQ0.js","/app/assets/web-DkuycGY0.js","/app/assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","/app/assets/geist-latin-wght-normal-BgDaEnEv.woff2","/app/assets/index-BBVTjXbF.css","/app/assets/maplibre-gl-worker-BPA7b1nu.js"]
// Lets the website open without a connection. FILES and VERSION are filled in by the build.
const CACHE = `ri-maps-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('ri-maps-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  if (request.mode === 'navigate') {
    // The newest page when online, the last one when not.
    event.respondWith(fetch(request).catch(() => caches.match(FILES[0])))
  } else {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)))
  }
})
