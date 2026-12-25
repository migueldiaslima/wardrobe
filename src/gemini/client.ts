// The only file that talks to Google. Model ids change often, so they live here.
export const MODELS = {
  /** Reads a garment photo into structured fields. Free tier. New keys cannot use gemini-2.5-flash-lite. */
  tag: 'gemini-3.5-flash-lite',
  /** Photos of a look. Paid only. Prices are in src/tryon/spend.ts */
  image: 'gemini-nano-banana-3',
  /** Turning clips. Paid only */
  video: 'gemini-omni-1.2-flash',
}
const ROOT = 'https://generativelanguage.googleapis.com/v1beta'

export class GeminiError extends Error {
  /** status is Google's answer. Missing = no answer at all, which says nothing about whether the work was done. */
  constructor(message: string, readonly status?: number) { super(message) }
}

async function call(path: string, key: string, init: RequestInit): Promise<any> {
  if (!key) throw new GeminiError('Add your Gemini API key in Settings first.', 401)
  const res = await fetch(`${ROOT}/${path}`, init)
    .catch(() => { throw new GeminiError('Could not reach Google. Check your connection and try again.') })
  // An accepted answer that breaks off halfway keeps its status, so the spending ledger still counts it
  const data = await res.json().catch(() => { if (res.ok) throw new GeminiError('The answer from Google broke off. Check your connection and try again.', res.status); return {} })
  if (!res.ok) {
    const msg = data?.error?.message ?? res.statusText
    if (res.status === 402) throw new GeminiError('The Google credit is used up. Add credit in Google AI Studio, then go on.', res.status)
    if (res.status === 429) throw new GeminiError('Google says the quota or credit is used up. ' + msg, res.status)
    if ([401, 403].includes(res.status) || /api key/i.test(msg)) throw new GeminiError('Google did not accept the API key. Check it in Settings.', res.status)
    throw new GeminiError(`Google returned ${res.status}. ${msg}`, res.status)
  }
  return data
}

export const post = (path: string, key: string, body: unknown): Promise<any> =>
  call(path, key, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) })

/** Asks about something made before. Never costs money. */
export const ask = (path: string, key: string): Promise<any> => call(path, key, { method: 'GET', headers: { 'x-goog-api-key': key } })

/** Downloads a file Google points to. The key only goes to Google. */
export async function download(uri: string, key: string): Promise<Blob> {
  const url = new URL(uri)
  const google = url.protocol === 'https:' && url.hostname.endsWith('.googleapis.com')
  const res = await fetch(url.href, google ? { headers: { 'x-goog-api-key': key } } : {})
    .catch(() => { throw new GeminiError('Could not reach Google. Check your connection and try again.') })
  if (!res.ok) throw new GeminiError(`Google returned ${res.status} for the finished file.`, res.status)
  return res.blob()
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
