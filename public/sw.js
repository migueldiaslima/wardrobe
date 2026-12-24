// Receives screenshots shared from other apps and hands them to the page.
const SHARE = 'wardrobe-share'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) e.respondWith(receive(e.request))
})

async function receive(request) {
  let result = 'failed'
  try {
    const form = await request.formData()
    const photo = form.get('photo')
    if (photo && photo.size) {
      await (await caches.open(SHARE)).put('shared-photo', new Response(photo, { headers: { 'Content-Type': photo.type } }))
      result = 'photo'
    } else result = 'link'
  } catch { /* the page offers the photo button */ }
  return Response.redirect(`./?shared=${result}`, 303)
}
