import type { Edge, Graph, Unit } from './model'
import { base, lookup } from './model'
// Reuse proven file-local and import-bound relations. Edges involving virtual
// endpoints, SQL, style lookup or compiler inference always go through the full linker.
export type LinkCache = {
  project: string
  hashes: Map<string, string>
  dependents: Map<string, string[]>
  references: Map<string, Edge[]>
}
export function reuse(
  previous: LinkCache | undefined,
  units: Unit[],
  project: string,
): Map<string, Edge[]> {
  const empty = new Map<string, Edge[]>()
  if (!previous || project !== previous.project || units.length !== previous.hashes.size) return empty
  const changed = new Set<string>()
  for (const u of units) {
    if (!u.contentKey || !previous.hashes.has(u.path)) return empty
    if (previous.hashes.get(u.path) !== u.contentKey) {
      if (/\.jsonc?$|^vite\.config\./.test(base(u.path))) return empty
      changed.add(u.path)
    }
  }
  for (const path of changed)
    for (const caller of previous.dependents.get(path) ?? []) changed.add(caller)
  return new Map([...previous.references].filter(([p]) => !changed.has(p)))
}
export function remember(units: Unit[], graph: Graph, budget: number): LinkCache | undefined {
  if (!graph.projectId || units.some((u) => !u.contentKey) || graph.edges.length * 512 > budget) return
  const hashes = new Map(units.map((u) => [u.path, u.contentKey!]))
  const dependents = new Map<string, string[]>(),
    references = new Map<string, Edge[]>()
  const byFile = lookup(graph.edges, (e) => e.path)
  const symbols = new Set(units.flatMap((u) => u.items.map((n) => n.id)))
  for (const e of graph.edges)
    if (e.type === 'imports' && hashes.has(e.to)) {
      if (!dependents.has(e.to)) dependents.set(e.to, [])
      dependents.get(e.to)!.push(e.from)
    }
  for (const u of units) {
    if (
      !/\.[mc]?[jt]sx?$/.test(u.path) ||
      u.refs.some((r) => ['styles', 'query', 'foreign', 'requests', 'handles'].includes(r.type))
    )
      continue
    const edges = (byFile.get(u.path) ?? []).filter(
      (e) => !['imports', 'exports', 'declares'].includes(e.type),
    )
    if (
      edges.length &&
      edges.every((e) => symbols.has(e.from) && symbols.has(e.to) && e.confidence !== 'open')
    )
      references.set(u.path, edges)
  }
  return { project: graph.projectId, hashes, dependents, references }
}
