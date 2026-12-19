import { dir, lang, base, type Unit, type Binding } from './model'
export function normalize(s: string) {
  const parts: string[] = []
  for (const k of s.replaceAll('\\', '/').split('/')) {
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
  '.d.ts',
  '.json',
  '.css',
  '.scss',
  '.vue',
  '.svelte',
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
const within = (p: string, folder: string) => !folder || p.startsWith(folder + '/')
const join = (root: string, path: string) => normalize(root + '/' + path)
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
function match(pattern: string, input: string) {
  const star = pattern.indexOf('*')
  if (star < 0) return pattern === input ? '' : undefined
  const prefix = pattern.slice(0, star),
    suffix = pattern.slice(star + 1)
  if (
    input.startsWith(prefix) &&
    input.endsWith(suffix) &&
    input.length >= prefix.length + suffix.length
  )
    return input.slice(prefix.length, input.length - suffix.length)
}
function choose(keys: string[], input: string) {
  return keys
    .filter((k) => match(k, input) !== undefined)
    .sort(
      (a, b) =>
        Number(b === input) - Number(a === input) ||
        b.split('*')[0].length - a.split('*')[0].length ||
        b.length - a.length,
    )[0]
}
function targets(map: unknown, key: string, condition = 'import'): string[] {
  const flatten = (v: unknown): string[] => {
    if (typeof v === 'string') return [v]
    if (Array.isArray(v)) return v.flatMap(flatten)
    if (!record(v)) return []
    for (const k of [condition, 'browser', 'default', 'types'])
      if (Object.hasOwn(v, k)) return flatten(v[k])
    return []
  }
  if (!record(map) || Object.keys(map).every((k) => !k.startsWith('.') && !k.startsWith('#')))
    return key === '.' ? flatten(map) : []
  const pattern = choose(Object.keys(map), key)
  return pattern
    ? flatten(map[pattern]).map((d) => d.replaceAll('*', () => match(pattern, key) ?? ''))
    : []
}
type Settings = { base?: string; aliases?: [string, string][] }
export function resolvePaths(units: Unit[]) {
  const paths = new Map(units.map((u) => [u.path, u]))
  const folders = units
    .filter((u) => base(u.path) === 'package.json')
    .sort((a, b) => b.path.length - a.path.length)
  const work = new Map<string, Unit[]>()
  for (const u of folders) if (u.workspace) work.set(u.workspace, [...(work.get(u.workspace) ?? []), u])
  const configs = units
    .filter((u) => /^(ts|js)config\.json$/.test(base(u.path)))
    .sort(
      (a, b) =>
        dir(b.path).length - dir(a.path).length ||
        Number(base(a.path) === 'jsconfig.json') - Number(base(b.path) === 'jsconfig.json'),
    )
  const vite = units
    .filter((u) => u.vite?.length)
    .sort((a, b) => dir(b.path).length - dir(a.path).length)
  function find(file: string) {
    const path = normalize(file)
    if (path.endsWith('.js') && !paths.has(path))
      for (const ext of ['.ts', '.tsx'])
        if (paths.has(path.slice(0, -3) + ext)) return path.slice(0, -3) + ext
    for (const ext of suffix) if (paths.has(path + ext)) return path + ext
  }
  const cached = new Map<string, Settings>()
  function expand(u: Unit, visited = new Set<string>()): Settings {
    if (visited.has(u.path) || visited.size > 40) return {}
    if (cached.has(u.path)) return cached.get(u.path)!
    visited.add(u.path)
    const o: Settings = {},
      root = dir(u.path)
    for (const rel of u.inherits ?? []) {
      const name = rel
        .split('/')
        .slice(0, rel.startsWith('@') ? 2 : 1)
        .join('/')
      const configPkg = work.get(name)?.[0]
      const path = configPkg
        ? join(dir(configPkg.path), rel.slice(name.length) || 'tsconfig.json')
        : join(root, rel)
      const parent = paths.get(path) ?? paths.get(path + '.json') ?? paths.get(path + '/tsconfig.json')
      if (parent) Object.assign(o, expand(parent, new Set(visited)))
    }
    if (u.baseUrl !== undefined) o.base = join(root, u.baseUrl)
    if (u.aliases) o.aliases = u.aliases.map(([key, v]) => [key, join(o.base ?? root, v)])
    cached.set(u.path, o)
    return o
  }
  const nearest = (p: string) => folders.find((u) => within(p, dir(u.path)))
  function locate(
    from: string,
    b: Binding,
    depth = 0,
  ): { path?: string; local: boolean; guess?: boolean } {
    const src = b.source.startsWith('#') ? b.source : b.source.replace(/[?#].*$/, '')
    const l = lang(from),
      folder = dir(from)
    const local = (path?: string, guess = false) => ({ path, local: true, guess })
    if (depth > 6) return local()
    if (l === 'Python') {
      const up = src.match(/^\.+/)?.[0].length ?? 0
      const rel = (up ? folder + '/' + '../'.repeat(up - 1) : '') + src.slice(up).replaceAll('.', '/')
      if (b.remote && b.remote !== '*') {
        const sub = find(rel + '/' + b.remote)
        if (sub) return local(sub)
      }
      const path = find(rel) ?? (!up ? find('src/' + rel) : undefined)
      return { path, local: !!up || !!path }
    }
    if (src.startsWith('/')) return local(find(src))
    if (src.startsWith('.') || (['HTML', 'CSS', 'SCSS', 'C', 'C++'].includes(l) && !b.script))
      return local(find(folder + '/' + src))
    const conf = configs.find((u) => within(from, dir(u.path))),
      settings = conf ? expand(conf) : {}
    const aliases = settings.aliases ?? []
    const key = choose(
      aliases.map((a) => a[0]),
      src,
    )
    if (key) {
      for (const [k, to] of aliases)
        if (k === key) {
          const p = find(to.replace('*', () => match(k, src) ?? ''))
          if (p) return local(p)
        }
    }
    const vc = vite.find((u) => within(from, dir(u.path)))
    const rule = vc?.vite?.find(([k]) => src === k || src.startsWith(k + '/'))
    if (rule && vc) return local(find(join(dir(vc.path), rule[1] + src.slice(rule[0].length))))
    if (settings.base !== undefined) {
      const p = find(join(settings.base, src))
      if (p) return local(p)
    }
    if (src.startsWith('#')) {
      const pkg = nearest(from)
      if (pkg)
        for (const d of targets(pkg.pkgImports, src, b.mode)) {
          const found = d.startsWith('.')
            ? find(join(dir(pkg.path), d))
            : locate(pkg.path, { ...b, source: d }, depth + 1).path
          if (found) return local(found)
        }
      return local()
    }
    const name = src
      .split('/')
      .slice(0, src.startsWith('@') ? 2 : 1)
      .join('/')
    const pkgList = work.get(name)
    if (pkgList) {
      const parent = nearest(from)
      const pkg = pkgList.length === 1 ? pkgList[0] : pkgList.find((p) => p === parent)
      if (!pkg) return local()
      const root = dir(pkg.path),
        sub = src.slice(name.length)
      const dests =
        pkg.pkgExports !== undefined
          ? targets(pkg.pkgExports, '.' + sub, b.mode)
          : sub
            ? [sub.slice(1)]
            : [pkg.entry || 'index', 'src/index']
      for (const dest of dests) {
        const p = join(root, dest)
        if (within(p, root)) {
          const result = find(p)
          if (result) return local(result)
        }
      }
      return local()
    }
    if (l === 'Java') {
      const result = find(src.replaceAll('.', '/')) ?? find('src/main/java/' + src.replaceAll('.', '/'))
      if (result) return local(result)
    }
    if (key) return local()
    if (/^[@~]\//.test(src)) return local(find('src/' + src.slice(2)) ?? find(src.slice(2)), true)
    return { local: /^(?:~|@[^/]+$|\$|#)/.test(src) }
  }
  return { paths, locate, resolve: (from: string, b: Binding) => locate(from, b).path, nearest }
}
