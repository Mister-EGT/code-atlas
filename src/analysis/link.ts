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
import { quality } from './quality'

export function normalize(s: string) {
  const parts: string[] = []
  for (const k of s.split('/')) {
    if (!k || k === '.') continue
    if (k === '..') {
      if (!parts.length) return '\0'
      parts.pop()
    } else parts.push(k)
  }
  return parts.join('/')
}
const suffix = [
  '',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.mts',
  '.cjs',
  '.cts',
  '.json',
  '.css',
  '.py',
  '.h',
  '.cpp',
  '.java',
  '.rs',
  '/index.ts',
  '/index.tsx',
  '/index.js',
  '/index.jsx',
  '/__init__.py',
]
function resolvePaths(units: Unit[]) {
  const paths = new Map(units.map((u) => [u.path, u]))
  const work = new Map(units.filter((u) => u.workspace).map((u) => [u.workspace!, u]))
  const configs = units.filter((u) => u.aliases?.length).sort((a, b) => b.path.length - a.path.length)
  function find(file: string) {
    const path = normalize(file)
    for (const ext of suffix) if (paths.has(path + ext)) return path + ext
    if (path.endsWith('.js'))
      for (const ext of ['.ts', '.tsx'])
        if (paths.has(path.slice(0, -3) + ext)) return path.slice(0, -3) + ext
  }
  function resolve(from: string, b: Binding) {
    const src = b.source.replace(/[?#].*$/, '')
    const l = lang(from),
      folder = dir(from)
    if (l === 'Python') {
      const up = src.match(/^\.+/)?.[0].length ?? 0
      const rel = (up ? folder + '/' + '../'.repeat(up - 1) : '') + src.slice(up).replaceAll('.', '/')
      if (b.remote && b.remote !== '*') {
        const sub = find(rel + '/' + b.remote)
        if (sub) return sub
      }
      return find(rel) ?? (!up ? find('src/' + rel) : undefined)
    }
    if (src.startsWith('/')) return find(src)
    if (src.startsWith('.') || ['HTML', 'CSS', 'C', 'C++'].includes(l)) return find(folder + '/' + src)
    for (const conf of configs) {
      const root = dir(conf.path)
      if (root && !from.startsWith(root + '/')) continue
      for (const [key, value] of conf.aliases!) {
        const [prefix, suffix] = key.split('*')
        if (key === src || (key.includes('*') && src.startsWith(prefix) && src.endsWith(suffix))) {
          const dest = find(
            root + '/' + value.replace('*', src.slice(prefix.length, src.length - suffix.length)),
          )
          if (dest) return dest
        }
      }
    }
    const pkg = work.get(src)
    if (pkg) return find(dir(pkg.path) + '/' + (pkg.entry || 'src/index')) || pkg.path
    if (l === 'Java')
      return find(src.replaceAll('.', '/')) ?? find('src/main/java/' + src.replaceAll('.', '/'))
    if (/^[@~]\//.test(src)) return find('src/' + src.slice(2)) ?? find(src.slice(2))
  }
  return { paths, resolve }
}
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
    django: 'Django',
    flask: 'Flask',
    '@angular/core': 'Angular',
    vite: 'Vite',
    tailwindcss: 'Tailwind CSS',
    solid: 'Solid',
    pytest: 'pytest',
  }
  const frameworks = Object.keys(known)
    .filter((k) => deps.has(k))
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
export function link(units: Unit[], sources: Source[]): Graph {
  const { paths, resolve } = resolvePaths(units)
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
  ) {
    const k = [from, to, type, path, line, label].join('\0')
    if (!nodes.has(from) || !nodes.has(to) || dedup.has(k)) return
    dedup.add(k)
    edges.push({ from, to, type, line, path, confidence, label })
  }
  const hasAliases = units.some((a) => a.aliases?.length)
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
      const path = resolve(u.path, b)
      const external =
        !path && !/^(?:\.|\/|@\/|~\/)/.test(b.source) && !['HTML', 'CSS'].includes(lang(u.path))
      const name = external
        ? b.source
            .split('/')
            .slice(0, b.source.startsWith('@') ? 2 : 1)
            .join('/')
        : b.source
      if (external) deps.add(name)
      const target = path || virtual(external ? 'package' : 'unknown', name, u.path, b.line)
      const guess = /^[@~]\//.test(b.source) && !hasAliases
      add(
        u.path,
        target,
        'imports',
        u.path,
        b.line,
        path ? (guess ? 'likely' : 'exact') : external ? 'exact' : 'open',
        b.source,
      )
      if (b.local) locals.set(b.local, { b, target })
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
    const direct = bindings.get(target)?.get(name)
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
      const found = symbols.get(owner.id + '\0' + r.target)
      if (found?.length === 1) {
        // Babel already bound lexical identifiers. An out-of-block match is not a valid fallback.
        if (['JavaScript', 'TypeScript', 'JSX', 'TSX'].includes(lang(u.path))) return
        return {
          id: found[0].id,
          conf: lang(u.path) === 'HTML' ? ('likely' as const) : ('exact' as const),
        }
      }
      if (found?.length) return
      owner = owner.parent ? nodes.get(owner.parent) : undefined
    }
    const entry = locals.get(parts[0])
    if (entry) {
      const { target, b } = entry
      if (b.remote === '*' && parts.length === 1) return { id: target, conf: 'likely' as const }
      const name = b.remote === '*' ? parts.slice(1).join('.') : b.remote!
      if (b.remote !== '*' && parts.length > 1) return
      const id = remote(target, name)
      if (id) return { id, conf: /^[@~]\//.test(b.source) ? ('likely' as const) : ('exact' as const) }
      if (lang(u.path) === 'Python' && target.endsWith('/' + b.remote + '.py') && parts.length === 1)
        return { id: target, conf: 'likely' as const }
    }
  }
  // Define handlers before joining literal requests, independent of file order.
  for (const u of units)
    for (const r of u.refs)
      if (r.type === 'handles' && nodes.get(r.from)?.kind !== 'api') {
        const api = virtual('api', r.target, u.path, r.line, r.label)
        add(api, r.from, 'handles', u.path, r.line, 'exact', r.label)
      }
  const endpoints = lookup(
    items.filter((n) => n.kind === 'api'),
    (n) => n.name,
  )
  for (const u of units)
    for (const r of u.refs) {
      const { target: t, type, from, line, label } = r
      const put = (to: string, conf: Confidence = 'exact') => {
        const fn = nodes.get(to)
        if (type === 'calls' && conf === 'exact' && fn && ['parameter', 'variable'].includes(fn.kind))
          conf = 'likely'
        const certainty = conf === 'open' ? 'open' : (r.confidence ?? conf)
        add(from, to, type, u.path, line, certainty, label)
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
      if (r.direct) {
        put(t)
        continue
      }
      if (type === 'handles' && nodes.get(from)?.kind !== 'api') continue
      if (type === 'requests') {
        const found = endpoints
          .get(t.split('?')[0])
          ?.filter((n) => !label || !n.meta || n.meta === label || n.meta === 'ROUTE')
        if (found?.length === 1 && r.confidence !== 'open') put(found[0].id, 'likely')
        else
          put(
            virtual('api', t, u.path, line, label),
            r.confidence === 'open' || found?.length ? 'open' : 'exact',
          )
        continue
      }
      if (type === 'query' || type === 'foreign') {
        const decl = byKind.get('table\0' + t)
        if (decl?.length === 1) put(decl[0].id, 'likely')
        else put(virtual('table', t, u.path, line), 'open')
        continue
      }
      if (type === 'styles') {
        const matches = t.startsWith('--') ? byKind.get('property\0' + t) : styleTokens.get(t)
        if (matches?.length) {
          for (const m of matches)
            put(m.id, m.path === u.path && m.name === t && matches.length === 1 ? 'exact' : 'likely')
        } else put(virtual('unknown', t, u.path, line), 'open')
        continue
      }
      const result = lookupRef(u, r)
      if (result) {
        if (result.id !== from || type === 'calls') put(result.id, result.conf)
      } else if (type !== 'reads' && type !== 'data') put(virtual('unknown', t, u.path, line), 'open')
    }
  const info = describe(units, deps)
  const g = { items, edges, info, findings: units.flatMap((u) => u.findings) }
  quality(g, units, sources)
  return g
}
