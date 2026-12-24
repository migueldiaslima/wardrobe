// What the Android share sheet sent. public/sw.js writes it, the page reads it once.
export type Shared = { photo: File } | { problem: string }

const NO_PICTURE = 'Only a link arrived, not a picture. Take a screenshot and share that, or use the photo button.'
const FAILED = 'The shared picture did not arrive. Use the photo button instead.'

export async function takeShared(): Promise<Shared | undefined> {
  const how = new URLSearchParams(location.search).get('shared')
  if (!how) return
  history.replaceState(null, '', location.pathname)
  if (how === 'link') return { problem: NO_PICTURE }
  try {
    const cache = await caches.open('wardrobe-share')
    const res = await cache.match('shared-photo')
    await cache.delete('shared-photo')
    if (res) return { photo: new File([await res.blob()], 'shared', { type: res.headers.get('Content-Type') ?? 'image/jpeg' }) }
  } catch { /* storage blocked */ }
  return { problem: FAILED }
}
