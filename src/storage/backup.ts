import type { Workspace } from './db'
import { parseRules } from '../analysis/explorer'
import { collect, defaults, type Imported } from './import'
import type { Source } from '../analysis/model'
export function backup(w: Workspace) {
  return JSON.stringify({
    format: 'atlas/1.1',
    name: w.name,
    sources: w.sources,
    rules: w.rules ?? [],
    profile: w.profile ?? 'standard',
    ref: w.ref,
    excludes: w.options?.rules,
    gitignore: w.options?.gitignore,
  })
}
export async function restoreBackup(raw: string): Promise<Imported> {
  const data = JSON.parse(raw)
  if (
    data?.format !== 'atlas/1.1' ||
    typeof data.name !== 'string' ||
    !Array.isArray(data.sources) ||
    !data.sources.length ||
    data.sources.length > 15000
  )
    throw Error('Kein gültiger Atlas-Projektstand.')
  const entries = data.sources.map((s: Source) => {
    if (typeof s?.path !== 'string' || typeof s?.code !== 'string') throw Error('Ungültiger Eintrag.')
    return { path: s.path, size: new TextEncoder().encode(s.code).length, read: async () => s.code }
  })
  const result = await collect(
    entries,
    { mode: 'local', gitignore: false, rules: '' },
    () => {},
    data.name.slice(0, 200),
  )
  if (result.skipped) throw Error('Unvollständige Sicherung. Pfade, Dateitypen oder Größen prüfen.')
  return {
    ...result,
    options: {
      mode: 'local',
      rules: typeof data.excludes === 'string' ? data.excludes : defaults,
      gitignore: data.gitignore !== false,
    },
    profile: data.profile === 'semantic' ? 'semantic' : 'standard',
    rules: parseRules(JSON.stringify(data.rules)),
    ref: typeof data.ref === 'string' ? data.ref : undefined,
  }
}
export const asInput = (w: Workspace): Imported => ({
  name: w.name,
  sources: w.sources,
  rules: w.rules,
  options: w.options,
  profile: w.profile,
  omissions: w.omissions,
  skipped: w.skipped ?? 0,
  ref: w.ref,
})
