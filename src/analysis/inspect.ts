import {
  dir,
  indexGraph,
  isFunction,
  type Graph,
  type Source,
  type Item,
  type Index,
  type Edge,
} from './model'

export type Impact = { id: string; depth: number; possible: boolean; edge: Edge; next: string }
export function impact(id: string, idx: Index) {
  const result = new Map<string, Impact>()
  const file = idx.nodes.get(id)?.kind === 'file'
  const queue = [{ id, depth: 0, possible: false }]
  const toFile = (id: string) => {
    const n = idx.nodes.get(id)
    return n && n.parent ? n.path : id
  }
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    const targets = file
      ? [...(idx.byFile.get(current.id) ?? []).filter((n) => n.parent).map((n) => n.id), current.id]
      : [current.id]
    for (const target of targets)
      for (const e of idx.incoming.get(target) ?? []) {
        if (e.type === 'exports') continue
        const source = file ? toFile(e.from) : e.from
        if (source === id || source === current.id) continue
        const possible = current.possible || e.confidence !== 'exact',
          depth = current.depth + 1
        const prev = result.get(source)
        if (
          prev &&
          ((!prev.possible && possible) || (prev.possible === possible && prev.depth <= depth))
        )
          continue
        const hit = { id: source, depth, possible, edge: e, next: current.id }
        result.set(source, hit)
        queue.push(hit)
      }
  }
  return result
}
export interface Snapshot {
  name: string
  sources: Source[]
  graph: Graph
  date: number
}
export type Change = {
  status: 'added' | 'removed' | 'changed' | 'moved'
  label: string
  before?: Item
  after?: Item
  detail: string
}
export function compare(before: Snapshot, after: Snapshot) {
  const changes: Change[] = []
  const a = indexGraph(before.graph),
    b = indexGraph(after.graph)
  const relevant = (n: Item) =>
    !['parameter', 'unknown', 'element', 'event', 'config'].includes(n.kind) && !n.name.startsWith('λ ')
  const old = before.graph.items.filter((n) => relevant(n) && !b.nodes.has(n.id))
  const added = after.graph.items.filter((n) => relevant(n) && !a.nodes.has(n.id))
  const source = (s: Snapshot) => new Map(s.sources.map((f) => [f.path, f.code.split('\n')]))
  const linesA = source(before),
    linesB = source(after)
  const body = (n: Item, m: ReturnType<typeof source>) =>
    (
      m
        .get(n.path)
        ?.slice(n.line - 1, n.end)
        .join('\n') ?? ''
    )
      .replace(n.name, '#')
      .replace(/\s+/g, ' ')
      .trim()
  const addedBodies = new Map<string, Item[]>()
  for (const n of added)
    if (isFunction(n.kind)) {
      const k = n.kind + body(n, linesB)
      if (!addedBodies.has(k)) addedBodies.set(k, [])
      addedBodies.get(k)!.push(n)
    }
  const beforeFolders = new Set(before.sources.map((s) => dir(s.path)))
  const afterFolders = new Set(after.sources.map((s) => dir(s.path)))
  for (const folder of afterFolders)
    if (folder && !beforeFolders.has(folder)) {
      const n = added.find((n) => n.kind === 'file' && dir(n.path) === folder)
      if (n)
        changes.push({
          status: 'added',
          after: n,
          label: 'Modul ' + folder,
          detail: 'Neues Quellverzeichnis',
        })
    }
  for (const folder of beforeFolders)
    if (folder && !afterFolders.has(folder)) {
      const n = old.find((n) => n.kind === 'file' && dir(n.path) === folder)
      if (n)
        changes.push({
          status: 'removed',
          before: n,
          label: 'Modul ' + folder,
          detail: 'Quellverzeichnis entfernt',
        })
    }
  const consumed = new Set<string>()
  for (const n of old) {
    const matches = isFunction(n.kind) ? addedBodies.get(n.kind + body(n, linesA)) : undefined
    const next = matches?.length === 1 && !consumed.has(matches[0].id) ? matches[0] : undefined
    if (next) consumed.add(next.id)
    changes.push({
      before: n,
      after: next,
      status: next ? 'moved' : 'removed',
      label: n.name + (next ? ' → ' + next.name : ''),
      detail: next ? 'Vermutlich umbenannt oder verschoben. ' + n.path + ' → ' + next.path : n.path,
    })
  }
  for (const n of added)
    if (!consumed.has(n.id)) changes.push({ status: 'added', after: n, label: n.name, detail: n.path })
  const deps = (idx: Index, id: string) =>
    new Set((idx.outgoing.get(id) ?? []).map((e) => e.type + ' → ' + e.to))
  for (const n of after.graph.items) {
    const prev = a.nodes.get(n.id)
    if (!prev || !relevant(n)) continue
    const diff: string[] = []
    if (prev.cost !== n.cost) diff.push('Komplexität ' + prev.cost + ' → ' + n.cost)
    if (prev.shape !== n.shape || prev.params !== n.params || prev.returns !== n.returns)
      diff.push('Struktur oder Signatur geändert')
    const p = deps(a, n.id),
      q = deps(b, n.id)
    for (const v of p) if (!q.has(v)) diff.push('− ' + v)
    for (const v of q) if (!p.has(v)) diff.push('+ ' + v)
    if (!diff.length && (isFunction(n.kind) || n.kind === 'file') && body(n, linesA) !== body(n, linesB))
      diff.push('Quelltext geändert')
    if (diff.length)
      changes.push({
        status: 'changed',
        after: n,
        before: prev,
        label: n.name,
        detail: diff.join(' · '),
      })
  }
  const cycles = new Set(
    before.graph.findings.filter((f) => f.title === 'Importzyklus').map((f) => f.detail),
  )
  for (const f of after.graph.findings)
    if (f.title === 'Importzyklus' && !cycles.has(f.detail))
      changes.unshift({
        status: 'added',
        label: 'Neuer Importzyklus',
        detail: f.detail,
        after: b.nodes.get(f.id),
      })
  return changes
}
