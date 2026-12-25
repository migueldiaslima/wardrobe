import { CLIENT_ID, SCOPE } from './config'

// Talks to Google Drive. The access pass lives in this variable only and is gone when the app closes.
let pass: { token: string; until: number } | undefined

export class SignInNeeded extends Error {}

export const hasPass = () => !!pass && Date.now() < pass.until
export const dropPass = () => { pass = undefined }

let script: Promise<void> | undefined
/** Loads Google's sign-in library ahead of time, because the sign-in window must open directly from a tap. */
export function prepare(): Promise<void> {
  return (script ??= new Promise<void>((ok, no) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => ok()
    s.onerror = () => { script = undefined; s.remove(); no(new Error('Could not reach Google.')) }
    document.head.append(s)
  }))
}
const gis = () => (globalThis as any).google?.accounts?.oauth2
export const prepared = () => !!gis()

/** Call directly from a tap. Shows Google's window, which closes by itself once access was given before. */
export function signIn(hint?: string): Promise<void> {
  return new Promise((ok, no) => {
    const g = gis()
    if (!g) return no(new Error('Google sign-in is still loading. Try again in a moment.'))
    g.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE, prompt: '', login_hint: hint, include_granted_scopes: false,
      callback: (r: any) => {
        if (r.error || !g.hasGrantedAllScopes(r, SCOPE)) return no(new Error('Google Drive access was not given.'))
        pass = { token: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 }
        ok()
      },
      error_callback: (e: any) => no(new Error(e?.type === 'popup_failed_to_open'
        ? 'The browser blocked the Google window. Allow pop-ups for this site.' : 'The Google window was closed.')),
    }).requestAccessToken()
  })
}

export function revoke(): void { if (pass) gis()?.revoke(pass.token); dropPass() }

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!hasPass()) throw new SignInNeeded('Tap to sync.')
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${pass!.token}` } })
    .catch(() => { throw new Error('No connection. Your changes are safe here and sync later.') })
  if (res.status === 401) { dropPass(); throw new SignInNeeded('Tap to sync.') }
  if (!res.ok) {
    const reason = (await res.json().catch(() => undefined))?.error
    if (res.status === 403 && /disabled|has not been used/i.test(reason?.message ?? '')) throw new Error('The Google Drive API is not switched on for the Wardrobe project yet.')
    if (/storageQuota/i.test(JSON.stringify(reason ?? ''))) throw new Error('Your Google storage is full.')
    throw Object.assign(new Error(`Google Drive returned ${res.status}. Your changes are safe here.`), { status: res.status })
  }
  return res
}

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

export interface RemoteFile { id: string; name: string; createdTime: string }

export async function list(): Promise<RemoteFile[]> {
  const out: RemoteFile[] = []
  let page = ''
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', orderBy: 'createdTime desc', fields: 'nextPageToken,files(id,name,createdTime)' })
    if (page) q.set('pageToken', page)
    const d = await (await call(`${API}?${q}`)).json()
    out.push(...(d.files ?? []))
    page = d.nextPageToken ?? ''
  } while (page)
  return out
}

export const download = async (id: string): Promise<Blob> => (await call(`${API}/${id}?alt=media`)).blob()

export async function upload(name: string, content: Blob): Promise<RemoteFile> {
  const type = content.type || 'application/octet-stream'
  const meta = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: type })
  const fields = 'fields=id,name,createdTime'
  // Google takes up to 5 MB in one request. Clips can be larger and go in two steps.
  if (content.size > 4_500_000) {
    const start = await call(`${UPLOAD}?uploadType=resumable&${fields}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type }, body: meta })
    const to = start.headers.get('Location')
    if (!to?.startsWith('https://www.googleapis.com/')) throw new Error('Google Drive did not accept the clip.')
    return (await call(to, { method: 'PUT', body: content })).json()
  }
  const edge = 'wardrobe-part'
  const body = new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${edge}\r\nContent-Type: ${type}\r\n\r\n`, content, `\r\n--${edge}--`])
  return (await call(`${UPLOAD}?uploadType=multipart&${fields}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body })).json()
}

export const remove = (id: string) => call(`${API}/${id}`, { method: 'DELETE' }).catch(e => { if (e.status !== 404) throw e })

/** The signed-in address, kept on the device so Google does not ask which account every time. */
export async function account(): Promise<string | undefined> {
  const d = await (await call('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).json()
  return d.user?.emailAddress
}
