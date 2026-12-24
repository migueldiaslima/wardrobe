// The only file that talks to Google. Model ids change often, so they live here.
export const MODELS = {
  /** Reads a garment photo into structured fields. Free tier. New keys cannot use gemini-2.5-flash-lite. */
  tag: 'gemini-3.5-flash-lite',
  /** Try-on stills. Paid only, about $0.034 at 1K and $0.050 at 2K */
  image: 'gemini-nano-banana-3',
  /** Turning clip. Paid only, about $0.07 per second at 720p */
  video: 'gemini-omni-1.2-flash',
}
const ROOT = 'https://generativelanguage.googleapis.com/v1beta'

export class GeminiError extends Error {
  constructor(message: string, readonly status?: number) { super(message) }
}

export async function post(path: string, key: string, body: unknown): Promise<any> {
  if (!key) throw new GeminiError('Add your Gemini API key in Settings first.')
  const res = await fetch(`${ROOT}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  }).catch(() => { throw new GeminiError('Could not reach Google. Check your connection and try again.') })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = data?.error?.message ?? res.statusText
    if (res.status === 429) throw new GeminiError('Google says the quota or credit is used up. ' + msg, res.status)
    if ([401, 403].includes(res.status) || /api key/i.test(msg)) throw new GeminiError('Google did not accept the API key. Check it in Settings.', res.status)
    throw new GeminiError(`Google returned ${res.status}. ${msg}`, res.status)
  }
  return data
}

export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromBase64(data: string, type: string): Blob {
  const s = atob(data)
  const bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return new Blob([bytes], { type })
}

export const imagePart = async (b: Blob) => ({ inline_data: { mime_type: b.type || 'image/jpeg', data: await toBase64(b) } })
