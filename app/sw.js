const VERSION = '6c3b2c7ad3'
const FILES = ["/Ri-Maps/app/","/Ri-Maps/app/icon.svg","/Ri-Maps/app/manifest.webmanifest","/Ri-Maps/app/assets/index-nHeNV0LF.js","/Ri-Maps/app/assets/location-button-DG0jZJbx.js","/Ri-Maps/app/assets/web-9SEqjYEZ.js","/Ri-Maps/app/assets/web-BmLyM314.js","/Ri-Maps/app/assets/web-C5JU378G.js","/Ri-Maps/app/assets/web-CmyBVJid.js","/Ri-Maps/app/assets/web-HRsMJ8MA.js","/Ri-Maps/app/assets/web-QVK-QNdQ.js","/Ri-Maps/app/assets/web-yc_zycRe.js","/Ri-Maps/app/assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","/Ri-Maps/app/assets/geist-latin-wght-normal-BgDaEnEv.woff2","/Ri-Maps/app/assets/index-BceraaYH.css","/Ri-Maps/app/assets/maplibre-gl-worker-BPA7b1nu.js"]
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
