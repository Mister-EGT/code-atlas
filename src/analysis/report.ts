import { parse as parseJson } from 'jsonc-parser'
import type { Workspace } from '../storage/db'
import { compare } from './inspect'
import { check } from './explorer'
import { indexGraph, type Finding } from './model'
export const statusNames = {
  added: 'Hinzugefügt',
  removed: 'Entfernt',
  changed: 'Geändert',
  moved: 'Verschoben',
}
export function report(before: Workspace, after: Workspace) {
  const changes = compare(before, after)
  const prev = indexGraph(before.graph),
    next = indexGraph(after.graph)
  const findings = (w: Workspace, idx: typeof prev) => [
    ...w.graph.findings,
    ...check(w.graph, idx, w.rules ?? []),
  ]
  const key = (f: Finding) => [f.id, f.title, f.detail].join('\0')
  const a = findings(before, prev),
    b = findings(after, next)
  const old = new Set(a.map(key)),
    now = new Set(b.map(key))
  const added = b.filter((f) => !old.has(key(f))),
    resolved = a.filter((f) => !now.has(key(f)))
  const area = new Set<string>()
  // Reverse closure once per revision, not once per symbol.
  for (const [idx, side] of [
    [prev, 'before'],
    [next, 'after'],
  ] as const) {
    const seen = new Set<string>()
    for (const c of changes) if (c[side]) seen.add(c[side]!.id)
    for (const id of seen) {
      const n = idx.nodes.get(id)
      if (n) {
        area.add(n.path)
        seen.add(n.path)
      }
      for (const e of idx.incoming.get(id) ?? []) if (e.confidence !== 'open') seen.add(e.from)
    }
  }
  const delta = (w: Workspace) => w.graph.items.reduce((s, n) => s + (n.kind === 'file' ? n.cost : 0), 0)
  const external = (w: Workspace) => {
    const deps = new Set(w.graph.items.filter((n) => n.kind === 'package').map((n) => n.name))
    for (const s of w.sources)
      if (/(^|\/)package\.json$/.test(s.path)) {
        const p = parseJson(s.code)
        for (const kind of [
          'dependencies',
          'devDependencies',
          'peerDependencies',
          'optionalDependencies',
        ]) {
          const group = p?.[kind]
          if (group && typeof group === 'object')
            for (const [name, v] of Object.entries(group))
              if (typeof v === 'string') deps.add([s.path, kind, name + '@' + v].join(' · '))
        }
      }
    return deps
  }
  const diff = (a: Set<string>, b: Set<string>) => [...a].filter((v) => !b.has(v))
  const packagesA = external(before),
    packagesB = external(after)
  const rulesA = new Set((before.rules ?? []).map((r) => JSON.stringify(r))),
    rulesB = new Set((after.rules ?? []).map((r) => JSON.stringify(r)))
  return {
    before: before.name + ' · ' + new Date(before.date).toISOString(),
    after: after.name + ' · ' + new Date(after.date).toISOString(),
    changes,
    added,
    resolved,
    affected: [...area],
    tests: [...area].filter((p) =>
      /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:spec|test)\.|(?:^|\/)test_/i.test(p),
    ),
    complexity: [delta(before), delta(after)],
    packagesAdded: diff(packagesB, packagesA),
    packagesRemoved: diff(packagesA, packagesB),
    rulesAdded: diff(rulesB, rulesA),
    rulesRemoved: diff(rulesA, rulesB),
  }
}
export function reportText(r: ReturnType<typeof report>) {
  return [
    '# Änderungsbericht',
    r.before + ' → ' + r.after,
    'Komplexität ' + r.complexity.join(' → '),
    '## Struktur',
    ...r.changes.map(
      (c) =>
        '- ' +
        statusNames[c.status] +
        ' · ' +
        c.label +
        ' · ' +
        (c.after ?? c.before)?.path +
        ':' +
        (c.after ?? c.before)?.line +
        ' · ' +
        c.detail,
    ),
    '## Neue Befunde',
    ...r.added.map((f) => '- ' + f.title + ' · ' + f.id + ':' + f.line + ' · ' + f.detail),
    '## Nicht mehr gemeldete Befunde',
    ...r.resolved.map((f) => '- ' + f.title + ' · ' + f.id + ':' + f.line + ' · ' + f.detail),
    '## Betroffene Dateien (statische Abhängigkeiten)',
    ...r.affected,
    '## Potenziell betroffene Tests',
    ...r.tests,
    '## Externe Pakete',
    ...r.packagesAdded.map((n) => '+ ' + n),
    ...r.packagesRemoved.map((n) => '- ' + n),
    '## Regeln',
    ...r.rulesAdded.map((n) => '+ ' + n),
    ...r.rulesRemoved.map((n) => '- ' + n),
  ].join('\n')
}
