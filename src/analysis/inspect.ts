import {
  dir,
  indexGraph,
  isFunction,
  lookup,
  fingerprint,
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
  const structural = (n: Item, lines: ReturnType<typeof source>) =>
    n.kind + '|' + (n.fingerprint ?? fingerprint(body(n, lines)))
  const sameName = (n: Item) => [n.path, n.kind, n.qualified ?? n.name, n.script].join('|')
  const eligible = (n: Item) => isFunction(n.kind) || n.kind === 'file' || n.kind === 'class'
  const byName = lookup(added, sameName),
    previousNames = lookup(old, sameName)
  const oldBodies = lookup(old.filter(eligible), (n) => structural(n, linesA))
  const addedBodies = new Map<string, Item[]>()
  for (const n of added)
    if (eligible(n)) {
      const k = structural(n, linesB)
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
    const same = byName.get(sameName(n))
    if (
      same?.length === 1 &&
      previousNames.get(sameName(n))?.length === 1 &&
      !consumed.has(same[0].id)
    ) {
      const next = same[0]
      consumed.add(next.id)
      changes.push({
        before: n,
        after: next,
        label: n.qualified || n.name,
        status: 'changed',
        detail:
          'Signatur geändert · ' +
          (n.params ?? '') +
          ' → ' +
          (next.params ?? '') +
          (n.exported ? ' · Öffentliche Schnittstelle' : '') +
          ' · Komplexität ' +
          n.cost +
          ' → ' +
          next.cost,
      })
      continue
    }
    const k = structural(n, linesA)
    const matches = eligible(n) && oldBodies.get(k)?.length === 1 ? addedBodies.get(k) : undefined
    const next = matches?.length === 1 && !consumed.has(matches[0].id) ? matches[0] : undefined
    if (next) consumed.add(next.id)
    changes.push({
      before: n,
      after: next,
      status: next ? 'moved' : 'removed',
      label: n.name + (next ? ' → ' + next.name : ''),
      detail: next
        ? 'Vermutlich umbenannt oder verschoben. ' + n.path + ' → ' + next.path
        : (n.exported ? 'Öffentliche Schnittstelle entfernt · ' : '') + n.path,
    })
  }
  for (const n of added)
    if (!consumed.has(n.id)) changes.push({ status: 'added', after: n, label: n.name, detail: n.path })
  const deps = (idx: Index, id: string) =>
    new Set(
      (idx.outgoing.get(id) ?? []).map((e) => {
        const target = idx.nodes.get(e.to)
        return (
          e.type +
          ' → ' +
          (target ? target.path + ' · ' + (target.qualified ?? target.name) : e.to) +
          ' · ' +
          e.confidence +
          (e.label ? ' · ' + e.label : '')
        )
      }),
    )
  for (const n of after.graph.items) {
    const prev = a.nodes.get(n.id)
    if (!prev || !relevant(n)) continue
    const diff: string[] = []
    if (prev.cost !== n.cost) diff.push('Komplexität ' + prev.cost + ' → ' + n.cost)
    if (prev.exported !== n.exported) diff.push(n.exported ? 'Jetzt öffentlich' : 'Export entfernt')
    if (
      prev.shape?.replace(/\s+/g, '') !== n.shape?.replace(/\s+/g, '') ||
      prev.signature !== n.signature ||
      (!n.fingerprint && (prev.params !== n.params || prev.returns !== n.returns))
    )
      diff.push('Struktur oder Signatur geändert')
    const p = deps(a, n.id),
      q = deps(b, n.id)
    for (const v of p) if (!q.has(v)) diff.push('− ' + v)
    for (const v of q) if (!p.has(v)) diff.push('+ ' + v)
    if (
      !diff.length &&
      (isFunction(n.kind) || n.kind === 'file' || n.kind === 'variable') &&
      structural(prev, linesA) !== structural(n, linesB)
    )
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
  const moves = changes.filter(
    (c) => c.status === 'moved' && c.before && c.after && dir(c.before.path) !== dir(c.after.path),
  )
  for (const reverse of [false, true]) {
    for (const [path, group] of lookup(moves, (c) => dir((reverse ? c.after : c.before)!.path))) {
      const other = new Set(group.map((c) => dir((reverse ? c.before : c.after)!.path)))
      if (other.size > 1)
        changes.push({
          status: 'changed',
          label: 'Modul ' + (path || '.'),
          detail:
            (reverse ? 'Mögliche Zusammenführung aus ' : 'Mögliche Aufteilung auf ') +
            [...other].join(', '),
          after: group[0].after,
          before: group[0].before,
        })
    }
  }
  return changes
}
