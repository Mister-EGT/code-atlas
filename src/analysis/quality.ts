import {
  indexGraph,
  isFunction,
  lang,
  type Graph,
  type Source,
  type Unit,
  type Item,
  type Edge,
} from './model'

// Iterative Kosaraju avoids the JS call-stack ceiling on long chains.
export function cycles(edges: Edge[]) {
  const f = new Map<string, string[]>(),
    r = new Map<string, string[]>()
  for (const { from, to } of edges) {
    if (!f.has(from)) f.set(from, [])
    if (!r.has(to)) r.set(to, [])
    f.get(from)!.push(to)
    r.get(to)!.push(from)
  }
  const seen = new Set<string>(),
    order: string[] = []
  for (const root of f.keys()) {
    const stack: [string, boolean][] = [[root, false]]
    while (stack.length) {
      const [id, finish] = stack.pop()!
      if (finish) {
        order.push(id)
        continue
      }
      if (seen.has(id)) continue
      seen.add(id)
      stack.push([id, true])
      for (const next of f.get(id) ?? []) if (!seen.has(next)) stack.push([next, false])
    }
  }
  seen.clear()
  const components: string[][] = []
  for (const root of order.reverse()) {
    if (seen.has(root)) continue
    const group: string[] = [],
      stack = [root]
    while (stack.length) {
      const id = stack.pop()!
      if (seen.has(id)) continue
      group.push(id)
      seen.add(id)
      for (const next of r.get(id) ?? []) stack.push(next)
    }
    if (group.length > 1 || f.get(root)?.includes(root)) components.push(group)
  }
  return components
}
export function quality(g: Graph, units: Unit[], sources: Source[]) {
  const idx = indexGraph(g)
  const files = new Map(sources.map((s) => [s.path, s.code.split('\n')]))
  const imports = g.edges.filter((e) => e.type === 'imports' && files.has(e.to))
  const groups = cycles(imports)
  const issue = (
    n: Item,
    title: string,
    detail: string,
    level: 'info' | 'warn' = 'info',
    line = n.line,
    related?: string[],
  ) => g.findings.push({ id: n.id, title, detail, level, line, related })
  for (const group of groups) {
    const set = new Set(group)
    const edge = imports.find((e) => e.from === group[0] && set.has(e.to))!
    issue(
      idx.nodes.get(group[0])!,
      'Importzyklus',
      group.slice().sort().join(', '),
      'warn',
      edge.line,
      group,
    )
  }
  const dup = new Map<string, Item>()
  const entries = new Set(g.info.entries)
  const called = new Set(
    g.edges.filter((e) => e.type === 'calls' && e.confidence !== 'open').map((e) => e.to),
  )
  const visited = new Set<string>()
  for (const n of g.items) {
    const incoming = idx.incoming.get(n.id) ?? [],
      out = idx.outgoing.get(n.id) ?? []
    const incomingFiles = new Set(incoming.filter((e) => e.type === 'imports').map((e) => e.from)).size
    if (n.kind === 'file') {
      const degree = new Set(out.filter((e) => e.type === 'imports').map((e) => e.to)).size
      if (n.end > 800) issue(n, 'Große Datei', n.end + ' Zeilen, Richtwert 800.', 'warn')
      if (degree >= 12)
        issue(n, 'Hohe Kopplung', degree + ' verschiedene Importziele, Richtwert 12.', 'warn')
      if (incomingFiles >= Math.max(5, Math.ceil(files.size * 0.3)))
        issue(n, 'Zentrale Abhängigkeit', incomingFiles + ' importierende Dateien.')
      if (
        files.size > 1 &&
        !incomingFiles &&
        !degree &&
        !entries.has(n.id) &&
        ['JavaScript', 'TypeScript', 'JSX', 'TSX', 'Python'].includes(lang(n.path)) &&
        !g.info.configs.includes(n.path)
      )
        issue(
          n,
          'Möglicherweise isoliert',
          'Keine statischen Imports in beide Richtungen. Routing und externe Einstiegspunkte prüfen.',
        )
      if ((idx.children.get(n.id)?.filter((i) => isFunction(i.kind)).length ?? 0) > 30)
        issue(n, 'Modularisierung prüfen', 'Über 30 eigenständige Funktionen in einer Datei.')
    }
    if (!isFunction(n.kind)) continue
    if (n.cost > 10)
      issue(n, 'Hohe Komplexität', 'Zyklomatische Komplexität ' + n.cost + ', Richtwert 10.', 'warn')
    if (
      !n.exported &&
      !n.meta &&
      !incoming.some((e) => e.from !== n.id) &&
      n.kind === 'function' &&
      !['main', 'setup', 'default'].includes(n.name) &&
      !n.name.startsWith('_')
    )
      issue(
        n,
        'Möglicherweise ungenutzt',
        'Keine aufgelöste Referenz. Dynamische Aufrufe, Dekoratoren und Frameworks prüfen.',
      )
    if (n.end - n.line >= 5) {
      const body = files.get(n.path)?.slice(n.line, n.end).join('\n').replace(/\s+/g, ' ').trim() ?? ''
      const other = dup.get(body)
      if (body.length >= 90 && other)
        issue(
          n,
          'Ähnliche Implementierung',
          'Text ab der zweiten Zeile entspricht ' + other.path + ' L' + other.line + '.',
          'info',
          n.line,
          [other.id],
        )
      else if (body.length >= 90) dup.set(body, n)
    }
    if (called.has(n.id) || visited.has(n.id)) continue
    const todo: string[][] = [[n.id]]
    while (todo.length) {
      const path = todo.pop()!,
        id = path.at(-1)!
      if (visited.has(id)) continue
      visited.add(id)
      if (path.length >= 9) {
        issue(
          n,
          'Tiefe Aufrufkette',
          path.map((id) => idx.nodes.get(id)!.name).join(' → '),
          'info',
          n.line,
          path,
        )
        break
      }
      for (const e of idx.outgoing.get(id) ?? [])
        if (e.type === 'calls' && e.confidence !== 'open' && !path.includes(e.to))
          todo.push([...path, e.to])
    }
  }
  for (const u of units)
    if (['JavaScript', 'TypeScript', 'TSX', 'JSX'].includes(lang(u.path)))
      for (const b of u.imports)
        if (b.local && !b.used && !b.reexport)
          issue(
            u.items[0],
            'Import prüfen',
            b.local +
              ' aus ' +
              b.source +
              ' ohne erkannte Nutzung. Typverweise und indirekte Nutzung prüfen.',
            'info',
            b.line,
          )
  const severity = { error: 0, warn: 1, info: 2 }
  g.findings.sort((a, b) => severity[a.level] - severity[b.level])
}
