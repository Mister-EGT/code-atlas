import { lang, type Item, type Source } from './model'
export type SearchSpec = {
  q: string
  regex: boolean
  language: string
  kind: string
  folder: string
  items: Item[]
  sources: Source[]
}
export type Hit = { id: string; line: number; path: string; title: string; kind: string; code?: boolean }
export function search({ q, regex, language, kind, folder, items, sources }: SearchSpec) {
  const r = new RegExp(regex ? q : q.replace(/[.*+?^\$\{\}()|[\]\\]/g, '\\$&'), 'i')
  const hits: Hit[] = []
  const ok = (p: string) =>
    (!language || lang(p) === language) && (!folder || p.toLowerCase().includes(folder.toLowerCase()))
  for (const item of items)
    if (
      ok(item.path) &&
      (!kind || item.kind === kind) &&
      r.test(item.kind === 'file' ? item.path : item.name)
    ) {
      hits.push({ id: item.id, path: item.path, title: item.name, line: item.line, kind: item.kind })
      if (hits.length >= 1000) return hits
    }
  if (q && (!kind || kind === 'source'))
    for (const f of sources)
      if (ok(f.path)) {
        const lines = f.code.split('\n')
        for (let i = 0; i < lines.length; i++) {
          const match = r.exec(lines[i])
          if (match)
            hits.push({
              id: f.path,
              line: i + 1,
              path: f.path,
              title: lines[i].slice(Math.max(0, match.index - 65), match.index + 125).trim(),
              kind: 'source',
              code: true,
            })
          if (hits.length >= 1000) return hits
        }
      }
  return hits
}
