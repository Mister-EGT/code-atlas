import { openDB, type DBSchema } from 'idb'
import type { Source, Unit } from '../analysis/model'
import type { Snapshot } from '../analysis/inspect'
export interface Workspace extends Snapshot {
  profile?: 'standard' | 'semantic'
  rules?: import('../analysis/explorer').Rule[]
  ref?: string
  skipped?: number
  omissions?: import('./import').Omission[]
  options?: import('./import').Imported['options']
  key: string
  elapsed: number
  cached: number
  incremental?: number
  preferences?: Record<string, string>
}
interface DB extends DBSchema {
  workspaces: { key: string; value: Workspace }
  recency: { key: string; value: { used: number; size: number } }
  search: { key: string; value: import('../analysis/search').TextIndex }
  units: { key: string; value: Unit }
}
const open = () =>
  openDB<DB>('code-atlas-local', 2, {
    upgrade(db, old, _next, tx) {
      if (!old) {
        db.createObjectStore('workspaces')
        db.createObjectStore('units')
      } else tx.objectStore('units').clear()
      db.createObjectStore('recency')
      db.createObjectStore('search')
    },
  })
let database: ReturnType<typeof open> | undefined
const get = () => (database ??= open())
export const store = {
  async list() {
    return (await get()).getAllKeys('workspaces')
  },
  async save(w: Workspace) {
    return (await get()).put('workspaces', w, w.key)
  },
  async read(key: string) {
    return (await get()).get('workspaces', key)
  },
  async remove(key: string) {
    return (await get()).delete('workspaces', key)
  },
  async clearCache() {
    const db = await get()
    await Promise.all([db.clear('units'), db.clear('search'), db.clear('recency')])
  },
  async batch(keys: string[]) {
    const db = await get(),
      tx = db.transaction(['units', 'recency'], 'readwrite')
    const units = tx.objectStore('units'),
      meta = tx.objectStore('recency')
    const result = await Promise.all(
      keys.map(async (k) => {
        if (!k) return
        const [u, r] = await Promise.all([units.get(k), meta.get(k)])
        if (u && r) void meta.put({ ...r, used: Date.now() }, k)
        return u
      }),
    )
    await tx.done
    return result
  },
  async cacheAll(entries: [string, Unit][]) {
    if (!entries.length) return
    const db = await get(),
      tx = db.transaction(['units', 'recency'], 'readwrite')
    for (const [key, u] of entries) {
      void tx.objectStore('units').put(u, key)
      void tx.objectStore('recency').put({ size: JSON.stringify(u).length * 2, used: Date.now() }, key)
    }
    await tx.done
  },
  async cached(key: string) {
    const db = await get(),
      u = await db.get('units', key)
    if (u) {
      const r = await db.get('recency', key)
      if (r) await db.put('recency', { ...r, used: Date.now() }, key)
    }
    return u
  },
  async cache(key: string, u: Unit) {
    const db = await get(),
      tx = db.transaction(['units', 'recency'], 'readwrite')
    const size = JSON.stringify(u).length * 2
    await Promise.all([
      tx.objectStore('units').put(u, key),
      tx.objectStore('recency').put({ size, used: Date.now() }, key),
      tx.done,
    ])
  },
  async readSearch(key: string) {
    return (await get()).get('search', key)
  },
  async writeSearch(key: string, index: import('../analysis/search').TextIndex) {
    const db = await get(),
      tx = db.transaction(['search', 'recency'], 'readwrite')
    const size = JSON.stringify(index).length * 2
    await Promise.all([
      tx.objectStore('search').put(index, key),
      tx.objectStore('recency').put({ size, used: Date.now() }, 'index:' + key),
      tx.done,
    ])
  },
  async prune(budget: number) {
    const db = await get(),
      tx = db.transaction(['recency', 'units', 'search'], 'readwrite'),
      meta = tx.objectStore('recency')
    const [keys, values] = await Promise.all([meta.getAllKeys(), meta.getAll()])
    let size = values.reduce((s, n) => s + n.size, 0),
      removed = 0
    for (const entry of values.map((v, i) => ({ ...v, key: keys[i] })).sort((a, b) => a.used - b.used)) {
      if (size <= budget) break
      const id = entry.key
      size -= entry.size
      removed++
      void meta.delete(id)
      if (id.startsWith('index:')) void tx.objectStore('search').delete(id.slice(6))
      else void tx.objectStore('units').delete(id)
    }
    await tx.done
    return { size, count: keys.length - removed, removed }
  },
}
export async function fileKey(f: Source) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.code))
  return (
    'v1.1.0.1|' +
    f.path +
    '|' +
    Array.from(new Uint8Array(buf), (n) => n.toString(16).padStart(2, '0')).join('')
  )
}
