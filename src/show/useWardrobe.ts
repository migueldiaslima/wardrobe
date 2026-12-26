import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Garment, Settings } from '../types'
import type { Answer, Answers } from '../agent/taste'
import { DEMO, DEMO_CANDIDATES } from '../engine/demo'
import { takeShared } from '../store/share'
import { DEFAULT_SETTINGS, isSample, onStoreChange, onTrouble, store, uid } from '../store/store'
import { calm, useSync } from '../sync/useSync'
import { savedLooks, receiveLook, waitingLook, type Look } from '../tryon/looks'
import { preparer } from '../tryon/prepare'
import { intake } from '../vision/intake'
import { useDetails } from '../vision/useDetails'

/** discard: closing the form drops the piece, used when a shop photo could not be read */
export interface Draft { g: Garment; note?: string; isNew: boolean; discard?: boolean }
const NONE: never[] = []

export const blank = (status: Garment['status']): Garment => ({
  id: uid(), name: '', slot: 'top', kind: '', color: '#3b3d41', pattern: 'solid', formality: 3, fit: 'regular',
  occasions: ['work', 'casual'], seasons: ['warm', 'cold'], status, createdAt: Date.now(),
})

/** All data of the app and everything that changes it. No screens. `open` shows a screen when something arrives from outside. */
export function useWardrobe(open: { shop: (id?: string) => void; tryOn: (ids: string[]) => void }) {
  const [garments, setGarments] = useState<Garment[]>()
  // Photo reading takes a while, so writes go through a ref to keep edits made meanwhile
  const latest = useRef<Garment[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [queue, setQueue] = useState<string[]>([])
  const [review, setReview] = useState<{ total: number; notes: Record<string, string> }>()
  const [draft, setDraft] = useState<Draft>()
  const [busy, setBusy] = useState(''), [shopping, setShopping] = useState(false), [error, setError] = useState('')
  /** Keys of every saved photo and clip, and the looks they belong to */
  const [has, setHas] = useState<Set<string>>(new Set()), [looks, setLooks] = useState<Look[]>(NONE)
  /** A shared picture that could be either a try-on result or a piece in a shop */
  const [asking, setAsking] = useState<File>()
  /** Pieces whose photo is not on this device */
  const [bare, setBare] = useState(0)
  /** What he said about clothes. Kept in a ref too, so two quick answers never lose one */
  const [answers, setAnswers] = useState<Answers>({}), said = useRef<Answers>({})
  const go = useRef(open)
  go.current = open

  const show = (next: Garment[]) => { latest.current = next; setGarments(next) }
  const save = (next: Garment[]) => { show(next); void store.saveGarments(next) }
  useEffect(() => {
    void Promise.all([store.garments(), store.settings(), store.review()]).then(([g, s, q]) => { setSettings(s); setQueue(q); show(g ?? [...DEMO, ...DEMO_CANDIDATES]) })
      // Not the sample wardrobe: his own is there and only cannot be read now
      .catch(e => setError((e as Error).message))
    const quiet = onTrouble(setError)
    let live = true, timer = 0
    const load = () => void Promise.all([store.looks(), savedLooks()]).then(([keys, l]) => { if (live) { setHas(new Set(keys)); setLooks(l) } })
    load()
    // A sync may bring answers from another device. The newest one per piece counts
    const hear = () => void store.taste().then(t => {
      const next = { ...said.current }
      let news = false
      for (const [k, a] of Object.entries(t)) if (!next[k] || a.at > next[k].at) { next[k] = a; news = true }
      if (live && news) setAnswers(said.current = next)
    }, () => undefined)
    hear()
    const off = onStoreChange(key => { if (key === 'taste') setTimeout(hear, 50); if (/^(look:|tryon:looks)/.test(key)) timer ||= window.setTimeout(() => { timer = 0; load() }, 400) })
    return () => { live = false; off(); quiet(); clearTimeout(timer) }
  }, [])

  const sync = useSync(!!garments, (g, s) => { setSettings(s); if (g) show(g) })
  const reading = useDetails(garments ?? NONE, settings.geminiKey, !!garments && !busy && !sync.busy && (!sync.on || sync.synced),
    (id, details) => save(latest.current.map(g => (g.id === id ? { ...g, details } : g))))
  calm.on = useSyncExternalStore(preparer.subscribe, () => preparer.get().running) || reading.busy
  useEffect(() => {
    const ids = (garments ?? NONE).flatMap(g => (g.imageId ? [g.imageId] : []))
    let live = true
    // A photo that was just added or arrived may still be on its way into the storage
    const t = setTimeout(() => void store.absent(ids).then(a => { if (live) setBare(a.length) }, () => undefined), 600)
    return () => { live = false; clearTimeout(t) }
  }, [garments, sync.busy])
  const saveQueue = (next: string[]) => { setQueue(next); void store.saveReview(next) }
  const saveSettings = (s: Settings) => { setSettings(s); void store.saveSettings(s) }

  const all = garments ?? NONE
  const owned = useMemo(() => all.filter(g => g.status === 'owned'), [garments]), candidates = useMemo(() => all.filter(g => g.status === 'candidate').reverse(), [garments])
  const queueRef = useRef(queue)
  queueRef.current = queue
  const waiting = queue.filter(id => all.some(g => g.id === id)), current = review && all.find(g => g.id === waiting[0])

  async function addPhotos(files: ArrayLike<File> | null, status: Garment['status']) {
    if (!files?.length) return
    setError('')
    const list = Array.from(files), added: Garment[] = [], notes: Record<string, string> = {}
    if (status === 'candidate') { setShopping(true); go.current.shop() }
    let failed = ''
    for (let i = 0; i < list.length; i++) {
      setBusy(list.length > 1 ? `Reading photo ${i + 1} of ${list.length}` : 'Reading the photo')
      try {
        const { photo, tags, failure } = await intake(list[i], settings.geminiKey, status === 'candidate' ? 'shop' : 'wardrobe')
        const g: Garment = { ...blank(status), imageId: await store.saveBlob(photo), createdAt: Date.now() + i }
        if (tags) {
          const { cropBox: _, issue: __, instruction, ...read } = tags
          Object.assign(g, read)
          if (instruction) notes[g.id] = `${instruction} Or correct the details here.`
        } else {
          failed = navigator.onLine ? failure?.message ?? 'The photo was not read.' : 'No signal, so the photo was not read. The verdict still works.'
          notes[g.id] = `${failed} Describe this one yourself.`
          g.name = `Piece ${latest.current.length + 1}`; g.kind = 'garment'
        }
        added.push(g)
        // The first photo of your own clothes replaces the sample wardrobe
        save([...(status === 'owned' ? latest.current.filter(x => !isSample(x.id)) : latest.current), g])
      } catch (e) { failed = (e as Error).message }
    }
    setBusy(''); setShopping(false)
    if (!added.length) return setError(failed)
    if (status === 'owned') {
      const ids = [...queueRef.current, ...added.map(g => g.id)]
      saveQueue(ids)
      setReview({ total: ids.length, notes })
    } else {
      // In the shop the verdict comes first. Only an unreadable photo needs the form.
      const last = added[added.length - 1]
      if (notes[last.id]) setDraft({ g: last, note: notes[last.id], isNew: false, discard: true })
      go.current.shop(last.id)
    }
  }

  const shopPiece = (file: File) => { setAsking(undefined); void addPhotos([file], 'candidate') }
  async function lookResult(file: File) {
    setAsking(undefined)
    try { const ids = await receiveLook(file); if (ids) go.current.tryOn(ids); else shopPiece(file) } catch (e) { setError((e as Error).message) }
  }
  const loaded = !!garments
  useEffect(() => {
    if (loaded) void takeShared().then(async s => {
      if (!s) return
      if (!('photo' in s)) { go.current.shop(); return setError(s.problem) }
      const w = await waitingLook().catch(() => undefined), clip = s.photo.type.startsWith('video/')
      if (w && !!w.clip === clip) { if (clip) await lookResult(s.photo); else setAsking(s.photo) }
      else if (clip) setError('No outfit is waiting for a clip. Add it under Try on.')
      else shopPiece(s.photo)
    })
  }, [loaded])

  const remove = (g: Garment) => { save(latest.current.filter(x => x.id !== g.id)); if (g.imageId) void store.removeBlob(g.imageId); setDraft(undefined) }
  const change = (id: string, p: Partial<Garment>) => save(latest.current.map(x => (x.id === id ? { ...x, ...p } : x)))
  /** From a form. A new piece of your own replaces the sample wardrobe. */
  const put = (g: Garment) => {
    const base = g.status === 'owned' && !isSample(g.id) && !latest.current.some(x => x.id === g.id) ? latest.current.filter(x => !isSample(x.id)) : latest.current
    save(base.some(x => x.id === g.id) ? base.map(x => (x.id === g.id ? { ...g, details: g.details ?? x.details } : x)) : [...base, g])
  }
  const answer = (id: string, a: Omit<Answer, 'at'>) => {
    // Never older than the answer it replaces, also when the clocks of two devices differ
    setAnswers(said.current = { ...said.current, [id]: { ...a, at: Math.max(Date.now(), (said.current[id]?.at ?? 0) + 1) } })
    void store.saveTaste(said.current)
  }
  const forget = () => {
    const at = Date.now()
    setAnswers(said.current = Object.fromEntries(Object.entries(said.current).map(([k, a]) => [k, { yes: null, off: true, words: {}, at: Math.max(at, a.at + 1) }])))
    void store.saveTaste(said.current)
  }
  const reviewed = (id: string) => { const rest = waiting.filter(x => x !== id); saveQueue(rest); if (!rest.length) setReview(undefined) }

  return {
    loaded, all, owned, candidates, isDemo: all.some(g => isSample(g.id)), settings, saveSettings, has, looks, sync, reading, busy, shopping, error, setError,
    bare, answers, answer, forget, draft, setDraft, addPhotos, remove, change, put,
    /** Pieces read from photos that he has not checked yet */
    check: { waiting: waiting.length, current, total: review?.total ?? 0, notes: review?.notes ?? {}, start: () => setReview({ total: waiting.length, notes: {} }), later: () => setReview(undefined), done: reviewed },
    asking: asking && { look: () => lookResult(asking), piece: () => shopPiece(asking) },
    restored: (r: { garments: Garment[]; settings: Settings }) => { show(r.garments); setSettings(r.settings) }, clearAll: () => save([]),
  }
}
export type Data = ReturnType<typeof useWardrobe>
