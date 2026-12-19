import WorkerClass from './worker?worker'
import type { Request, Imported } from '../storage/import'
import { store, type Workspace } from '../storage/db'
import type { Graph, Source, Unit } from './model'
export const cacheBudget = () =>
  Math.min(1024, Math.max(8, Number(localStorage.getItem('budget')) || 128)) * 1048576
type Progress = (percent: number, stage: string, path: string) => void
const pool = new Map<number, { worker: Worker; timer: number }>()
export function job<T>(
  request: unknown,
  signal: AbortSignal,
  progress?: (n: number, total: number, name: string) => void,
  slot?: number,
) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted()
    const idle = slot === undefined ? undefined : pool.get(slot)
    if (slot !== undefined) {
      pool.delete(slot)
      clearTimeout(idle?.timer)
    }
    const worker = idle?.worker ?? new WorkerClass()
    const end = (reuse = false) => {
      signal.removeEventListener('abort', cancel)
      worker.onmessage = null
      worker.onerror = null
      if (reuse && slot !== undefined && !pool.has(slot)) {
        const timer = window.setTimeout(() => {
          worker.terminate()
          pool.delete(slot)
        }, 90000)
        pool.set(slot, { worker, timer })
      } else worker.terminate()
    }
    const cancel = () => {
      end()
      reject(new DOMException('Abgebrochen', 'AbortError'))
    }
    signal.addEventListener('abort', cancel)
    worker.onmessage = ({ data }) => {
      if ('done' in data) {
        progress?.(data.done, data.total, data.path)
        return
      }
      end(!('error' in data))
      if ('error' in data) reject(Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = (e) => {
      end()
      reject(Error(e.message || 'Analyse-Worker nicht verfügbar.'))
    }
    worker.postMessage(request)
  })
}
export async function analyze(
  input: Request | Imported,
  signal: AbortSignal,
  progress: Progress,
): Promise<Workspace> {
  const start = performance.now()
  progress(0, 'Dateien einlesen', '')
  const data =
    'sources' in input
      ? input
      : await job<Imported>({ type: 'load', opt: input }, signal, (i, n, p) =>
          progress(Math.round((i / n) * 20), 'Import ' + i + ' / ' + n, p),
        )
  const { sources } = data
  const count = Math.max(
    1,
    Math.min(navigator.hardwareConcurrency || 2, 4, Math.ceil(sources.length / 16)),
  )
  const chunks: Source[][] = Array.from({ length: count }, () => [])
  sources.forEach((f, i) => chunks[i % count].push(f))
  const done = chunks.map(() => 0)
  progress(20, 'Syntaxbäume erstellen', '')
  const parsed = await Promise.all(
    chunks.map((files, i) =>
      job<{ units: Unit[]; cached: number; incremental: number }>(
        { type: 'parse', files },
        signal,
        (n, _, path) => {
          done[i] = n
          const completed = done.reduce((a, b) => a + b)
          progress(
            20 + Math.floor((completed / sources.length) * 65),
            'Analyse ' + completed + ' / ' + sources.length,
            path,
          )
        },
        files.some((f) => /\.(?:py|pyw|c|h|cpp|cc|cxx|hpp|rs|go|java|sh|bash|zsh)$/i.test(f.path))
          ? i
          : undefined,
      ),
    ),
  )
  const units = parsed.flatMap((p) => p.units).sort((a, b) => a.path.localeCompare(b.path))
  progress(85, 'Abhängigkeiten und Qualität prüfen', '')
  const graph = await job<Graph>(
    {
      type: 'link',
      units,
      sources,
      project: data.name,
      semantic: data.profile === 'semantic',
      budget: cacheBudget() / 4,
    },
    signal,
    undefined,
    data.profile === 'semantic' ? undefined : 8,
  )
  signal.throwIfAborted()
  void store.prune(cacheBudget()).catch(() => {})
  progress(100, 'Karte aufbauen', '')
  const date = Date.now()
  return {
    ...data,
    graph,
    date,
    key: data.name + ' · ' + new Date(date).toISOString(),
    elapsed: Math.round(performance.now() - start),
    cached: parsed.reduce((s, p) => s + p.cached, 0),
    incremental: parsed.reduce((s, p) => s + p.incremental, 0),
  }
}
