import {
  dir,
  base,
  isFunction,
  lookup,
  type Item,
  type Graph,
  type Edge,
  type Index,
  type Rel,
  type Kind,
  type Confidence,
} from '../analysis/model'
import { impact, type Snapshot } from '../analysis/inspect'

export const views = {
  architecture: 'Architektur',
  dependencies: 'Abhängigkeiten',
  calls: 'Aufrufgraph',
  flow: 'Datenfluss',
  components: 'Komponenten',
  events: 'Ereignisse',
  api: 'API-Karte',
  database: 'Datenbank',
  css: 'CSS-Struktur',
  treemap: 'Treemap',
  impact: 'Auswirkungen',
}
export type View = keyof typeof views
export type Detail = 'modules' | 'files' | 'symbols'
export type Options = {
  view: View
  detail: Detail
  focus: string
  expanded: string[]
  hidden: Kind[]
  relations: Rel[]
  cert: Confidence[]
  isolates: boolean
  folder: string
  impactRoot: string
}
export type Diff = 'added' | 'removed' | 'changed'
export type Link = Edge & { count: number; types: Rel[]; change?: Diff }
export type Visual = {
  nodes: Item[]
  edges: Link[]
  omitted: number
  hiddenEdges: number
  groups: Map<string, Item[]>
  changes?: Map<string, Diff>
}
// File comparison is the union of actual imports in both revisions.
export function diffGraph(now: Snapshot, base: Snapshot, opt: Options): Visual {
  const current = now.graph.items.filter((n) => n.kind === 'file')
  const previous = base.graph.items.filter((n) => n.kind === 'file')
  const items = new Map([...previous, ...current].map((n) => [n.id, n]))
  const oldFiles = new Map(base.sources.map((f) => [f.path, f.code]))
  const newFiles = new Map(now.sources.map((f) => [f.path, f.code]))
  const changes = new Map<string, Diff>()
  for (const id of items.keys()) {
    if (!newFiles.has(id)) changes.set(id, 'removed')
    else if (!oldFiles.has(id)) changes.set(id, 'added')
    else if (newFiles.get(id) !== oldFiles.get(id)) changes.set(id, 'changed')
  }
  const imports = (s: Snapshot) =>
    new Map(
      s.graph.edges
        .filter(
          (e) =>
            e.type === 'imports' &&
            items.has(e.from) &&
            items.has(e.to) &&
            !opt.relations.includes('imports') &&
            !opt.cert.includes(e.confidence),
        )
        .map((e) => [e.from + '\0' + e.to, e]),
    )
  const a = imports(base),
    b = imports(now)
  const links: Link[] = []
  for (const [key, e] of new Map([...a, ...b])) {
    const change: Diff | undefined = !a.has(key) ? 'added' : !b.has(key) ? 'removed' : undefined
    if (change && !changes.has(e.from)) changes.set(e.from, 'changed')
    links.push({ ...e, count: 1, types: [e.type], change })
  }
  const files = [...items.values()]
    .filter((n) => n.path.startsWith(opt.folder) && !opt.hidden.includes('file'))
    .sort((a, b) => Number(changes.has(b.id)) - Number(changes.has(a.id)))
  const nodes = files.slice(0, 90),
    visible = new Set(nodes.map((n) => n.id))
  const edges = links.filter((e) => visible.has(e.from) && visible.has(e.to))
  return {
    nodes,
    edges: edges.slice(0, 190),
    omitted: files.length - nodes.length,
    hiddenEdges: Math.max(0, edges.length - 190),
    changes,
    groups: new Map(),
  }
}
export const initial: Options = {
  view: 'architecture',
  detail: 'files',
  focus: '',
  expanded: [],
  hidden: [],
  relations: [],
  cert: [],
  isolates: false,
  folder: '',
  impactRoot: '',
}
const rels: Partial<Record<View, Rel[]>> = {
  dependencies: ['imports', 'declares', 'links'],
  calls: ['calls', 'extends'],
  flow: ['data', 'reads', 'requests', 'query', 'handles', 'renders'],
  components: ['renders', 'extends'],
  events: ['triggers', 'listens'],
  api: ['requests', 'handles'],
  database: ['query', 'foreign'],
  css: ['styles'],
}
export const fileParent = (n: Item) => (n.parent ? n.path : n.id)
export function groupKey(path: string) {
  const d = dir(path).split('/')
  return d.slice(0, ['src', 'app', 'lib', 'packages', 'apps'].includes(d[0]) ? 2 : 1).join('/') || '.'
}
export function project(g: Graph, idx: Index, opt: Options): Visual {
  const { view, detail } = opt
  const nodes = new Map<string, Item>(),
    groups = new Map<string, Item[]>(),
    edges: Edge[] = []
  const files = g.items.filter((n) => n.kind === 'file')
  const segments =
    view === 'architecture' && files.length === 1 && detail === 'symbols' && g.items.length > 75
  const segmentSize = 36
  const add = (n: Item) => nodes.set(n.id, n)
  const allowed = (e: Edge) => !opt.relations.includes(e.type) && !opt.cert.includes(e.confidence)
  function contain(a: string, b: string, n: Item) {
    edges.push({ from: a, to: b, type: 'contains', path: n.path, line: n.line, confidence: 'exact' })
  }
  if (view === 'treemap') files.forEach(add)
  else if (segments) {
    // Partition one large file by source order. Only evidenced relations cross the groups.
    const real = g.items
      .filter((n) => n.parent && n.kind !== 'parameter')
      .sort((a, b) => a.line - b.line || a.col - b.col)
    const bySymbol = new Map<string, string>()
    const size = Math.max(segmentSize, Math.ceil(real.length / 18))
    const focus = idx.nodes.get(opt.focus)
    const target = focus?.kind === 'parameter' ? focus.parent : opt.focus
    let opened = opt.expanded.find((id) => id.startsWith('segment:'))
    if (!opened && target && target !== files[0].id) {
      const hit = real.findIndex((n) => n.id === target)
      if (hit >= 0) opened = 'segment:' + Math.floor(hit / size)
    }
    if (real.length <= size) opened = 'segment:0'
    for (let i = 0; i < real.length; i += size) {
      const batch = real.slice(i, i + size)
      const id = 'segment:' + Math.floor(i / size)
      const line = batch[0].line,
        last = Math.max(...batch.map((n) => n.end))
      groups.set(id, batch)
      if (opened) {
        if (id !== opened) continue
        for (const n of batch) {
          add(n)
          bySymbol.set(n.id, n.id)
        }
        if (focus?.kind === 'parameter' && focus.parent && bySymbol.has(focus.parent)) {
          add(focus)
          bySymbol.set(focus.id, focus.id)
          contain(focus.parent, focus.id, focus)
        }
      } else {
        for (const n of batch) bySymbol.set(n.id, id)
        add({
          id,
          name: 'L' + line + ' bis ' + last,
          kind: 'folder',
          path: files[0].path,
          line,
          end: last,
          cost: batch.reduce((s, n) => s + n.cost, 0),
          col: 1,
          meta: batch.length + ' Symbole',
        })
      }
    }
    if (!nodes.size) add(files[0])
    for (const e of g.edges) {
      const from = bySymbol.get(e.from),
        to = bySymbol.get(e.to)
      if (from && to && from !== to) edges.push({ ...e, from, to })
    }
    if (opened)
      for (const n of nodes.values()) if (n.parent && nodes.has(n.parent)) contain(n.parent, n.id, n)
  } else if (view === 'architecture') {
    const grouping = detail === 'modules'
    const groupOf = new Map<string, string>()
    const selected = idx.nodes.get(opt.focus)
    const detailPath = selected?.path
    const showAll = files.length === 1 || g.items.length < 55
    for (const file of files) {
      const group = groupKey(file.path)
      if (grouping && !opt.expanded.includes('dir:' + group)) {
        const key = 'dir:' + group
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key)!.push(file)
        groupOf.set(file.path, key)
        continue
      }
      add(file)
      const opened =
        opt.expanded.includes(file.path) ||
        (detail === 'symbols' && (showAll || file.path === detailPath || !detailPath))
      if (opened) {
        for (const child of idx.byFile.get(file.path) ?? []) {
          if (
            !child.parent ||
            (['parameter', 'element', 'event', 'config'].includes(child.kind) &&
              child.id !== opt.focus &&
              files.length !== 1) ||
            (child.kind === 'variable' && child.parent !== file.path && child.id !== opt.focus)
          )
            continue
          add(child)
          contain(nodes.has(child.parent) ? child.parent : file.id, child.id, child)
        }
      }
    }
    for (const [id, members] of groups) {
      const path = id.slice(4)
      add({
        id,
        name: path === '.' ? 'Projektstamm' : base(path),
        kind: 'folder',
        path,
        line: 1,
        end: members.reduce((s, n) => s + n.end, 0),
        cost: members.reduce((s, n) => s + n.cost, 0),
        col: 1,
        meta: members.length + ' Dateien',
      })
    }
    const reduce = (id: string) =>
      groupOf.get(id) ??
      (nodes.has(id) ? id : groupOf.get(idx.nodes.get(id)?.path ?? '') || idx.nodes.get(id)?.path || id)
    for (const e of g.edges) {
      if (e.type === 'imports' && idx.nodes.get(e.to)?.kind === 'file') {
        const from = reduce(e.from),
          to = reduce(e.to)
        if (from !== to) edges.push({ ...e, from, to })
      } else if (
        [
          'calls',
          'extends',
          'renders',
          'query',
          'styles',
          'reads',
          'data',
          'triggers',
          'listens',
          'exports',
          'requests',
          'handles',
        ].includes(e.type)
      ) {
        if (!nodes.has(e.from) && !nodes.has(e.to)) continue
        if (!idx.nodes.get(e.to)?.parent && !nodes.has(e.to)) continue
        const from = reduce(e.from),
          to = reduce(e.to)
        if (from !== to && (from !== idx.nodes.get(e.from)?.path || to !== idx.nodes.get(e.to)?.path))
          edges.push({ ...e, from, to })
      }
    }
  } else if (view === 'impact') {
    const root = idx.nodes.get(opt.impactRoot)
    if (root) {
      add(root)
      for (const hit of impact(root.id, idx).values()) {
        const n = idx.nodes.get(hit.id)
        if (n) {
          add(n)
          edges.push({ ...hit.edge, from: n.id, to: hit.next })
        }
      }
    }
  } else {
    const baseTypes = rels[view] ?? []
    for (const e of g.edges)
      if (
        baseTypes.includes(e.type) &&
        (view !== 'dependencies' || e.type !== 'declares' || idx.nodes.has(e.to))
      )
        edges.push(e)
    if (view === 'events' || view === 'api' || view === 'database') {
      const seed = new Set(edges.flatMap((e) => [e.from, e.to]))
      const walked = new Set<string>()
      const related = lookup(g.edges, (e) => (view === 'database' ? e.to : e.from))
      for (let depth = 0; depth < 8; depth++) {
        const next: string[] = []
        for (const key of seed)
          if (!walked.has(key))
            for (const e of related.get(key) ?? [])
              if (['calls', 'requests', 'handles', 'query', 'foreign'].includes(e.type)) {
                edges.push(e)
                next.push(view === 'database' ? e.from : e.to)
              }
        for (const key of seed) walked.add(key)
        seed.clear()
        for (const id of next) seed.add(id)
      }
    }
    if (
      view === 'components' ||
      view === 'calls' ||
      view === 'css' ||
      view === 'database' ||
      view === 'events'
    ) {
      for (const n of g.items) {
        if (
          (view === 'components' && n.kind === 'component') ||
          (view === 'calls' && isFunction(n.kind)) ||
          (view === 'database' && n.kind === 'table') ||
          (view === 'events' && n.kind === 'event')
        )
          add(n)
        if (view === 'css' && ['selector', 'media', 'property'].includes(n.kind)) {
          add(n)
          if (n.parent) {
            const p = idx.nodes.get(n.parent)!
            add(p)
            contain(p.id, n.id, n)
          }
        }
      }
    }
    for (const e of edges) {
      add(idx.nodes.get(e.from)!)
      add(idx.nodes.get(e.to)!)
    }
  }
  const unique = new Map<string, Link>(),
    degree = new Map<string, number>()
  for (const e of edges) {
    if (!allowed(e) || !nodes.has(e.from) || !nodes.has(e.to)) continue
    const key = [e.from, e.to, e.confidence].join('\0')
    const prev = unique.get(key)
    if (prev) {
      if (!prev.types.includes(e.type)) prev.types.push(e.type)
      if (prev.line !== e.line || prev.type !== e.type) prev.count++
      continue
    }
    unique.set(key, { ...e, count: 1, types: [e.type] })
    for (const id of [e.from, e.to]) degree.set(id, (degree.get(id) ?? 0) + 1)
  }
  let visible = [...nodes.values()].filter(
    (n) => !opt.hidden.includes(n.kind) && (!opt.folder || n.path.startsWith(opt.folder)),
  )
  if (
    !segments &&
    !opt.isolates &&
    unique.size > 0 &&
    view !== 'treemap' &&
    view !== 'impact' &&
    visible.some((n) => degree.has(n.id))
  )
    visible = visible.filter((n) => degree.has(n.id) || opt.expanded.includes(n.id))
  const max =
    view === 'treemap' ? 600 : segments ? 36 : view === 'architecture' && detail === 'symbols' ? 54 : 90
  const omitted = Math.max(0, visible.length - max)
  if (omitted) {
    const hot = new Set([opt.focus, opt.impactRoot])
    for (const e of unique.values())
      if (e.type !== 'contains' && (e.from === opt.focus || e.to === opt.focus)) {
        hot.add(e.from)
        hot.add(e.to)
      }
    const score = (n: Item) =>
      n.id === opt.focus || n.id === opt.impactRoot
        ? Infinity
        : (hot.has(n.id) ? 1e5 : 0) + (degree.get(n.id) || 0) + n.end * 0.00001
    visible = visible.sort((a, b) => score(b) - score(a)).slice(0, max)
  }
  const show = new Set(visible.map((n) => n.id))
  const selected = [...unique.values()].filter((e) => show.has(e.from) && show.has(e.to))
  if (selected.length > 190)
    selected.sort(
      (a, b) => Number([b.from, b.to].includes(opt.focus)) - Number([a.from, a.to].includes(opt.focus)),
    )
  return {
    nodes: visible,
    edges: selected.slice(0, 190),
    omitted,
    hiddenEdges: Math.max(0, selected.length - 190),
    groups,
  }
}
