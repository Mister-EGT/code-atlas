import { remember, reuse, type LinkCache } from './incremental'
let previous: LinkCache | undefined
import { parseFile } from './parsers'
import { link } from './link'
import { fileKey, store } from '../storage/db'
import { local, github, type Request } from '../storage/import'
import type { Source, Unit } from './model'
import { indexed, type SearchSpec } from './search'
type Job =
  | { type: 'load'; opt: Request }
  | { type: 'parse'; files: Source[] }
  | {
      type: 'link'
      units: Unit[]
      sources: Source[]
      project: string
      semantic: boolean
      budget: number
    }
  | { type: 'search'; spec: SearchSpec; revision: string; budget: number }
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  const progress = (done: number, total: number, path: string) => {
    if (done === total || done % Math.max(1, Math.floor(total / 120)) === 0)
      postMessage({ done, total, path })
  }
  try {
    if (data.type === 'load')
      postMessage({ result: await (data.opt.mode === 'local' ? local : github)(data.opt, progress) })
    else if (data.type === 'link') {
      const stat = data.semantic
        ? await (await import('./semantic')).semantic(data.units, data.sources)
        : 'Babel · lexikalisch'
      const cached = data.semantic ? undefined : reuse(previous, data.units, data.project)
      const graph = link(data.units, data.sources, data.project, cached)
      previous = data.semantic ? undefined : remember(data.units, graph, data.budget)
      graph.semantic = stat
      postMessage({ result: graph })
    } else if (data.type === 'search')
      postMessage({ result: await indexed(data.spec, data.revision, data.budget) })
    else {
      const units: Unit[] = []
      let cached = 0,
        incremental = 0
      for (let i = 0; i < data.files.length; i += 48) {
        const batch = data.files.slice(i, i + 48)
        const keys = await Promise.all(batch.map((f) => fileKey(f).catch(() => '')))
        const results = await store.batch(keys).catch(() => []),
          writes: [string, Unit][] = []
        for (const [j, file] of batch.entries()) {
          const key = keys[j]
          let unit = results[j]
          if (unit) cached++
          else {
            unit = await parseFile(file)
            if (unit.incremental) incremental++
            if (key && !unit.findings.some((f) => f.level === 'error')) writes.push([key, unit])
          }
          unit.contentKey = key
          units.push(unit)
          progress(units.length, data.files.length, file.path)
        }
        await store.cacheAll(writes).catch(() => {})
      }
      postMessage({ result: { units, cached, incremental } })
    }
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
