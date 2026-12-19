import { parse as parseHtml, type DefaultTreeAdapterMap } from 'parse5'
import parseCss from 'postcss/lib/parse'
import { Collector } from './model'
import { javascript } from './javascript'

export function css(c: Collector, code: string, offset = 0) {
  try {
    const ast = parseCss(code, { from: undefined })
    const owners = new WeakMap<object, string>()
    ast.walk((n) => {
      const owner = owners.get(n.parent!) || c.file.path
      const line = offset + (n.source?.start?.line || 1),
        end = offset + (n.source?.end?.line || 1)
      if (n.type === 'rule') {
        const selectors = n.selectors.map((s) =>
          c.add('selector', s, line, end, owner, {
            shape: n.nodes
              .filter((a) => a.type === 'decl')
              .map((a) => a.toString())
              .join('; '),
          }),
        )
        owners.set(n, selectors[0]?.id || owner)
      } else if (n.type === 'atrule') {
        if (n.name === 'import') {
          const path = n.params.match(/^(?:url\()?['"]?([^"'\s)]+)/)?.[1]
          if (path) c.u.imports.push({ source: path, line })
        }
        if (n.name === 'media') owners.set(n, c.add('media', n.params, line, end, owner).id)
      } else if (n.type === 'decl') {
        const from = n.prop.startsWith('--')
          ? c.add('property', n.prop, line, end, owner, { shape: n.value }).id
          : owner
        if (n.prop.startsWith('--')) c.ref(owner, 'styles', from, line, { direct: true })
        for (const m of n.value.matchAll(/var\(\s*(--[\w-]+)/g)) c.ref(from, 'styles', m[1], line)
      }
    })
  } catch (e) {
    c.problem(String(e), offset + ((e as { line?: number }).line || 1), 'error')
  }
}

export function html(c: Collector, code: string) {
  const root = parseHtml(code, { sourceCodeLocationInfo: true })
  const stack: DefaultTreeAdapterMap['node'][] = [root]
  while (stack.length) {
    const n = stack.pop()!
    if ('childNodes' in n) for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push(n.childNodes[i])
    if (!('tagName' in n)) continue
    if ('content' in n) stack.push(n.content)
    const loc = n.sourceCodeLocation
    if (!loc) continue
    const tag = n.tagName,
      att = Object.fromEntries(n.attrs.map((a) => [a.name, a.value]))
    const start = loc.startTag ?? loc
    if (tag === 'style' || tag === 'script') {
      const body = code.slice(start.endOffset, loc.endTag?.startOffset ?? loc.endOffset)
      if (tag === 'style') css(c, body, start.endLine - 1)
      else if (att.src) c.u.imports.push({ source: att.src, line: loc.startLine })
      else if (!att.type || /javascript|module|typescript|jsx|babel/.test(att.type))
        javascript(
          c,
          body,
          start.endLine - 1,
          start.endCol - 1,
          att.type?.includes('typescript') ? 'TypeScript' : 'JavaScript',
        )
      continue
    }
    if (tag === 'link' && att.rel === 'stylesheet' && att.href)
      c.u.imports.push({ source: att.href, line: loc.startLine })
    if (!att.class && !att.id && !n.attrs.some((a) => a.name.startsWith('on'))) continue
    const el = c.add(
      'element',
      tag + (att.id ? '#' + att.id : att.class ? '.' + att.class.split(' ')[0] : ''),
      loc.startLine,
      loc.endLine,
      c.file.path,
      { col: loc.startCol },
    )
    if (att.id) c.ref(el.id, 'styles', '#' + att.id, loc.startLine)
    for (const cls of (att.class ?? '').split(/\s+/).filter(Boolean))
      c.ref(el.id, 'styles', '.' + cls, loc.startLine)
    for (const a of n.attrs.filter((a) => a.name.startsWith('on'))) {
      const line = loc.attrs?.[a.name]?.startLine ?? loc.startLine
      const ev = c.add('event', a.name.slice(2), line, line, el.id, { meta: el.name })
      c.ref(el.id, 'triggers', ev.id, line, { direct: true })
      javascript(c, a.value, line - 1, 0, 'JavaScript', ev)
    }
  }
}
