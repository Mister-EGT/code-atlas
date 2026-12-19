import {
  base,
  dir,
  lang,
  lookup,
  type Ref,
  type Unit,
  type Item,
  type Graph,
  type Info,
  type Edge,
  type Confidence,
  type Source,
  type Binding,
} from './model'
import { apiIndex } from './endpoints'
import { quality } from './quality'

import { normalize, resolvePaths } from './resolution'
export { normalize } from './resolution'
function describe(units: Unit[], deps: Set<string>): Info {
  const files = units.map((u) => u.path)
  const match = (r: RegExp) => files.some((p) => r.test(base(p)))
  const known: Record<string, string> = {
    react: 'React',
    next: 'Next.js',
    vue: 'Vue',
    nuxt: 'Nuxt',
    svelte: 'Svelte',
    express: 'Express',
    fastapi: 'FastAPI',
    sqlalchemy: 'SQLAlchemy',
    zustand: 'Zustand',
    '@tanstack/react-query': 'TanStack Query',
    '@supabase/supabase-js': 'Supabase',
    pg: 'PostgreSQL',
    mysql2: 'MySQL',
    sqlite3: 'SQLite',
    django: 'Django',
    flask: 'Flask',
    '@angular/core': 'Angular',
    vite: 'Vite',
    tailwindcss: 'Tailwind CSS',
    solid: 'Solid',
    pytest: 'pytest',
  }
  const frameworks = Object.keys(known)
    .filter(
      (k) =>
        deps.has(k) ||
        (k === 'next' && files.some((f) => /(^|\/)next\.config\./.test(f))) ||
        (['vue', 'svelte'].includes(k) && files.some((f) => f.endsWith('.' + k))),
    )
    .map((k) => known[k])
  const tools = Object.entries({
    Vite: /^vite\.config/,
    Webpack: /webpack\.config/,
    Rollup: /rollup\.config/,
    Gradle: /\.gradle/,
    Maven: /^pom.xml$/,
    CMake: /^CMakeLists/,
    Make: /^Makefile$/,
    Docker: /^Dockerfile/,
    TypeScript: /^tsconfig\.json$/,
  })
    .filter(([, r]) => match(r))
    .map(([n]) => n)
  const managers = Object.entries({
    npm: /^package-lock\.json$/,
    pnpm: /pnpm-lock/,
    Yarn: /yarn.lock/,
    Bun: /bun.lock/,
    pip: /requirements.*\.txt/,
    Poetry: /poetry\.lock/,
    Cargo: /Cargo.toml/,
    Go: /go.mod/,
    uv: /uv.lock/,
  })
    .filter(([, r]) => match(r))
    .map(([k]) => k)
  const entries = files.filter((p) =>
    /^(index\.(html?|js|ts|jsx|tsx)|main\.(py|go|ts|tsx|js|rs|c|cpp|jsx)|__main__\.py|app\.py|page\.tsx?|layout\.tsx?|server\.[jt]s)$/i.test(
      base(p),
    ),
  )
  for (const u of units)
    if (u.entry) {
      const path = normalize(dir(u.path) + '/' + u.entry)
      if (files.includes(path) && !entries.includes(path)) entries.push(path)
    }
  return {
    entries,
    configs: files.filter((p) =>
      /config\.|(^|\/)(package\.json|pyproject\.toml|Cargo\.toml|Dockerfile|Makefile|go\.mod|[^/]*\.lock|.*\.ya?ml)$/.test(
        p,
      ),
    ),
    managers,
    frameworks,
    tools,
    mono:
      units.some((u) => u.isMono) ||
      match(/^(lerna.json|pnpm-workspace\.yaml|turbo.json)$/) ||
      files.filter((p) => base(p) === 'package.json').length > 1,
    languages: [...new Set(files.map(lang))],
  }
}
export function link(
  units: Unit[],
  sources: Source[],
  projectId = 'local',
  cached = new Map<string, Edge[]>(),
): Graph {
  const { paths, resolve, locate } = resolvePaths(units)
  const sourceMap = new Map(sources.map((f) => [f.path, f.code]))
  const edges: Edge[] = [],
    items = units.flatMap((u) => u.items)
  const nodes = new Map(items.map((n) => [n.id, n]))
  const symbols = lookup(
    items.filter((n) => !['file', 'element', 'event', 'selector', 'media', 'config'].includes(n.kind)),
    (n) => n.parent + '\0' + n.name,
  )
  const parameters = lookup(
    items.filter((n) => n.kind === 'parameter'),
    (n) => n.parent!,
  )
  const byKind = lookup(items, (n) => n.kind + '\0' + n.name)
  const dedup = new Set<string>(),
    deps = new Set<string>()
  const styleTokens = new Map<string, Item[]>()
  for (const n of items)
    if (n.kind === 'selector') {
      for (const token of new Set(n.name.match(/[.#][\w-]+/g) || [])) {
        if (!styleTokens.has(token)) styleTokens.set(token, [])
        styleTokens.get(token)!.push(n)
      }
    }
  function virtual(
    kind: 'unknown' | 'api' | 'package' | 'table',
    name: string,
    path: string,
    line: number,
    meta?: string,
  ) {
    const id =
      '@' +
      kind +
      ':' +
      (kind === 'unknown' ? path + ':' : '') +
      (kind === 'api' ? (meta || '') + ':' : '') +
      name
    if (!nodes.has(id)) {
      const item: Item = { id, kind, name, path, line, end: line, col: 1, cost: 0, meta }
      items.push(item)
      nodes.set(id, item)
    }
    return id
  }
  function add(
    from: string,
    to: string,
    type: Edge['type'],
    path: string,
    line: number,
    confidence: Confidence = 'exact',
    label?: string,
    ref?: Ref,
  ) {
    const k = [from, to, type, path, line, ref?.col, label].join('\0')
    if (!nodes.has(from) || !nodes.has(to) || dedup.has(k)) return
    dedup.add(k)
    const evidence =
      ref?.evidence ??
      (confidence === 'likely'
        ? 'heuristic'
        : ref?.direct
          ? 'lexical'
          : ['imports', 'exports'].includes(type)
            ? 'resolver'
            : 'syntax')
    edges.push({ from, to, type, line, path, confidence, label, col: ref?.col, end: ref?.end, evidence })
    if (type === 'handles' && nodes.get(from)?.endpoint && confidence !== 'open')
      nodes.get(from)!.endpoint!.handler = to
  }
  const bindings = new Map<string, Map<string, { b: Binding; target: string }>>()
  for (const u of units) {
    const locals = new Map<string, { b: Binding; target: string }>()
    bindings.set(u.path, locals)
    for (const dep of u.deps) {
      deps.add(dep)
      const code = sourceMap.get(u.path) || ''
      const pos = code.indexOf(dep)
      const line = pos < 0 ? 1 : code.slice(0, pos).split('\n').length
      add(u.path, virtual('package', dep, u.path, line), 'declares', u.path, line)
    }
    for (const b of u.imports) {
      const { path, local, guess } = locate(u.path, b)
      const external = !path && !local
      const name = external
        ? b.source
            .split('/')
            .slice(0, b.source.startsWith('@') ? 2 : 1)
            .join('/')
        : b.source
      if (external) deps.add(name)
      const target = path || virtual(external ? 'package' : 'unknown', name, u.path, b.line)
      add(
        u.path,
        target,
        'imports',
        u.path,
        b.line,
        path ? (guess ? 'likely' : 'exact') : external ? 'exact' : 'open',
        b.source,
      )
      if (b.local) locals.set((b.script ?? '') + '\0' + b.local, { b, target })
    }
    for (const [name, id] of Object.entries(u.exports))
      add(u.path, id, 'exports', u.path, nodes.get(id)?.line ?? 1, 'exact', name)
  }
  function remote(target: string, name: string, seen = new Set<string>()): string | undefined {
    if (!paths.has(target) || seen.has(target)) return
    seen.add(target)
    const unit = paths.get(target)!
    const id = Object.hasOwn(unit.exports, name) ? unit.exports[name] : null
    if (id && nodes.has(id)) return id
    const direct = bindings.get(target)?.get('\0' + name)
    if (direct?.b.reexport) return remote(direct.target, direct.b.remote!, seen)
    const stars = unit.imports
      .filter((b) => b.reexport && b.remote === '*')
      .map((b) => remote(resolve(target, b) ?? '', name, new Set(seen)))
      .filter(Boolean)
    if (stars.length === 1) return stars[0]
    if (lang(target) === 'Python') {
      const own = symbols.get(target + '\0' + name)
      if (own?.length === 1) return own[0].id
    }
  }
  function lookupRef(u: Unit, r: Ref) {
    const locals = bindings.get(u.path)!
    let owner = nodes.get(r.from)
    const parts = r.target.split('.')
    while (owner) {
      if ((parts[0] === 'self' || parts[0] === 'this') && owner.kind === 'class') {
        const matches = symbols.get(owner.id + '\0' + parts.slice(1).join('.'))
        if (matches?.length === 1) return { id: matches[0].id, conf: 'likely' as const }
      }
      const found = symbols.get(owner.id + '\0' + r.target)?.filter((n) => !n.script && !r.script)
      if (
        found?.length === 1 &&
        owner.kind === 'file' &&
        ['JavaScript', 'TypeScript', 'JSX', 'TSX', 'Vue', 'Svelte'].includes(lang(u.path)) &&
        locals.has((r.script ?? '') + '\0' + parts[0])
      )
        break
      if (found?.length === 1) {
        // Babel already bound lexical identifiers. An out-of-block match is not a valid fallback.
        if (['JavaScript', 'TypeScript', 'JSX', 'TSX', 'Vue', 'Svelte'].includes(lang(u.path))) return
        return {
          id: found[0].id,
          conf: lang(u.path) === 'HTML' ? ('likely' as const) : ('exact' as const),
        }
      }
      if (found?.length) return
      owner = owner.parent ? nodes.get(owner.parent) : undefined
    }
    const entry = locals.get((r.script ?? '') + '\0' + parts[0])
    if (entry) {
      const { target, b } = entry
      if (b.remote === '*' && parts.length === 1) return { id: target, conf: 'likely' as const }
      const name = b.remote === '*' ? parts.slice(1).join('.') : b.remote!
      if (b.remote !== '*' && parts.length > 1) return
      const id = remote(target, name)
      if (id) return { id, conf: locate(u.path, b).guess ? ('likely' as const) : ('exact' as const) }
      if (lang(u.path) === 'Python' && target.endsWith('/' + b.remote + '.py') && parts.length === 1)
        return { id: target, conf: 'likely' as const }
    }
  }
  const api = apiIndex(units, items, nodes)
  for (const { item, r } of api.definitions)
    add(item.id, r.from, 'handles', item.path, r.line, 'exact', r.label)
  for (const u of units) {
    const saved = cached.get(u.path)
    if (saved) {
      for (const e of saved) edges.push(e)
      continue
    }
    for (const r of u.refs) {
      const { target: t, type, from, line, label } = r
      const put = (to: string, conf: Confidence = 'exact') => {
        const fn = nodes.get(to)
        if (type === 'calls' && conf === 'exact' && fn && ['parameter', 'variable'].includes(fn.kind))
          conf = 'likely'
        const certainty = conf === 'open' ? 'open' : (r.confidence ?? conf)
        add(from, to, type, u.path, line, certainty, label, r)
        if (r.output)
          add(
            r.output,
            to,
            'data',
            u.path,
            line,
            certainty === 'open' ? 'open' : 'likely',
            'Ergebnis · ' + (type === 'requests' ? 'API' : 'Datenbank'),
            r,
          )
        if (certainty === 'open' || !r.args?.length || !fn?.params) return
        const params = parameters.get(to) ?? []
        for (const arg of r.args) {
          // Destructuring and spreads prevent a reliable positional match.
          const param = arg.prop
            ? params.find((p) => p.name === arg.prop)
            : /[\[{]|\.\.\./.test(fn.params)
              ? undefined
              : params[arg.index]
          if (!param || !arg.id || arg.id === param.id) continue
          add(
            param.id,
            arg.id,
            'data',
            u.path,
            line,
            'likely',
            arg.prop ? 'Prop ' + arg.prop : 'Argument ' + (arg.index + 1) + ' an ' + fn.name,
          )
        }
      }
      if (r.blocked) {
        put(virtual('unknown', t, u.path, line), 'open')
        continue
      }
      if (r.direct) {
        put(t)
        continue
      }
      if (type === 'handles' && nodes.get(from)?.kind !== 'api') continue
      if (type === 'requests') {
        const result = api.request(u, r)
        put(result.id, result.certainty)
        continue
      }
      if (type === 'query' || type === 'foreign') {
        const decl = byKind.get('table\0' + t)
        if (decl?.length === 1) put(decl[0].id, 'likely')
        else put(virtual('table', t, u.path, line), 'open')
        continue
      }
      if (type === 'styles') {
        const matches =
          t.startsWith('--') || t.startsWith('$') ? byKind.get('property\0' + t) : styleTokens.get(t)
        if (matches?.length) {
          for (const m of matches)
            put(m.id, m.path === u.path && m.name === t && matches.length === 1 ? 'exact' : 'likely')
        } else put(virtual('unknown', t, u.path, line), 'open')
        continue
      }
      const result = lookupRef(u, r)
      if (result) {
        r.evidence = result.conf === 'exact' ? 'resolver' : 'heuristic'
        if (result.id !== from || type === 'calls') put(result.id, result.conf)
      } else if (type !== 'reads' && type !== 'data') put(virtual('unknown', t, u.path, line), 'open')
    }
  }
  const info = describe(units, deps)
  for (const n of items) n.identity = projectId + '|' + n.id
  const g = {
    items,
    edges,
    info,
    reused: cached.size,
    projectId,
    scopes: units.flatMap((u) => u.scopes ?? []),
    findings: units.flatMap((u) => u.findings),
  }
  quality(g, units, sources)
  return g
}
