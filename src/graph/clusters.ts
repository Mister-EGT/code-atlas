import { dir, base, fingerprint, type Item } from '../analysis/model'
import type { Visual, Link, Options } from './project'
export const levels = {
  project: 'Projekt',
  services: 'Anwendungen',
  modules: 'Module',
  folders: 'Verzeichnisse',
  files: 'Dateien',
  classes: 'Klassen & UI',
  symbols: 'Symbole',
  evidence: 'Belegstellen',
}
export function domain(n: Item) {
  const name = n.qualified ?? n.name
  for (const [label, re] of [
    ['Dateisystem', /fileSystem|fileHandle|readFile|writeFile|mkdir|readdir|unlink|^fs[A-Z_]|vfs/i],
    ['Fensterverwaltung', /window|taskbar|maximize|minimize|snapWindow/i],
    ['Pakete', /package|pacman|installPkg|pkg[A-Z_]|installApp/i],
    ['Persistenz', /storage|indexedDB|persist|saveState|loadState/i],
    ['Netzwerk', /fetch|request|http|socket|download/i],
  ] as const)
    if (re.test(name)) return label
  return ''
}
// Cluster by common path, then split oversized siblings. Opening a group applies the
// projection to precisely its original ids. No synthetic intra-group edges are drawn.
export function cluster(v: Visual, opt: Options): Visual {
  let { nodes, edges } = v
  const { groups, changes } = v
  if (opt.drill) {
    const included = new Set(opt.drill)
    nodes = nodes.filter((n) => included.has(n.id))
    edges = edges.filter((e) => included.has(e.from) && included.has(e.to))
  }
  const dense = edges.length > 260
  const max = opt.view === 'treemap' ? 400 : dense ? 16 : 82
  if (nodes.length <= max) return { ...v, nodes, edges }
  const part = Math.max(
    2,
    Math.ceil(nodes.length / (dense ? 12 : Math.min(32, Math.ceil(Math.sqrt(nodes.length))))),
  )
  const sorted = [...nodes].sort(
    (a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.name.localeCompare(b.name),
  )
  const project = new Map<string, string>(),
    result: Item[] = []
  const append = (batch: Item[]) => {
    if (batch.length === 1) {
      result.push(batch[0])
      return
    }
    if (opt.reveal && batch.some((m) => m.id === opt.reveal)) {
      const found = batch.find((m) => m.id === opt.reveal)!
      result.push(found)
      batch = batch.filter((m) => m.id !== found.id)
      if (batch.length === 1) {
        result.push(batch[0])
        return
      }
    }
    const first = batch[0],
      last = batch.at(-1)!
    const id = 'cluster:' + fingerprint(batch.map((n) => n.id).join('\0'))
    const same = dir(first.path) === dir(last.path)
    const name = same
      ? (base(dir(first.path)) || first.name) + ' · ' + first.name + ' … ' + last.name
      : base(dir(first.path) || first.path) + ' → ' + base(dir(last.path) || last.path)
    const node: Item = {
      id,
      kind: 'folder',
      path: dir(first.path),
      name,
      line: 1,
      end: 0,
      cost: 0,
      col: 1,
      meta: batch.length + ' Elemente · Gruppe',
    }
    for (const n of batch) {
      project.set(n.id, id)
      node.end += n.end
      node.cost += n.cost
    }
    if (changes && batch.some((n) => changes.has(n.id)))
      changes.set(
        id,
        batch.every((n) => changes.get(n.id) === changes.get(first.id))
          ? changes.get(first.id)!
          : 'changed',
      )
    groups.set(id, batch)
    result.push(node)
  }
  for (let i = 0; i < sorted.length;) {
    let j = Math.min(sorted.length, i + part)
    if (j < sorted.length && dir(sorted[j - 1].path) === dir(sorted[j].path)) {
      let p = j - 1
      while (p > i && dir(sorted[p - 1].path) === dir(sorted[j].path)) p--
      if (p - i >= part / 2) j = p
    }
    append(sorted.slice(i, j))
    i = j
  }
  const bundles = new Map<string, Link>()
  for (const e of edges) {
    const from = project.get(e.from) ?? e.from,
      to = project.get(e.to) ?? e.to
    if (from === to) continue
    const key = [from, to, e.confidence, e.change].join('\0'),
      prev = bundles.get(key)
    if (prev) {
      prev.count += e.count
      prev.types = [...new Set([...prev.types, ...e.types])]
    } else bundles.set(key, { ...e, from, to, evidence: 'projection' })
  }
  return { ...v, nodes: result, edges: [...bundles.values()] }
}
