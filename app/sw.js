const VERSION = '034020b8ec'
const FILES = ["/app/","/app/icon.svg","/app/manifest.webmanifest","/app/assets/index-CjYqcTgK.js","/app/assets/chart-DPB5sPv0.js","/app/assets/grand-PdP05qxN.js","/app/assets/location-button-BFMZeqHC.js","/app/assets/web-8STZ9r3J.js","/app/assets/web-B8jSqnoz.js","/app/assets/web-BlMwsmjK.js","/app/assets/web-BqxI31jG.js","/app/assets/web-D0eOah5h.js","/app/assets/web-DHt9dQVq.js","/app/assets/web-Dx9Estz8.js","/app/assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","/app/assets/geist-latin-wght-normal-BgDaEnEv.woff2","/app/assets/index-Do93JMY0.css","/app/assets/maplibre-gl-worker-BPA7b1nu.js"]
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
