import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { parseFile } from '../src/analysis/parsers'
import { link } from '../src/analysis/link'
import { type Source, indexGraph, type Graph, type Rel } from '../src/analysis/model'
import { compare, impact } from '../src/analysis/inspect'
import { project, diffGraph, initial, views, type View } from '../src/graph/project'
import { layout, layouts, type Layout } from '../src/graph/layout'
import { search } from '../src/analysis/search'
import { store, fileKey, type Workspace } from '../src/storage/db'
import { local, defaults, repoName } from '../src/storage/import'
import { csv, markdown, mermaid, graphml } from '../src/storage/export'
import { demo } from '../src/demo'
import { zipSync, strToU8 } from 'fflate'
async function analyze(sources: Source[]) {
  const units = []
  for (const file of sources) units.push(await parseFile(file))
  const graph = link(units, sources)
  return {
    sources,
    graph,
    name: 'Fixture',
    date: 0,
    key: 'test',
    elapsed: 0,
    cached: 0,
  } satisfies Workspace
}
const fixture = (obj: Record<string, string>) =>
  analyze(Object.entries(obj).map(([path, code]) => ({ path, code })))
function connects(g: Graph, type: Rel, from: string, to: string) {
  const idx = indexGraph(g)
  return g.edges.find(
    (e) =>
      e.type === type &&
      (e.from === from || idx.nodes.get(e.from)?.name === from) &&
      (e.to === to || idx.nodes.get(e.to)?.name === to),
  )
}
describe('Syntax und Auflösung', () => {
  it('bewahrt Positionen und Handler in einer HTML-Einzeldatei mit 12.000 Zeilen', async () => {
    const code = [
      '<!doctype html>',
      '<style>.cta {color:var(--ink)} :root{--ink:black} @media print { .cta {display:none} }</style>',
      '<button class="cta" onclick="submitOrder()">Bestellen</button>',
      ...Array.from({ length: 12000 }, (_, i) => '<p>' + i + '</p>'),
      '<script>',
      'function submitOrder() { return send() }',
      'function send(){ return fetch("/orders") }',
      '</script>',
    ].join('\n')
    const { graph: g } = await fixture({ 'store.html': code })
    expect(g.items.find((n) => n.name === 'submitOrder')?.line).toBe(12005)
    expect(connects(g, 'calls', 'submitOrder', 'send')?.line).toBe(12005)
    expect(connects(g, 'listens', 'click', 'submitOrder')).toBeTruthy()
    expect(connects(g, 'styles', 'button.cta', '.cta')).toBeTruthy()
    expect(connects(g, 'styles', '.cta', '--ink')).toBeTruthy()
    expect(g.items.find((n) => n.kind === 'media')?.name).toBe('print')
    expect(connects(g, 'requests', 'send', '/orders')?.confidence).toBe('exact')
  })
  it('vermeidet Aufrufe in Strings und Kommentaren und führt nichts aus', async () => {
    const { graph: g } = await fixture({
      'unsafe.js':
        "throw new Error('test'); // dangerous() \n const demo = 'dangerous()'; function dangerous(){}",
    })
    expect(g.edges.find((e) => e.type === 'calls' && e.to.includes('dangerous'))).toBeUndefined()
  })
  it('beachtet Verschattung, lokale Bindungen und offene Methoden', async () => {
    const { graph: g } = await fixture({
      'a.ts': `function run(){}; function a(run:()=>void){ run() };function b(){ obj.run();run() };function test(){ { const inner=()=>0 };inner() }`,
    })
    const idx = indexGraph(g)
    const call = connects(g, 'calls', 'a', 'run')!
    expect(idx.nodes.get(call.to)?.kind).toBe('parameter')
    expect(call.confidence).toBe('likely')
    expect(connects(g, 'calls', 'b', 'obj.run')?.confidence).toBe('open')
    expect(connects(g, 'calls', 'b', 'run')?.confidence).toBe('exact')
    expect(connects(g, 'calls', 'test', 'inner')?.confidence).toBe('open')
  })
  it('liest React-Props, Events, Typimporte und umbenannte Re-Exports', async () => {
    const { graph: g } = await fixture({
      'package.json': '{"dependencies":{"react":"19"}}',
      'src/App.tsx': `import {Button as Submit} from './ui'
 import type {Props} from './types'
 export default function App({title}: Props){function submit(){fetch('/ok')} return <Submit title={title} onClick={submit}/> }`,
      'src/ui/index.ts': `export { default as Button } from './Button'`,
      'src/ui/Button.tsx': `export default function Button(){return <button/>}`,
      'src/types.ts': 'export interface Props { title: string }',
    })
    expect(connects(g, 'renders', 'App', 'Button')?.label).toBe('title, onClick')
    expect(connects(g, 'listens', 'click', 'submit')?.confidence).toBe('exact')
    expect(g.findings.some((f) => f.title === 'Import prüfen')).toBe(false)
    expect(g.info.frameworks).toContain('React')
  })
  it('findet Next-Routen, TS-Aliase und dynamische Requests', async () => {
    const { graph: g } = await fixture({
      'app/api/users/route.ts': `import {load} from '@/db'
 export async function GET(){return load()}`,
      'tsconfig.json': '{"compilerOptions":{"paths":{"@/*":["src/*"]}}}',
      'src/db.ts': 'export function load(){return []}',
      'app/page.tsx': `export default function Page(){fetch('/api/users'); fetch(path);return <div/>}`,
    })
    expect(connects(g, 'requests', 'Page', '/api/users')?.confidence).toBe('likely')
    expect(connects(g, 'requests', 'Page', 'path')?.confidence).toBe('open')
    expect(connects(g, 'handles', '/api/users', 'GET')).toBeTruthy()
    expect(connects(g, 'calls', 'GET', 'load')).toBeTruthy()
    expect(g.info.entries).toContain('app/page.tsx')
  })
  it('verfolgt Python-Aliase, Vererbung und SQL', async () => {
    const { graph: g } = await fixture({
      'api/main.py': `from .service import run as start
class Base:
    pass
class Result(Base):
    def send(self):
        return start()
`,
      'api/service.py': `def run():
    return conn.execute("SELECT id FROM orders")
`,
      'schema.sql':
        'CREATE TABLE orders(id integer, customer int REFERENCES users(id)); CREATE TABLE users(id int);',
    })
    expect(g.findings.filter((f) => f.level === 'error')).toEqual([])
    expect(connects(g, 'imports', 'api/main.py', 'api/service.py')).toBeTruthy()
    expect(connects(g, 'calls', 'send', 'run')?.confidence).toBe('exact')
    expect(connects(g, 'extends', 'Result', 'Base')).toBeTruthy()
    expect(connects(g, 'query', 'run', 'orders')?.confidence).toBe('likely')
    expect(connects(g, 'foreign', 'orders', 'users')).toBeTruthy()
  })
  it.each([
    ['Main.java', 'class Main { int sum(int a){ return a+1; } }'],
    ['f.c', 'int sum(int a){ return a+1; }'],
    ['f.cpp', 'int sum(int a){ return a+1; }'],
    ['f.go', 'package main\nfunc sum(a int) int { return a+1 }\n'],
    ['f.rs', 'pub fn sum(a:i32) -> i32 { a+1 }'],
    ['f.sh', 'sum() { echo 1; }\nsum\n'],
  ])('lädt den WASM-Parser für %s', async (path, code) => {
    const u = await parseFile({ path, code })
    expect(u.findings.filter((f) => f.level === 'error')).toEqual([])
    expect(u.items.some((i) => i.name === 'sum')).toBe(true)
  })
  it.each([
    ['a.json', '{"debug":true}'],
    ['a.yml', 'debug: true'],
    ['a.toml', 'debug = true'],
  ])('liest Konfiguration %s', async (path, code) => {
    const u = await parseFile({ path, code })
    expect(u.items[1].name).toBe('debug')
  })
  it('erkennt Zyklen, Komplexität und indirekten Impact', async () => {
    const { graph: g } = await fixture({
      'a.ts': `import {b} from './b';export function a(){return b()}`,
      'b.ts': `import {c} from './c';export function b(){if(x&&y)return c();return 0}`,
      'c.ts': `import {a} from './a';export function c(){return a()}`,
    })
    expect(g.findings.filter((f) => f.title === 'Importzyklus')).toHaveLength(1)
    const idx = indexGraph(g),
      hit = impact('c.ts', idx)
    expect(hit.get('b.ts')?.depth).toBe(1)
    expect(hit.get('a.ts')?.depth).toBe(2)
    expect(g.items.find((n) => n.name === 'b')?.cost).toBe(3)
    expect(hit.has('c.ts')).toBe(false)
  })
  it('unterscheidet Verwechslungen mit gleichnamigen Funktionen in anderen Dateien', async () => {
    const { graph: g } = await fixture({
      'main.ts': 'function start(){return run()}',
      'other.ts': 'export function run(){}',
    })
    expect(connects(g, 'calls', 'start', 'run')?.confidence).toBe('open')
  })
  it('meldet Fehler dateibezogen', async () => {
    const { graph: g } = await fixture({ 'bad.ts': 'const 123 =', 'ok.ts': 'function ok(){}' })
    expect(g.findings.some((f) => f.level === 'error' && f.id === 'bad.ts')).toBe(true)
    expect(g.items.some((n) => n.name === 'ok')).toBe(true)
  })
})
describe('Modell und Ansichten', () => {
  it('führt ein Argument und einen JSX-Prop mit begründeter Unsicherheit zu den Parametern', async () => {
    const { graph: g } = await fixture({
      'page.tsx':
        "function show(text){return text} function Child({title}){return <b>{title}</b>} export function Page(){const msg='hi';show(msg);return <Child title={msg}/>}",
    })
    expect(connects(g, 'data', 'text', 'msg')?.confidence).toBe('likely')
    expect(connects(g, 'data', 'title', 'msg')?.label).toBe('Prop title')
  })
  it('erhält bei Tree-sitter-Edits Unicode, Spannen und den neuen Funktionsnamen', async () => {
    const code = 'def summe(x):\n    hinweis = "Größe"\n    return x + 1\n'
    const next = code.replace('summe', 'wert').replace('x + 1', 'x + 21')
    await parseFile({ path: 'test_edit.py', code })
    const changed = await parseFile({ path: 'test_edit.py', code: next })
    const fresh = await parseFile({ path: 'neu.py', code: next })
    expect(changed.incremental).toBe(true)
    expect(changed.items.slice(1).map((n) => [n.name, n.line, n.end, n.kind, n.cost])).toEqual(
      fresh.items.slice(1).map((n) => [n.name, n.line, n.end, n.kind, n.cost]),
    )
  })
  it('findet neue Ordner und entfernte Dateien im visuellen Vergleich', async () => {
    const old = await fixture({ 'old.ts': 'export const A=1', 'x.ts': "import './old'" })
    const current = await fixture({
      'features/new.ts': 'export const value=1',
      'x.ts': "import './features/new'",
    })
    const v = diffGraph(current, old, initial)
    expect(v.changes?.get('old.ts')).toBe('removed')
    expect(v.changes?.get('features/new.ts')).toBe('added')
    expect(v.changes?.get('x.ts')).toBe('changed')
    expect(v.edges.map((e) => e.change).sort()).toEqual(['added', 'removed'])
    expect(compare(old, current).some((c) => c.label === 'Modul features')).toBe(true)
  })
  it('fasst große Einzeldateien in belegte Zeilenbereiche zusammen', async () => {
    const w = await fixture({
      'big.html':
        '<script>function f0(){return 1}\n' +
        Array.from({ length: 1100 }, (_, i) => 'function f' + (i + 1) + '(){return f' + i + '()}').join(
          '\n',
        ) +
        '</script>',
    })
    const idx = indexGraph(w.graph)
    const v = project(w.graph, idx, { ...initial, detail: 'symbols', focus: 'big.html' })
    expect(v.groups.size).toBeGreaterThan(1)
    expect(v.nodes.length).toBeLessThanOrEqual(18)
    expect(v.edges.length).toBeGreaterThan(0)
    const drill = project(w.graph, idx, { ...initial, detail: 'symbols', expanded: ['segment:1'] })
    expect(drill.nodes.every((n) => n.kind === 'function')).toBe(true)
  })
  it('löst den Checkout bis zum Datenbankzugriff auf', async () => {
    const { graph: g } = await analyze(demo.sources)
    expect(connects(g, 'listens', 'click', 'submitOrder')).toBeTruthy()
    expect(connects(g, 'calls', 'submitOrder', 'sendOrder')).toBeTruthy()
    expect(connects(g, 'calls', 'sendOrder', 'postOrder')).toBeTruthy()
    expect(connects(g, 'requests', 'postOrder', '/api/orders')?.confidence).toBe('likely')
    expect(connects(g, 'handles', '/api/orders', 'save_order')).toBeTruthy()
    expect(connects(g, 'query', 'save_order', 'orders')).toBeTruthy()
  })
  it('liest Commit-Metadaten lokaler Git-ZIP-Dateien', async () => {
    const data = zipSync({
      '.code-atlas-ref.json': strToU8(
        JSON.stringify({ repo: 'localrepo', ref: 'v1', sha: '1'.repeat(40) }),
      ),
      'src/index.ts': strToU8('export const answer = 42'),
    })
    const out = await local(
      {
        mode: 'local',
        gitignore: true,
        rules: defaults,
        files: [new File([new Uint8Array(data)], 'test.zip')],
      },
      () => {},
    )
    expect(out.ref).toBe('v1 · 11111111')
    expect(out.sources[0].path).toBe('src/index.ts')
  })

  it('erkennt Verschiebung, geänderte Struktur, Endpunkt und neuen Zyklus', async () => {
    const a = await fixture({
      'a.ts': 'function old(){return 123}',
      'types.ts': 'interface T {id:string}',
    })
    const b = await fixture({
      'new.ts': 'function renamed(){return 123}',
      'types.ts': 'interface T {id:number}',
      'api.ts': "import './b';fetch('/x')",
      'b.ts': "import './api'",
    })
    const changes = compare(a, b)
    expect(changes.some((c) => c.status === 'moved')).toBe(true)
    expect(changes.some((c) => c.label === 'T' && c.status === 'changed')).toBe(true)
    expect(changes.some((c) => c.label === '/x' && c.status === 'added')).toBe(true)
    expect(changes.some((c) => c.label === 'Neuer Importzyklus')).toBe(true)
  })
  it('rendert alle Ansichten mit existierenden Enden', async () => {
    const w = await analyze(demo.sources),
      idx = indexGraph(w.graph)
    expect(w.graph.findings.filter((f) => f.level === 'error')).toEqual([])
    for (const view of Object.keys(views) as View[]) {
      const v = project(w.graph, idx, { ...initial, view, impactRoot: 'src/store/cartStore.ts' })
      expect(v.nodes.length, view).toBeGreaterThan(0)
      const ids = new Set(v.nodes.map((n) => n.id))
      for (const e of v.edges) expect(ids.has(e.from) && ids.has(e.to)).toBe(true)
      for (const mode of Object.keys(layouts) as Layout[]) {
        const draw = layout(v, mode, view === 'treemap' ? 'loc' : '')
        expect(draw.boxes.every((b) => Number.isFinite(b.x + b.y))).toBe(true)
      }
    }
  })
  it('erzeugt maschinenlesbare Exporte mit Quellinformationen', async () => {
    const w = await analyze(demo.sources),
      g = w.graph,
      v = project(g, indexGraph(g), initial)
    expect(csv(g)).toContain('"imports"')
    expect(graphml(g)).toContain('k_confidence')
    expect(mermaid(v.nodes, v.edges)).toContain('flowchart TD')
    expect(markdown(w, v)).toContain('cartStore.ts')
  })
  it('liest verschachtelte Ausschlüsse, Negation, ZIP und ignoriert Pfad-Sprünge', async () => {
    const data = zipSync(
      Object.fromEntries(
        Object.entries({
          'project/.gitignore': '*.test.ts\n!keep.test.ts',
          'project/x.ts': 'run()',
          'project/bad.test.ts': '',
          'project/keep.test.ts': '',
          'project/tmp/.gitignore': '*.py',
          'project/tmp/bad.py': '',
          'project/dist/x.ts': '',
          'project/../escape.js': '',
          'project/extra.js': '',
          'project/.env': 'test',
        }).map(([p, c]) => [p, strToU8(c)]),
      ),
    )
    const out = await local(
      {
        mode: 'local',
        gitignore: true,
        rules: defaults + '\nextra.js',
        files: [new File([new Uint8Array(data)], 'fixture.zip')],
      },
      () => {},
    )
    expect(out.sources.map((s) => s.path)).toEqual(['keep.test.ts', 'x.ts'])
    expect(repoName('https://github.com/user/repo.git')).toBe('user/repo')
    expect(() => repoName('https://example.com/a')).toThrow()
  })
  it('findet Quelltext in Kommentaren mit RegExp und Filter', async () => {
    const w = await fixture({ 'f.ts': '// TODO 43\nconst c=0', 'd.py': '# TODO 1' })
    const spec = {
      q: 'TODO +\\d+',
      regex: true,
      language: 'TypeScript',
      kind: 'source',
      folder: '',
      items: w.graph.items,
      sources: w.sources,
    }
    expect(search(spec)).toHaveLength(1)
    expect(() => search({ ...spec, q: '[' })).toThrow()
  })
  it('speichert Arbeitsbereich und invalidiert Dateischlüssel', async () => {
    const w = await fixture({ 'app.js': 'function test(){}' })
    await store.save(w)
    expect((await store.read(w.key))?.graph.items).toEqual(w.graph.items)
    expect(await fileKey(w.sources[0])).not.toBe(await fileKey({ path: 'app.js', code: 'changed()' }))
    await store.remove(w.key)
    expect(await store.list()).toEqual([])
  })
})
