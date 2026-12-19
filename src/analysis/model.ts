export const extensions: Record<string, string> = {
  js: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  jsx: 'JSX',
  ts: 'TypeScript',
  mts: 'TypeScript',
  cts: 'TypeScript',
  tsx: 'TSX',
  html: 'HTML',
  htm: 'HTML',
  css: 'CSS',
  py: 'Python',
  pyw: 'Python',
  java: 'Java',
  c: 'C',
  h: 'C',
  cpp: 'C++',
  cc: 'C++',
  hpp: 'C++',
  cxx: 'C++',
  rs: 'Rust',
  go: 'Go',
  sql: 'SQL',
  json: 'JSON',
  jsonc: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  toml: 'TOML',
  sh: 'Shell',
  bash: 'Shell',
  zsh: 'Shell',
  md: 'Markdown',
  txt: 'Text',
  xml: 'XML',
  lock: 'Text',
  mod: 'Text',
  vue: 'Vue',
  svelte: 'Svelte',
  scss: 'SCSS',
  php: 'PHP',
  cs: 'C#',
  rb: 'Ruby',
  kt: 'Kotlin',
  swift: 'Swift',
  dockerfile: 'Dockerfile',
  makefile: 'Makefile',
}
export const base = (s: string) => s.split('/').pop() || s
export const dir = (s: string) => (s.includes('/') ? s.slice(0, s.lastIndexOf('/')) : '')
export const lang = (s: string) => extensions[base(s).split('.').pop()!.toLowerCase()] ?? 'Text'
export const countLines = (s: string) =>
  s ? (s.match(/\n/g)?.length || 0) + Number(!s.endsWith('\n')) : 0
export const kindNames = {
  file: 'Datei',
  folder: 'Modul',
  class: 'Klasse',
  interface: 'Interface',
  function: 'Funktion',
  component: 'Komponente',
  method: 'Methode',
  variable: 'Variable',
  parameter: 'Parameter',
  package: 'Paket',
  event: 'Ereignis',
  api: 'Endpunkt',
  table: 'Tabelle',
  selector: 'Selektor',
  property: 'CSS-Variable',
  media: 'Media Query',
  element: 'Element',
  config: 'Konfiguration',
  unknown: 'Offenes Ziel',
}
export const relNames = {
  contains: 'Enthält',
  imports: 'Import',
  exports: 'Export',
  calls: 'Aufruf',
  extends: 'Vererbung',
  renders: 'Komponente',
  reads: 'Zugriff',
  data: 'Datenfluss',
  listens: 'Listener',
  triggers: 'Auslöser',
  requests: 'API-Aufruf',
  handles: 'Handler',
  query: 'SQL-Zugriff',
  foreign: 'Fremdschlüssel',
  styles: 'Stil',
  links: 'Verweis',
  declares: 'Paketangabe',
}
export type Kind = keyof typeof kindNames
export type Rel = keyof typeof relNames
export type Confidence = 'exact' | 'likely' | 'open'
export const certNames = { exact: 'Aufgelöst', likely: 'Wahrscheinlich', open: 'Offen' }
export type Source = { path: string; code: string }
export type Item = {
  id: string
  name: string
  kind: Kind
  path: string
  line: number
  end: number
  col: number
  parent?: string
  doc?: string
  params?: string
  returns?: string
  cost: number
  exported?: boolean
  shape?: string
  meta?: string
}
export type Edge = {
  from: string
  to: string
  type: Rel
  confidence: Confidence
  path: string
  line: number
  label?: string
}
export type Ref = {
  from: string
  target: string
  type: Rel
  line: number
  confidence?: Confidence
  label?: string
  direct?: boolean
  args?: { name: string; index: number; id?: string; prop?: string }[]
}
export type Binding = {
  source: string
  line: number
  local?: string
  remote?: string
  used?: boolean
  reexport?: boolean
}
export type Finding = {
  id: string
  title: string
  detail: string
  line: number
  level: 'info' | 'warn' | 'error'
  related?: string[]
}
export type Unit = {
  path: string
  items: Item[]
  imports: Binding[]
  refs: Ref[]
  exports: Record<string, string>
  findings: Finding[]
  deps: string[]
  entry?: string
  workspace?: string
  isMono?: boolean
  incremental?: boolean
  aliases?: [string, string][]
}
export type Info = {
  frameworks: string[]
  tools: string[]
  entries: string[]
  configs: string[]
  managers: string[]
  mono: boolean
  languages: string[]
}
export type Graph = { items: Item[]; edges: Edge[]; findings: Finding[]; info: Info }
export const isFunction = (k: Kind) => ['function', 'method', 'component'].includes(k)
export class Collector {
  u: Unit
  ids = new Map<string, number>()
  constructor(public file: Source) {
    const path = file.path
    this.u = {
      path,
      items: [
        {
          id: path,
          name: base(path),
          kind: 'file',
          path,
          line: 1,
          end: countLines(file.code),
          col: 1,
          cost: 0,
        },
      ],
      imports: [],
      refs: [],
      exports: Object.create(null),
      findings: [],
      deps: [],
    }
  }
  add(
    kind: Kind,
    name: string,
    line: number,
    end = line,
    parent = this.file.path,
    extra: Partial<Item> = {},
  ): Item {
    const key = this.file.path + '::' + kind + ':' + name
    const n = this.ids.get(key) ?? 0
    this.ids.set(key, n + 1)
    const item = {
      id: key + (n ? '#' + n : ''),
      name,
      kind,
      line,
      end,
      parent,
      path: this.file.path,
      col: 1,
      cost: isFunction(kind) ? 1 : 0,
      ...extra,
    }
    this.u.items.push(item)
    return item
  }
  ref(from: string, type: Rel, target: string, line: number, options: Partial<Ref> = {}) {
    if (target) this.u.refs.push({ from, type, target: target.slice(0, 320), line, ...options })
  }
  problem(detail: string, line = 1, level: Finding['level'] = 'warn', title = 'Parser-Hinweis') {
    this.u.findings.push({ id: this.file.path, title, line, detail, level })
  }
}
export function lookup<T>(items: T[], key: (a: T) => string) {
  const map = new Map<string, T[]>()
  for (const i of items) {
    const k = key(i)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(i)
  }
  return map
}
export function indexGraph(g: Graph) {
  return {
    nodes: new Map(g.items.map((n) => [n.id, n])),
    incoming: lookup(g.edges, (e) => e.to),
    outgoing: lookup(g.edges, (e) => e.from),
    byFile: lookup(g.items, (n) => n.path),
    children: lookup(g.items, (n) => n.parent || ''),
  }
}
export type Index = ReturnType<typeof indexGraph>
