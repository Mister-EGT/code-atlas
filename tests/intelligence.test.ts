import 'fake-indexeddb/auto'
import { it, expect } from 'vitest'
import { link } from '../src/analysis/link'
import { parseFile } from '../src/analysis/parsers'
import { indexGraph, type Graph } from '../src/analysis/model'
import { semantic } from '../src/analysis/semantic'
import { controlFlow } from '../src/analysis/control'
import { paths, check, parseRules, makeRule, handoff, query } from '../src/analysis/explorer'
import { project, initial } from '../src/graph/project'
import { backup, restoreBackup } from '../src/storage/backup'
import { store } from '../src/storage/db'
import { indexed, search } from '../src/analysis/search'
import { compare } from '../src/analysis/inspect'
import { report } from '../src/analysis/report'
async function workspace(files: Record<string, string>, typed = false) {
  const sources = Object.entries(files).map(([path, code]) => ({ path, code }))
  const units = await Promise.all(sources.map(parseFile))
  if (typed) semantic(units, sources)
  return {
    name: 'fixture',
    date: 0,
    graph: link(units, sources, 'proj'),
    sources,
    elapsed: 0,
    cached: 0,
    key: 'a',
  }
}
function find(g: Graph, name: string) {
  return g.items.find((n) => n.name === name)!
}
it('scopes, closure, hoisted call, shadowed name and lexical columns', async () => {
  const { graph: g } = await workspace({
    'a.js':
      'function out(){ helper(); function helper(){}; {const helper=1; helper()} return ()=>helper() }',
  })
  const idx = indexGraph(g),
    calls = g.edges.filter((e) => e.type === 'calls')
  expect(calls).toHaveLength(3)
  expect(calls[0]).toMatchObject({ line: 1, col: 17, confidence: 'exact', evidence: 'lexical' })
  expect(idx.nodes.get(calls[1].to)?.kind).toBe('variable')
  expect(calls[1].confidence).toBe('likely')
  expect(calls[0].to).toBe(calls[2].to)
  expect(g.scopes!.some((s) => s.kind === 'block')).toBe(true)
  expect(find(g, 'out').identity).toContain('proj|a.js')
})
it('module script imports are scoped independently', async () => {
  const { graph: g } = await workspace({
    'index.html':
      '<script type="module">import {sum} from "./a.js";sum()</script>\n<script type="module">sum()</script>',
    'a.js': 'export function sum(){}',
  })
  expect(g.edges.filter((e) => e.type === 'calls').map((e) => [e.line, e.confidence])).toEqual([
    [1, 'exact'],
    [2, 'open'],
  ])
})
it('same named APIs with route groups, host and route parameter stay distinct', async () => {
  const { graph: g } = await workspace({
    'apps/x/app/(admin)/api/v1/[id]/route.ts': 'export function GET(){}',
    'apps/x/a.js': "fetch('/api/v1/42');fetch('https://api.example/api/v1/42')",
  })
  const api = g.items.find((n) => n.endpoint?.handler)!
  expect(api.endpoint).toMatchObject({
    application: 'apps/x',
    version: 'v1',
    parameters: ['[id]'],
    router: 'App Router',
  })
  const calls = g.edges.filter((e) => e.type === 'requests')
  expect(calls[0]).toMatchObject({ to: api.id, confidence: 'likely' })
  expect(calls[1].to).not.toBe(api.id)
})
it('avoids collapsing routers with same literal path', async () => {
  const { graph: g } = await workspace({
    'a.js': "function one(){};app.get('/x',one);router.get('/x',()=>1);fetch('/x')",
  })
  const a = g.items.filter((n) => n.endpoint?.handler)
  expect(a).toHaveLength(2)
  expect(g.edges.find((e) => e.type === 'requests')?.confidence).toBe('open')
})
it('compiler adds a typed cross-module method binding without running code', async () => {
  const files = {
    'service.ts': 'export class Service { save() { return 1 } }',
    'ui.ts': "import { Service } from './service'\nexport function click(s:Service){ return s.save() }",
  }
  const plain = (await workspace(files)).graph,
    typed = (await workspace(files, true)).graph
  expect(plain.edges.find((e) => e.type === 'calls')?.confidence).toBe('open')
  expect(typed.edges.find((e) => e.type === 'calls')).toMatchObject({
    to: find(typed, 'save').id,
    confidence: 'likely',
    line: 2,
    path: 'ui.ts',
    evidence: 'typescript',
  })
})
it('AST control flow preserves loop, switch fallthrough, catch, finally and return', async () => {
  const src =
    'async function save(x){\ntry {\nwhile(x){switch(x){case 1: x--;continue; default:break} if(x<0) throw x;return await store(x)}\n} catch(e){return 0} finally { cleanup() }\n}'
  const { graph: g } = await workspace({ 'save.ts': src })
  const fn = find(g, 'save'),
    flow = controlFlow(src, fn)
  expect(fn.cost).toBe(5)
  for (const kind of [
    'Try',
    'Switch',
    'Await',
    'Catch',
    'Throw',
    'Finally',
    'Continue',
    'Aufruf',
    'Schleife',
  ])
    expect(flow.blocks.some((n) => n.kind === kind)).toBe(true)
  for (const block of flow.blocks.filter((n) => n.kind === 'Return'))
    expect(flow.blocks.find((b) => b.id === flow.arcs.find((e) => e.from === block.id)?.to)?.kind).toBe(
      'Finally',
    )
  expect(flow.blocks.find((n) => n.kind === 'Await')?.line).toBe(3)
})
it('shortest path, alternatives, direction, confidence, exclusions and evidence', async () => {
  const { graph: g } = await workspace({
    'app.ts': 'function a(){b();c()}\nfunction b(){d()}\nfunction c(){d()}\nfunction d(){}',
  })
  const idx = indexGraph(g),
    a = find(g, 'a').id,
    d = find(g, 'd').id
  const f = { direction: 'out' as const, max: 3, type: 'calls' as const }
  const r = paths(idx, a, d, f)
  expect(r.result).toHaveLength(2)
  expect(r.result[0].edges.map((e) => e.line)).toEqual([1, 2])
  expect(paths(idx, d, a, { ...f, direction: 'in' }).result).toHaveLength(2)
  for (const filter of [{ max: 1 }, { exclude: 'app.ts' }, { confidence: 'likely' as const }])
    expect(paths(idx, a, d, { ...f, ...filter }).result).toHaveLength(0)
  expect(query(g, idx, 'callers', d, 1).nodes.map((n) => n.name)).toEqual(['b', 'd', 'c'])
})
it('rule evidence, handoff and JSON validation', async () => {
  const { graph: g } = await workspace({
    'src/components/x.ts': "function load(){\n db.from('orders')\n}",
  })
  const rules = parseRules(JSON.stringify([makeRule('db')])),
    idx = indexGraph(g)
  const hits = check(g, idx, rules)
  expect(hits[0].line).toBe(2)
  expect(handoff(g, idx, hits, 'Codex')).toContain('src/components/x.ts:2')
  expect(() => parseRules('[{"kind":"weird"}]')).toThrow()
})
it('clusters, dense edge bundles, drilldown and preserved endpoints', async () => {
  const files = Object.fromEntries(
    Array.from({ length: 50 }, (_, i) => [
      'x' + i + '.ts',
      Array.from({ length: i }, (_, j) => "import './x" + j + "'").join('\n'),
    ]),
  )
  const { graph: g } = await workspace(files),
    idx = indexGraph(g)
  const v = project(g, idx, initial)
  let total = v.edges.reduce((a, e) => a + e.count, 0)
  for (const n of v.nodes) {
    const ids = v.groups.get(n.id)!.map((m) => m.id)
    const sub = project(g, idx, { ...initial, drill: ids })
    expect(sub.nodes.map((n) => n.id).sort()).toEqual(ids.sort())
    total += sub.edges.length
  }
  expect(total).toBe(1225)
})
it('ignores formatting, detects changed signatures and moved files', async () => {
  const a = await workspace({ 'a.ts': 'export function add(x: number){return x+1}' })
  const b = await workspace({ 'a.ts': '// header\nexport function add( x:number ) { return x + 1; }' })
  expect(compare(a, b)).toEqual([])
  const c = await workspace({ 'a.ts': 'export function add(x:string){return x+1}' })
  expect(
    compare(a, c).some(
      (v) => v.label === 'add' && v.status === 'changed' && v.detail.includes('Signatur'),
    ),
  ).toBe(true)
  const d = await workspace({ 'b.ts': a.sources[0].code })
  expect(report(a, d).changes.some((v) => v.status === 'moved' && v.before?.kind === 'file')).toBe(true)
})
it('incremental persistent search and full pagination inventory', async () => {
  const w = await workspace({ 'x.ts': '// träger\n'.repeat(1600) + 'const calculateValue = 1' })
  const spec = {
    q: 'träger',
    items: w.graph.items,
    sources: w.sources,
    language: '',
    folder: '',
    kind: 'source',
    regex: false,
  }
  expect(await indexed(spec, 'revision', 10 ** 7)).toHaveLength(1600)
  expect(search({ ...spec, kind: 'variable', q: 'clvl', mode: 'fuzzy' })).toHaveLength(1)
  expect(search({ ...spec, kind: 'variable', q: 'Value', mode: 'prefix' })).toHaveLength(0)
  expect((await store.prune(0)).removed).toBeGreaterThan(0)
})
it('cache LRU excludes workspaces and keeps recently touched units', async () => {
  const file = await parseFile({ path: 'x.ts', code: 'export function f(){}' })
  await store.clearCache()
  await store.cache('a', file)
  await store.cache('b', file)
  await new Promise((r) => setTimeout(r, 5))
  await store.cached('a')
  expect((await store.prune(JSON.stringify(file).length * 2)).count).toBe(1)
  expect(await store.cached('b')).toBeUndefined()
  expect(await store.cached('a')).toBeTruthy()
})
it('backup validates paths and restores rules without trusting a graph', async () => {
  const w = await workspace({ 'x.ts': 'const test = 1' })
  const text = backup({ ...w, rules: [makeRule('cycles')] })
  expect((await restoreBackup(text)).sources).toEqual(w.sources)
  expect((await restoreBackup(text)).rules).toHaveLength(1)
  await expect(restoreBackup(text.replace('x.ts', '../x.ts'))).rejects.toThrow()
})
it('Vue and Svelte scripts, handlers, SCSS and text coverage', async () => {
  const { graph: g } = await workspace({
    'App.vue':
      '<template><button @click="save">OK</button></template>\n<script setup lang="ts">function save(){}</script>',
    'App.svelte': '<script>function run(){}</script>\n<button on:click={run}>OK</button>',
    'app.scss': '$color: red; .main { color: $color; &:hover { color:green } }',
    'file.php': '<?php echo 1; ?>',
  })
  expect(g.findings.filter((f) => f.level === 'error')).toEqual([])
  expect(
    g.edges
      .filter((e) => e.type === 'listens')
      .map((e) => [indexGraph(g).nodes.get(e.to)?.name, e.line]),
  ).toEqual([
    ['save', 1],
    ['run', 2],
  ])
  expect(g.edges.find((e) => e.type === 'styles' && e.from.includes('selector'))?.to).toBe(
    find(g, '$color').id,
  )
  expect(find(g, 'App.vue').coverage).toBe('partial')
  expect(find(g, 'file.php').coverage).toBe('text')
})

