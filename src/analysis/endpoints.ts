import { base, dir, fingerprint, type Endpoint, type Item, type Ref, type Unit } from './model'
export function application(path: string, units: Unit[]) {
  const root = units
    .filter(
      (u) => base(u.path) === 'package.json' && (!dir(u.path) || path.startsWith(dir(u.path) + '/')),
    )
    .sort((a, b) => b.path.length - a.path.length)[0]
  const folder =
    path.match(/^(.*?(?:^|\/)(?:apps|services|packages|projects)\/[^/]+)\//)?.[1] ??
    path.match(/^(.+?)\/(?:src\/)?(?:app|pages)\/api\//)?.[1]
  const parent = root ? dir(root.path) : ''
  return folder && folder.length > parent.length ? folder : parent
}
function parse(route: string) {
  let path = route.split(/[?#]/)[0],
    host: string | undefined
  if (/^https?:\/\//i.test(route))
    try {
      const u = new URL(route)
      host = u.host
      path = u.pathname
    } catch {
      /* retain unresolved literal */
    }
  return { path: path.replace(/\/$/, '') || '/', host }
}
const param = /^(?::[\w-]+|\{[^/]+\}|\[.+\]|<[^>]+>)$/
export function endpoint(
  route: string,
  method: string | undefined,
  root: string,
  router: string,
  handler?: string,
): Endpoint {
  const { path, host } = parse(route)
  return {
    application: root || '.',
    service: base(root) || '.',
    root,
    host,
    router,
    method: method?.toUpperCase() || 'ANY',
    route: path,
    parameters: path.split('/').filter((p) => param.test(p)),
    version: path.split('/').find((p) => /^v\d+$/i.test(p)),
    handler,
  }
}
function accepts(pattern: string, actual: string) {
  const a = pattern.split('/'),
    b = actual.split('/')
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith('[[...')) return true
    if (!b[i] && a[i]) return false
    if (a[i].startsWith('[...')) return true
    if (a[i] !== b[i] && !param.test(a[i])) return false
  }
  return a.length === b.length
}
export function apiIndex(units: Unit[], items: Item[], nodes: Map<string, Item>) {
  const configs = units.filter((u) => base(u.path) === 'package.json')
  const roots = new Map<string, string>()
  const root = (p: string) => {
    if (!roots.has(p)) roots.set(p, application(p, configs))
    return roots.get(p)!
  }
  const handlers: Item[] = []
  const insert = (p: string, r: Ref, meta: Endpoint, key: string) => {
    const id = '@api:' + meta.application + ':' + meta.method + ':' + r.target + '#' + fingerprint(key)
    if (!nodes.has(id)) {
      const item: Item = {
        id,
        kind: 'api',
        name: r.target,
        path: p,
        line: r.line,
        end: r.line,
        col: r.col ?? 1,
        cost: 0,
        meta: meta.method,
        endpoint: meta,
      }
      nodes.set(id, item)
      items.push(item)
    }
    return nodes.get(id)!
  }
  for (const n of items)
    if (n.kind === 'api') {
      n.endpoint = endpoint(n.name, n.meta, root(n.path), n.tags?.[0] ?? 'Router')
      handlers.push(n)
    }
  const definitions: { item: Item; r: Ref }[] = []
  for (const u of units)
    for (const r of u.refs)
      if (r.type === 'handles' && nodes.get(r.from)?.kind !== 'api') {
        const router =
          r.router ??
          (u.path.includes('pages/')
            ? 'Pages Router'
            : /route\.[jt]s$/.test(u.path)
              ? 'App Router'
              : 'HTTP')
        const meta = endpoint(r.target, r.label, root(u.path), router, r.from)
        const item = insert(u.path, r, meta, [u.path, r.from, router].join('|'))
        definitions.push({ item, r })
        handlers.push(item)
      }
  const routes = [...new Set(handlers)]
  function request(u: Unit, r: Ref) {
    const info = endpoint(r.target, r.label, root(u.path), 'Client')
    let candidates = routes.filter((n) => {
      const m = n.endpoint!
      return (
        m.host === info.host &&
        (m.method === 'ANY' || m.method === 'ROUTE' || m.method === info.method) &&
        accepts(m.route, info.route)
      )
    })
    const same = candidates.filter((n) => n.endpoint!.root === info.root)
    if (same.length) candidates = same
    else if (info.root && candidates.length === 1 && candidates[0].endpoint!.root) candidates = []
    const exact = candidates.filter((n) => n.endpoint!.route === info.route)
    if (exact.length) candidates = exact
    if (candidates.length === 1 && r.confidence !== 'open')
      return { id: candidates[0].id, certainty: 'likely' as const }
    info.candidates = candidates.map((n) => n.id)
    const client = insert(u.path, r, info, 'request:' + info.application)
    if (candidates.length > 1)
      client.meta = info.method + ' · ' + candidates.length + ' mögliche Handler'
    return {
      id: client.id,
      certainty: r.confidence === 'open' || candidates.length ? ('open' as const) : ('exact' as const),
    }
  }
  return { request, definitions }
}
