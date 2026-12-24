import { describe, expect, it } from 'vitest'
import { DEMO } from '../engine/demo'
import { DEFAULT_SETTINGS, exportBackup, importBackup, store, wipe } from './store'

// Node has no IndexedDB, so this runs on the in-memory fallback.
const photo = (s: string) => new Blob([s], { type: 'image/jpeg' })

describe('backup', () => {
  it('restores every photo and saved look, and leaves the key out', async () => {
    const ids = ['img:a', 'img:me', 'look:v1:1K:img:me:demo-0', 'look:v1:1K:img:me:demo-0:turn', 'tryon:looks']
    for (const id of ids) await store.saveBlob(photo(id), id)
    const settings = { ...DEFAULT_SETTINGS, geminiKey: 'secret', personImageIds: ['img:me'] }
    const file = await exportBackup([{ ...DEMO[0], imageId: 'img:a' }], settings)
    expect(await file.text()).not.toContain('secret')
    await wipe()
    const back = await importBackup(file, 'kept')
    expect(back.settings.geminiKey).toBe('kept')
    for (const id of ids) expect(await (await store.blob(id))!.text()).toBe(id)
  })
})