it('conservatively invalidates reverse dependencies and produces identical edges', async () => {
  const { remember, reuse } = await import('../src/analysis/incremental')
  const { fileKey } = await import('../src/storage/db')
  const prepare = async (value: string) => {
    const files = {
      'leaf.ts': value,
      'top.ts': "import {leaf} from './leaf'; export function top(){return leaf()}",
      'caller.ts': "import {top} from './top'; function run(){return top()}",
      'stable.ts': 'const x=1;function read(){return x}',
    }
    const sources = Object.entries(files).map(([path, code]) => ({ path, code }))
    const units = await Promise.all(
      sources.map(async (f) => ({ ...(await parseFile(f)), contentKey: await fileKey(f) })),
    )
    return { sources, units }
  }
  const a = await prepare('export function leaf(){return 1}'),
    b = await prepare('export function replacement(){return 5}')
  const cache = remember(a.units, link(a.units, a.sources, 'p'), 10 ** 7)
  const fresh = link(b.units, b.sources, 'p'),
    valid = reuse(cache, b.units, 'p')
  expect([...valid.keys()]).toEqual(['stable.ts'])
  expect(link(b.units, b.sources, 'p', valid).edges).toEqual(fresh.edges)
  expect(reuse(cache, b.units, 'other').size).toBe(0)
})
it('destructured function references, object methods and async data provenance', async () => {
  const { graph: g } = await workspace({
    'x.ts':
      "function save(){};const registry={save,run(){}};const {save:alias}=registry; async function invoke(){alias();registry.run();const response=await fetch('/api/v1');return response}",
  })
  const idx = indexGraph(g)
  expect(
    g.edges
      .filter((e) => e.type === 'calls' && e.confidence !== 'open')
      .map((e) => idx.nodes.get(e.to)?.name),
  ).toEqual(['save', 'run'])
  expect(
    g.edges.some(
      (e) =>
        e.type === 'data' &&
        idx.nodes.get(e.from)?.name === 'response' &&
        idx.nodes.get(e.to)?.name === '/api/v1' &&
        e.confidence === 'likely',
    ),
  ).toBe(true)
})
it('distinguishes a React state setter, prop and variable mutation', async () => {
  const { graph: g } = await workspace({
    'ui.tsx':
      'function Card({value}){ return <b>{value}</b> } export function App(){const [count,setCount]=useState(0);const a=[]; a.push(count);return <Card value={count} />}',
  })
  const idx = indexGraph(g)
  expect(
    g.edges.some(
      (e) =>
        e.type === 'writes' &&
        idx.nodes.get(e.to)?.name === 'count' &&
        idx.nodes.get(e.from)?.name === 'setCount',
    ),
  ).toBe(true)
  expect(g.edges.some((e) => e.type === 'data' && e.label === 'Prop value')).toBe(true)
  expect(g.edges.some((e) => e.type === 'mutates' && idx.nodes.get(e.to)?.name === 'a')).toBe(true)
})
it('uses path conditions for CommonJS package exports', async () => {
  const { graph: g } = await workspace({
    'lib/package.json':
      '{"name":"shared","exports":{".":{"require":"./index.cjs","import":"./index.js"}}}',
    'lib/index.cjs': 'module.exports = {}',
    'lib/index.js': 'export const x=1',
    'app.cjs': "const lib=require('shared')",
    'app.ts': "import {x} from 'shared'",
  })
  expect(g.edges.filter((e) => e.type === 'imports').map((e) => e.to)).toEqual([
    'lib/index.cjs',
    'lib/index.js',
  ])
})
it('omits unsupported/oversize and binary entries with traceable reasons', async () => {
  const { collect, defaults } = await import('../src/storage/import')
  const { sources, omissions } = await collect(
    ['a.js', 'large.ts', 'b.webp', 'c.ts'].map((path, i) => ({
      path,
      size: i === 1 ? 17 * 1024 ** 2 : 10,
      read: async () => (i === 3 ? '\0' : 'source'),
    })),
    { mode: 'local', gitignore: true, rules: defaults },
    () => {},
    'project',
  )
  expect(sources.map((f) => f.path)).toEqual(['a.js'])
  expect(omissions?.map((o) => o.path).sort()).toEqual(['b.webp', 'c.ts', 'large.ts'])
})
it('reports package version changes even when names stay the same', async () => {
  const a = await workspace({ 'package.json': '{"dependencies":{"react":"18.0.0"}}' })
  const b = await workspace({ 'package.json': '{"dependencies":{"react":"19.0.0"}}' })
  expect(report(a, b).packagesAdded.join()).toContain('react@19.0.0')
  expect(report(a, b).packagesRemoved.join()).toContain('react@18.0.0')
})
it('prevents a static invocation from resolving to an instance method', async () => {
  const { graph: g } = await workspace({
    'x.ts': 'class Worker{save(){}} Worker.save();const instance=new Worker();instance.save()',
  })
  expect(
    g.edges.filter((e) => e.type === 'calls' && e.to.includes('save')).map((e) => e.confidence),
  ).toEqual(['open', 'likely'])
})
it('supports explicit comparison by symbol type with removed and added nodes', async () => {
  const { diffGraph } = await import('../src/graph/project')
  const a = await workspace({ 'mod.ts': 'export function old(){return 1}' })
  const b = await workspace({ 'mod.ts': 'export function newName(){return 1}' })
  const v = diffGraph(b, a, { ...initial, diffKind: 'function' })
  expect(v.nodes.map((n) => [n.name, v.changes?.get(n.id)])).toEqual([
    ['old', 'removed'],
    ['newName', 'added'],
  ])
})
it('Flask method lists remain distinct and static SQLAlchemy model names are visible', async () => {
  const { graph: g } = await workspace({
    'app.py':
      'from flask import Flask\napp = Flask(__name__)\n@app.route("/orders", methods=["GET", "POST"])\ndef orders():\n    return []\nclass Order(Base):\n    __tablename__ = "orders"\n',
  })
  expect(g.items.filter((n) => n.endpoint?.handler).map((n) => n.endpoint?.method)).toEqual([
    'GET',
    'POST',
  ])
  expect(g.items.some((n) => n.kind === 'table' && n.name === 'orders')).toBe(true)
})
it('includes the underlying module import for an explicit React.lazy expression', async () => {
  const { graph: g } = await workspace({
    'App.tsx':
      "import { lazy } from 'react';const Card = lazy(()=>import('./Card'));export function App(){return <Card/>}",
    'Card.tsx': 'export default function Card(){return <div/>}',
  })
  expect(g.items.find((n) => n.name === 'Card' && n.path === 'App.tsx')?.tags).toContain('React.lazy')
  expect(g.edges.find((e) => e.type === 'imports' && e.to === 'Card.tsx')?.confidence).toBe('exact')
})
