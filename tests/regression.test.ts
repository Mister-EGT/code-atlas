import { expect, it } from 'vitest'
import { link } from '../src/analysis/link'
import { parseFile } from '../src/analysis/parsers'
import { local, defaults } from '../src/storage/import'
import { strToU8, zipSync } from 'fflate'
import { indexGraph, type Graph } from '../src/analysis/model'
import { project, initial } from '../src/graph/project'

export async function inspect(files: Record<string, string>) {
  const sources = Object.entries(files).map(([path, code]) => ({ path, code }))
  const units = []
  for (const s of sources) units.push(await parseFile(s))
  return link(units, sources)
}
function call(g: Graph, name: string, other: string) {
  const idx = indexGraph(g)
  return g.edges.find(
    (e) =>
      e.type === 'calls' && idx.nodes.get(e.from)?.name === name && idx.nodes.get(e.to)?.name === other,
  )
}
it('exact alias, resolved call and position', async () => {
  const g = await inspect({
    'tsconfig.json': '{"compilerOptions":{"paths":{"@utils":["./src/utils.ts"]}}}',
    'a.ts': "import {inc} from '@utils'\nfunction test(){ inc() }",
    'src/utils.ts': 'export function inc(){}',
  })
  expect(call(g, 'test', 'inc')).toMatchObject({ line: 2, confidence: 'exact', path: 'a.ts' })
})
it('nested config extends, fallback wildcard and baseUrl', async () => {
  const g = await inspect({
    'tsconfig.base.json': '{"compilerOptions":{"baseUrl":"./src","paths":{"~ui/*":["bad/*","ui/*"]}}}',
    'apps/site/tsconfig.json': '{"extends":"../../tsconfig.base.json"}',
    'apps/site/a.ts': "import '~ui/X';import 'lib/helpers'",
    'src/ui/X.ts': '',
    'src/lib/helpers.ts': '',
  })
  expect(g.edges.filter((e) => e.type === 'imports').map((e) => e.to)).toEqual([
    'src/ui/X.ts',
    'src/lib/helpers.ts',
  ])
})
it('unresolved configured alias stays open', async () => {
  const g = await inspect({
    'tsconfig.json': '{"compilerOptions":{"paths":{"private/*":["src/*"]}}}',
    'a.ts': "import 'private/missing'",
  })
  expect(g.edges[0].confidence).toBe('open')
})
it('workspace exports, private package imports and static Vite mappings', async () => {
  const g = await inspect({
    'package.json': '{"workspaces":["packages/*"]}',
    'packages/ui/package.json': '{"name":"@a/ui","exports":{"./*":{"import":"./src/*.ts"}}}',
    'packages/ui/src/button.ts': '',
    'apps/a/package.json': '{"imports":{"#data":"./db.ts"}}',
    'apps/a/vite.config.ts':
      "export default defineConfig({resolve:{alias:{'~web':path.resolve(__dirname,'./src')}}})",
    'apps/a/db.ts': '',
    'apps/a/src/c.ts': '',
    'apps/a/main.ts': "import '@a/ui/button';import '#data';import '~web/c'",
  })
  expect(g.edges.filter((e) => e.type === 'imports').map((e) => e.to)).toEqual([
    'packages/ui/src/button.ts',
    'apps/a/db.ts',
    'apps/a/src/c.ts',
  ])
})
it('ignore generated 17 MiB before zip limits', async () => {
  const big = new Uint8Array(17 * 1024 * 1024)
  const archive = zipSync(
    {
      'repo/dist/bundle.js': big,
      'repo/omit.js': big,
      'repo/.gitignore': strToU8('omit.js'),
      'repo/src/app.ts': strToU8('run()'),
    },
    { level: 1 },
  )
  const result = await local(
    {
      mode: 'local',
      rules: defaults,
      gitignore: true,
      files: [new File([new Uint8Array(archive)], 'large.zip')],
    },
    () => {},
  )
  expect(result.sources.map((s) => s.path)).toEqual(['src/app.ts'])
  expect(result.skipped).toBeGreaterThanOrEqual(2)
})
it('separate applications with identical routes', async () => {
  const g = await inspect({
    'apps/alpha/app/api/orders/route.ts': 'export function GET(){}',
    'apps/beta/app/api/orders/route.ts': 'export function GET(){}',
    'apps/beta/c.ts': "fetch('/api/orders')",
    'common.ts': "fetch('/api/orders')",
  })
  const handlers = g.edges.filter((e) => e.type === 'handles')
  expect(new Set(handlers.map((e) => e.from)).size).toBe(2)
  expect(g.edges.find((e) => e.path === 'apps/beta/c.ts' && e.type === 'requests')).toMatchObject({
    confidence: 'likely',
    to: handlers[1].from,
  })
  expect(g.edges.find((e) => e.path === 'common.ts' && e.type === 'requests')?.confidence).toBe('open')
})
it('module scripts cannot see each other’s lexical bindings', async () => {
  const g = await inspect({
    'index.html':
      '<script type="module">function hide(){}</script>\n<script type="module">function visible(){hide()}</script>',
  })
  expect(call(g, 'visible', 'hide')).toMatchObject({ confidence: 'open', line: 2 })
})
it('var is function scoped, let is block scoped', async () => {
  const g = await inspect({ 'main.js': 'function test(){if(ok){ var x = 1; let y=2 } return x+y }' })
  expect(
    g.edges.filter((e) => e.type === 'reads').map((e) => indexGraph(g).nodes.get(e.to)?.name),
  ).toEqual(['x'])
})
it('const alias and inherited instance methods', async () => {
  const g = await inspect({
    'app.ts':
      'class A {run(){}} class B extends A {} function print(){} const log = print; function test(){ const client = new B(); client.run(); log() }',
  })
  expect(call(g, 'test', 'print')?.confidence).toBe('exact')
  expect(call(g, 'test', 'run')?.confidence).toBe('likely')
})
it('stable method identities after class insertion', async () => {
  const get = async (prefix: string) => {
    const g = await inspect({ 'a.ts': prefix + 'class A { run(x:number){return x} }' })
    const a = g.items.find((n) => n.name === 'A')!
    return g.items.find((n) => n.parent === a.id && n.name === 'run')!.id
  }
  expect(await get('')).toEqual(await get('class First { run(x:number){return x} }'))
})
it('large diagrams retain every item or group membership', async () => {
  const files = Object.fromEntries(
    Array.from({ length: 360 }, (_, i) => ['src/f' + i + '.ts', "import './f" + ((i + 1) % 360) + "'"]),
  )
  const g = await inspect(files),
    v = project(g, indexGraph(g), initial)
  const seen = new Set(v.nodes.flatMap((n) => v.groups.get(n.id)?.map((m) => m.id) || [n.id]))
  expect(seen.size).toBe(360)
})
