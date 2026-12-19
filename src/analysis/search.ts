import { lang, type Item, type Source } from './model'
import { fileKey, store } from '../storage/db'
export type SearchSpec = {
  q: string
  regex: boolean
  language: string
  kind: string
  folder: string
  items: Item[]
  sources: Source[]
  mode?: 'contains' | 'prefix' | 'fuzzy'
}
export type Hit = {
  id: string
  line: number
  path: string
  title: string
  kind: string
  code?: boolean
  score?: number
}
export type TextIndex = { offsets: number[]; postings: Record<string, number[]> }
const chunk = 32
function grams(s: string) {
  const keys = new Set<string>()
  for (let i = 0; i + 2 < s.length; i++) keys.add(s.slice(i, i + 3))
  return keys
}
export function createIndex(code: string): TextIndex {
  const offsets = [0],
    postings: Record<string, number[]> = Object.create(null)
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') offsets.push(i + 1)
  // Long minified files keep only the line index.
  if (code.length < 2000000)
    for (let k = 0; k < offsets.length; k += chunk) {
      const text = code.slice(offsets[k], offsets[k + chunk] ?? code.length).toLowerCase()
      for (const key of grams(text)) (postings[key] ??= []).push(k)
    }
  return { offsets, postings }
}
function subsequence(s: string, q: string) {
  let start = -1,
    pos = 0
  for (const c of q) {
    const i = s.indexOf(c, pos)
    if (i < 0) return -1
    if (start < 0) start = i
    pos = i + c.length
  }
  return start
}
export function search(
  { q, regex, language, kind, folder, items, sources, mode }: SearchSpec,
  indexes?: Map<string, TextIndex>,
) {
  const r = regex ? new RegExp(q, 'i') : null,
    lower = q.toLowerCase(),
    keys = [...grams(lower)]
  const match = (s: string) => {
    if (r) return r.exec(s)?.index ?? -1
    const text = s.toLowerCase()
    if (mode === 'prefix') return text.trimStart().startsWith(lower) ? text.indexOf(lower) : -1
    if (mode === 'fuzzy' && lower) return subsequence(text, lower)
    return text.indexOf(lower)
  }
  const hits: Hit[] = []
  const ok = (p: string) =>
    (!language || lang(p) === language) && (!folder || p.toLowerCase().includes(folder.toLowerCase()))
  for (const item of items)
    if (ok(item.path) && (!kind || item.kind === kind)) {
      const pos = match(item.name),
        extra = item.kind === 'file' && pos < 0 ? match(item.path) : pos
      if (extra >= 0)
        hits.push({
          id: item.id,
          path: item.path,
          title: item.name,
          line: item.line,
          kind: item.kind,
          score: !q ? 0 : item.name.toLowerCase() === lower ? 0 : pos === 0 ? 1 : 2,
        })
    }
  if (q && (!kind || kind === 'source'))
    for (const f of sources)
      if (ok(f.path)) {
        const { offsets, postings } = indexes?.get(f.path) ?? createIndex(f.code)
        const groups =
          !regex && keys.length && mode !== 'fuzzy' && f.code.length < 2000000
            ? keys.map((k) => postings[k] ?? []).sort((a, b) => a.length - b.length)[0]
            : undefined
        const visit = (i: number) => {
          const text = f.code.slice(
            offsets[i],
            offsets[i + 1] === undefined ? f.code.length : offsets[i + 1] - 1,
          )
          const p = match(text)
          if (p >= 0)
            hits.push({
              id: f.path,
              line: i + 1,
              path: f.path,
              title: text.slice(Math.max(0, p - 65), p + 125).trim(),
              kind: 'source',
              code: true,
              score: 3,
            })
        }
        if (groups) {
          for (const k of groups) for (let i = k; i < Math.min(k + chunk, offsets.length); i++) visit(i)
        } else for (let i = 0; i < offsets.length; i++) visit(i)
      }
  return hits.sort((a, b) => a.score! - b.score!)
}
let last = '',
  indexes = new Map<string, TextIndex>()
export async function indexed(spec: SearchSpec, revision: string, budget: number) {
  if (!spec.q || (spec.kind && spec.kind !== 'source')) return search(spec)
  if (revision !== last) {
    indexes = new Map()
    const files = spec.sources.slice()
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        let f: Source | undefined
        while ((f = files.pop())) {
          const key = await fileKey(f).catch(() => '')
          let index = key ? await store.readSearch(key).catch(() => undefined) : undefined
          if (!index) {
            index = createIndex(f.code)
            if (key) await store.writeSearch(key, index).catch(() => {})
          }
          indexes.set(f.path, index)
        }
      }),
    )
    last = revision
    await store.prune(budget).catch(() => {})
  }
  return search(spec, indexes)
}
