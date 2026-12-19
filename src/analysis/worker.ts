import { parseFile } from './parsers'
import { link } from './link'
import { fileKey, store } from '../storage/db'
import { local, github, type Request } from '../storage/import'
import type { Source, Unit } from './model'
import { search, type SearchSpec } from './search'
type Job =
  | { type: 'load'; opt: Request }
  | { type: 'parse'; files: Source[] }
  | { type: 'link'; units: Unit[]; sources: Source[] }
  | { type: 'search'; spec: SearchSpec }
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  const progress = (done: number, total: number, path: string) => {
    if (done === total || done % Math.max(1, Math.floor(total / 120)) === 0)
      postMessage({ done, total, path })
  }
  try {
    if (data.type === 'load')
      postMessage({ result: await (data.opt.mode === 'local' ? local : github)(data.opt, progress) })
    else if (data.type === 'link') postMessage({ result: link(data.units, data.sources) })
    else if (data.type === 'search') postMessage({ result: search(data.spec) })
    else {
      const units: Unit[] = []
      let cached = 0,
        incremental = 0
      for (const file of data.files) {
        const key = await fileKey(file).catch(() => '')
        let unit = key ? await store.cached(key).catch(() => undefined) : undefined
        if (unit) cached++
        else {
          unit = await parseFile(file)
          if (unit.incremental) incremental++
          if (key && !unit.findings.some((f) => f.level === 'error'))
            await store.cache(key, unit).catch(() => {})
        }
        units.push(unit)
        progress(units.length, data.files.length, file.path)
      }
      postMessage({ result: { units, cached, incremental } })
    }
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
