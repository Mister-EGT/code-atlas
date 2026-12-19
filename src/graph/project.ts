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
import { cluster, domain, type levels } from './clusters'
import { compare, impact, type Snapshot } from '../analysis/inspect'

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
export type Detail = keyof typeof levels
export type Options = {
  diffKind?: Kind | 'all'
  reveal?: string
  drill?: string[]
  subset?: string[]
  trace?: Edge[]
  compact?: boolean
  manual?: Record<string, string[]>
  pinned?: string[]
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
  if (opt.diffKind && opt.diffKind !== 'file') return symbolComparison(now, base, opt)
  const current = now.graph.items.filter((n) => n.kind === 'file')
  const previous = base.graph.items.filter((n) => n.kind === 'file')
  const items = new Map([...previous, ...current].map((n) => [n.id, n]))
  const previousById = new Map(previous.map((n) => [n.id, n]))
  const oldFiles = new Map(base.sources.map((f) => [f.path, f.code]))
  const newFiles = new Map(now.sources.map((f) => [f.path, f.code]))
  const changes = new Map<string, Diff>()
  for (const id of items.keys()) {
    if (!newFiles.has(id)) changes.set(id, 'removed')
    else if (!oldFiles.has(id)) changes.set(id, 'added')
    else if (newFiles.get(id) !== oldFiles.get(id)) {
      const prev = previousById.get(id)
      if (!prev?.fingerprint || prev.fingerprint !== items.get(id)?.fingerprint)
        changes.set(id, 'changed')
    }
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
  const visible = new Set(files.map((n) => n.id))
  return cluster(
    {
      nodes: files,
      edges: links.filter((e) => visible.has(e.from) && visible.has(e.to)),
      omitted: 0,
      hiddenEdges: 0,
      changes,
      groups: new Map(),
    },
    opt,
  )
}
function symbolComparison(now: Snapshot, base: Snapshot, opt: Options): Visual {
  const items = new Map([...base.graph.items, ...now.graph.items].map((n) => [n.id, n]))
  const changes = new Map<string, Diff>()
  const chosen = new Set<string>()
  const eligible = (n?: Item) =>
    !!n &&
    !opt.hidden.includes(n.kind) &&
    (!opt.folder || n.path.startsWith(opt.folder)) &&
    (opt.diffKind === 'all' || opt.diffKind === n.kind)
  for (const change of compare(base, now)) {
    const a = change.before,
      b = change.after
    if (!eligible(a) && !eligible(b)) continue
    if (a) {
      chosen.add(a.id)
      changes.set(a.id, a.id === b?.id ? 'changed' : 'removed')
    }
    if (b) {
      chosen.add(b.id)
      changes.set(b.id, a?.id === b.id ? 'changed' : 'added')
    }
  }
  const links = (s: Snapshot) =>
    new Map(
      s.graph.edges
        .filter((e) => !opt.cert.includes(e.confidence) && !opt.relations.includes(e.type))
        .map((e) => [[e.from, e.to, e.type, e.confidence, e.label].join('\0'), e]),
    )
  const old = links(base),
    current = links(now)
  const seen = new Set(chosen),
    edges: Link[] = []
  for (const [key, e] of new Map([...old, ...current])) {
    if (!chosen.has(e.from) && !chosen.has(e.to)) continue
    if (!eligible(items.get(e.from)) || !eligible(items.get(e.to))) continue
    edges.push({
      ...e,
      count: 1,
      types: [e.type],
      change: !current.has(key) ? 'removed' : !old.has(key) ? 'added' : undefined,
    })
    seen.add(e.from)
    seen.add(e.to)
  }
  const nodes = Array.from(seen, (id) => items.get(id)!).filter(Boolean)
  return cluster({ nodes, edges, changes, groups: new Map(), omitted: 0, hiddenEdges: 0 }, opt)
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
  flow: [
    'writes',
    'mutates',
    'returns',
    'callback',
    'data',
    'reads',
    'requests',
    'query',
    'handles',
    'renders',
  ],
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
    view === 'architecture' &&
    files.length === 1 &&
    detail === 'symbols' &&
    (g.items.length > 75 || !!Object.keys(opt.manual ?? {}).length)
  const segmentSize = 36
  const add = (n: Item) => nodes.set(n.id, n)
  const allowed = (e: Edge) => !opt.relations.includes(e.type) && !opt.cert.includes(e.confidence)
  function contain(a: string, b: string, n: Item) {
    edges.push({ from: a, to: b, type: 'contains', path: n.path, line: n.line, confidence: 'exact' })
  }
  if (opt.subset) {
    const wanted = new Set(opt.subset)
    for (const id of wanted) {
      const n = idx.nodes.get(id)
      if (n) add(n)
    }
    for (const e of opt.trace ?? g.edges) if (wanted.has(e.from) && wanted.has(e.to)) edges.push(e)
  } else if (view === 'treemap') files.forEach(add)
  else if (segments) {
    // Partition one large file by source order. Only evidenced relations cross the groups.
    let real = g.items
      .filter((n) => n.parent && n.kind !== 'parameter')
      .sort((a, b) => a.line - b.line || a.col - b.col)
    const bySymbol = new Map<string, string>()
    const size = Math.max(segmentSize, Math.ceil(real.length / 18))
    const named = new Map<string, string>()
    for (const [name, ids] of Object.entries(opt.manual ?? {}))
      for (const id of ids) named.set(id, name + ' · manuell')
    const byDomain = lookup(
      real,
      (n) => named.get(n.id) ?? (domain(n) ? domain(n) + ' · automatisch' : ''),
    )
    const batches = [...byDomain].flatMap(([title, group]) =>
      Array.from({ length: Math.ceil(group.length / size) }, (_, j) => ({
        title,
        batch: group.slice(j * size, j * size + size),
      })),
    )
    const focus = idx.nodes.get(opt.focus)
    const target = focus?.kind === 'parameter' ? focus.parent : opt.focus
    let opened = opt.expanded.find((id) => id.startsWith('segment:'))
    if (!opened && target && target !== files[0].id) {
      const hit = batches.findIndex((g) => g.batch.some((n) => n.id === target))
      if (hit >= 0) opened = 'segment:' + hit
    }
    if (batches.length === 1 && !Object.keys(opt.manual ?? {}).length) opened = 'segment:0'
    for (const [pos, { title, batch }] of batches.entries()) {
      const id = 'segment:' + pos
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
          name: title || 'L' + line + ' bis ' + last,
          tags: title ? [title] : [],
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
    const grouping = ['modules', 'folders', 'services', 'project'].includes(detail)
    const roots = files
      .filter((f) => f.name === 'package.json')
      .map((f) => dir(f.path))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
    const groupOf = new Map<string, string>()
    const selected = idx.nodes.get(opt.focus)
    const detailPath = selected?.path
    const showAll = files.length === 1 || g.items.length < 55
    for (const file of files) {
      const group =
        detail === 'project'
          ? '.'
          : detail === 'services'
            ? (roots.find((r) => file.path.startsWith(r + '/')) ??
              file.path.match(/^(?:apps|packages|services)\/[^/]+/)?.[0] ??
              '.')
            : detail === 'folders'
              ? dir(file.path) || '.'
              : groupKey(file.path)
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
        (['classes', 'symbols', 'evidence'].includes(detail) &&
          (showAll || file.path === detailPath || !detailPath))
      if (opened) {
        for (const child of idx.byFile.get(file.path) ?? []) {
          if (
            !child.parent ||
            (detail === 'classes' && !['class', 'component', 'interface'].includes(child.kind)) ||
            (detail !== 'evidence' &&
              ((['parameter', 'element', 'event', 'config'].includes(child.kind) &&
                child.id !== opt.focus &&
                files.length !== 1) ||
                (child.kind === 'variable' && child.parent !== file.path && child.id !== opt.focus)))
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
          'callback',
          'mutates',
          'writes',
          'returns',
          'listens',
          'exports',
          'requests',
          'handles',
        ].includes(e.type)
      ) {
        if (detail === 'evidence' && (nodes.has(e.from) || nodes.has(e.to))) {
          const a = idx.nodes.get(e.from),
            b = idx.nodes.get(e.to)
          if (a && b) {
            add(a)
            add(b)
            edges.push(e)
          }
          continue
        }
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
    !opt.subset &&
    !segments &&
    !opt.isolates &&
    unique.size > 0 &&
    view !== 'treemap' &&
    view !== 'impact' &&
    visible.some((n) => degree.has(n.id))
  )
    visible = visible.filter((n) => degree.has(n.id) || opt.expanded.includes(n.id))
  const show = new Set(visible.map((n) => n.id))
  const selected = [...unique.values()].filter((e) => show.has(e.from) && show.has(e.to))
  return cluster({ nodes: visible, edges: selected, omitted: 0, hiddenEdges: 0, groups }, opt)
}
