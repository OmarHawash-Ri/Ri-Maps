const VERSION = 'e40f1bd234'
const FILES = ["/app/","/app/icon.svg","/app/manifest.webmanifest","/app/assets/index-mYl8mqWm.js","/app/assets/chart-DPB5sPv0.js","/app/assets/grand-PdP05qxN.js","/app/assets/location-button-DtKky2Ub.js","/app/assets/web-0urUXE9m.js","/app/assets/web-BeLK_fAK.js","/app/assets/web-ByKg7gHc.js","/app/assets/web-CGGf9IFv.js","/app/assets/web-CcMG0uMr.js","/app/assets/web-bmEy4YoE.js","/app/assets/web-tA995yUT.js","/app/assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","/app/assets/geist-latin-wght-normal-BgDaEnEv.woff2","/app/assets/index-Ba72MzZY.css","/app/assets/maplibre-gl-worker-BPA7b1nu.js"]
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
