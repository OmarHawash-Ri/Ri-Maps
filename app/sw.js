const VERSION = '13be7fffde'
const FILES = ["/Ri-Maps/app/","/Ri-Maps/app/icon.svg","/Ri-Maps/app/manifest.webmanifest","/Ri-Maps/app/assets/index-BW5y09cR.js","/Ri-Maps/app/assets/location-button-CB9jFENr.js","/Ri-Maps/app/assets/web-B-vKugiw.js","/Ri-Maps/app/assets/web-BSBv4QT5.js","/Ri-Maps/app/assets/web-ByP47mEu.js","/Ri-Maps/app/assets/web-DUTL_x0f.js","/Ri-Maps/app/assets/web-Dcx_Mu-3.js","/Ri-Maps/app/assets/web-Lj1Yso4e.js","/Ri-Maps/app/assets/web-PHKOH1kK.js","/Ri-Maps/app/assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2","/Ri-Maps/app/assets/geist-latin-wght-normal-BgDaEnEv.woff2","/Ri-Maps/app/assets/index-BceraaYH.css","/Ri-Maps/app/assets/maplibre-gl-worker-BPA7b1nu.js"]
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
