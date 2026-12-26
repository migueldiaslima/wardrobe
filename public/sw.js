// Keeps the app opening with no signal, and receives screenshots shared from other apps.
const SHELL = 'wardrobe-shell'
const FONTS = 'wardrobe-fonts'
const SHARE = 'wardrobe-share'
/** Files the page loads later, such as the cutout model. Kept from the first use on */
const LATER = 'wardrobe-later'
const EXTRAS = ['./manifest.webmanifest', './icon.svg', './icon-192.png']
const at = path => new URL(path, self.location).href

/** Caches the current page and everything it loads. The page is swapped in last, once its files are there. */
async function refresh() {
  const cache = await caches.open(SHELL)
  const res = await fetch(at('./'), { cache: 'no-cache' })
  if (!res.ok) return
  const assets = html => [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => at(m[1]))
  const next = assets(await res.clone().text())
  const old = await cache.match(at('./'))
  const keep = [...next, ...(old ? assets(await old.text()) : []), ...EXTRAS.map(at), at('./')]
  await Promise.all([...new Set([...next, ...EXTRAS.map(at)])].map(async url => (await cache.match(url, { ignoreVary: true })) || cache.add(url)))
  await cache.put(at('./'), res)
  // Older builds go, except the one a page may still be loading
  for (const r of await cache.keys()) if (!keep.includes(r.url)) await cache.delete(r)
}

self.addEventListener('install', e => e.waitUntil(refresh().then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) return e.respondWith(receive(e.request))
  if (e.request.method !== 'GET') return
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return e.respondWith(cacheFirst(e, FONTS))
  // Anything else from another site, Google's API included, goes straight to the network
  if (url.origin !== self.location.origin) return
  const home = e.request.mode === 'navigate' && [at('./'), at('./index.html')].includes(url.origin + url.pathname)
  if (!home) return e.respondWith(cacheFirst(e, SHELL, /\/(assets|models|ideas)\/[^/]+$/.test(url.pathname) ? LATER : undefined))
  // Open from the cache at once, fetch any new version for next time
  const update = refresh().catch(() => {})
  e.waitUntil(update)
  e.respondWith(caches.match(at('./'), { cacheName: SHELL, ignoreVary: true }).then(hit => hit || fetch(e.request)))
})

/** A file name without the part that changes with every build. */
const plain = url => url.replace(/\?v=\d+$/, '').replace(/-[\w-]{8}(\.\w+)$/, '$1')

async function cacheFirst(e, name, later) {
  const request = e.request
  const hit = (await caches.match(request, { cacheName: name, ignoreVary: true })) || (later && await caches.match(request, { cacheName: later, ignoreVary: true }))
  if (hit) return hit
  const res = await fetch(request)
  const into = later || (name === FONTS ? FONTS : undefined)
  if (into && (res.ok || res.type === 'opaque')) {
    const copy = res.clone(), cache = await caches.open(into)
    // In the background: the page should not wait for a big file to be written
    e.waitUntil(cache.put(request, copy).then(async () => {
      if (later) for (const r of await cache.keys()) if (r.url !== request.url && plain(r.url) === plain(request.url)) await cache.delete(r)
    }).catch(() => {}))
  }
  return res
}

async function receive(request) {
  let result = 'failed'
  try {
    const form = await request.formData()
    const photo = form.get('photo')
    if (photo && photo.size) {
      await (await caches.open(SHARE)).put(at('./shared-photo'), new Response(photo, { headers: { 'Content-Type': photo.type } }))
      result = 'photo'
    } else result = 'link'
  } catch { /* the page offers the photo button */ }
  return Response.redirect(`./?shared=${result}`, 303)
}
