import { type Collector, base } from './model'
import { javascript } from './javascript'
import { css } from './web'
export async function sfc(c: Collector, code: string, lang: string) {
  const line = (i: number) => code.slice(0, i).split('\n').length
  const component = c.add(
    'component',
    base(c.file.path).split('.')[0],
    1,
    c.u.items[0].end,
    c.file.path,
    { exported: true, tags: [lang] },
  )
  c.u.exports.default = component.id
  function listener(name: string, value: string, pos: number) {
    const e = c.add('event', name, pos, pos, component.id)
    c.ref(component.id, 'triggers', e.id, pos, { direct: true })
    const match = /^([\w$]+)(?:\([^()]*\))?$/.exec(value.trim())
    c.ref(e.id, 'listens', match?.[1] ?? value, pos, { confidence: match ? 'likely' : 'open' })
  }
  function script(start: number, end: number, ts: boolean) {
    javascript(
      c,
      code.slice(start, end),
      line(start) - 1,
      start - code.lastIndexOf('\n', start - 1) - 1,
      ts ? 'TypeScript' : 'JavaScript',
    )
  }
  if (lang === 'Vue') {
    const { baseParse } = await import('@vue/compiler-dom')
    const ast = baseParse(code, { parseMode: 'sfc' })
    function visit(n: (typeof ast.children)[number]) {
      if (n.type !== 1) return
      const attr = (name: string) => {
        const a = n.props.find((p) => p.type === 6 && p.name === name)
        return a?.type === 6 ? a.value?.content : undefined
      }
      const pos = n.loc.start.line,
        body = n.children[0]?.loc
      if (n.tag === 'script' || n.tag === 'style') {
        if (attr('src')) c.u.imports.push({ source: attr('src')!, line: pos })
        if (body && n.tag === 'script') script(body.start.offset, body.end.offset, attr('lang') === 'ts')
        if (body && n.tag === 'style') css(c, body.source, body.start.line - 1, attr('lang') === 'scss')
        return
      }
      if (/^[A-Z]/.test(n.tag)) c.ref(component.id, 'renders', n.tag, pos)
      for (const p of n.props)
        if (p.type === 7 && p.name === 'on' && p.exp && p.arg)
          listener(p.arg.loc.source, p.exp.loc.source, p.loc.start.line)
      for (const token of attr('class')?.split(/\s+/) ?? [])
        if (token) c.ref(component.id, 'styles', '.' + token, pos)
      for (const el of n.children) visit(el)
    }
    for (const n of ast.children) visit(n)
  } else {
    const { parse } = await import('svelte/compiler')
    const ast = parse(code, { modern: true })
    for (const s of [ast.module, ast.instance])
      if (s) {
        c.script = s === ast.module ? 'svelte-module' : undefined
        const block = s.content as typeof s.content & { start: number; end: number }
        script(block.start, block.end, true)
        c.script = undefined
      }
    if (ast.css)
      css(
        c,
        ast.css.content.styles,
        line(ast.css.content.start) - 1,
        /lang\s*=\s*['"]scss/.test(code.slice(ast.css.start, ast.css.content.start)),
      )
    // Svelte's fragment union also includes snippets, if/each and await branches.
    function walk(n: unknown) {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) {
        n.forEach(walk)
        return
      }
      const obj = n as {
        type?: string
        name?: string
        start?: number
        expression?: { name?: string }
        value?: { expression?: { name?: string } }
        attributes?: unknown[]
      }
      if (obj.type === 'Component' && obj.name)
        c.ref(component.id, 'renders', obj.name, line(obj.start ?? 0))
      if (obj.type === 'OnDirective' && obj.expression?.name)
        listener(obj.name!, obj.expression.name, line(obj.start ?? 0))
      if (obj.type === 'Attribute' && obj.name?.startsWith('on') && obj.value?.expression?.name)
        listener(obj.name.slice(2), obj.value.expression.name, line(obj.start ?? 0))
      for (const [key, value] of Object.entries(obj))
        if (!['expression', 'metadata', 'loc', 'parent'].includes(key)) walk(value)
    }
    walk(ast.fragment)
  }
  c.u.exports.default = component.id
  for (const ref of c.u.refs)
    if (ref.type === 'listens' && !ref.direct && ref.confidence !== 'open') {
      const found = c.u.items.filter(
        (n) => !n.script && n.name === ref.target && n.parent === c.file.path,
      )
      if (found.length === 1) {
        ref.target = found[0].id
        ref.direct = true
      }
    }
}
