import { openDB, type DBSchema } from 'idb'
import type { Source, Unit } from '../analysis/model'
import type { Snapshot } from '../analysis/inspect'
export interface Workspace extends Snapshot {
  ref?: string
  skipped?: number
  key: string
  elapsed: number
  cached: number
  incremental?: number
  preferences?: Record<string, string>
}
interface DB extends DBSchema {
  workspaces: { key: string; value: Workspace }
  units: { key: string; value: Unit }
}
const open = () =>
  openDB<DB>('code-atlas-local', 1, {
    upgrade(db) {
      db.createObjectStore('workspaces')
      db.createObjectStore('units')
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
    return (await get()).clear('units')
  },
  async cached(key: string) {
    return (await get()).get('units', key)
  },
  async cache(key: string, u: Unit) {
    return (await get()).put('units', u, key)
  },
}
export async function fileKey(f: Source) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.code))
  return (
    'v1.0.7|' +
    f.path +
    '|' +
    Array.from(new Uint8Array(buf), (n) => n.toString(16).padStart(2, '0')).join('')
  )
}
