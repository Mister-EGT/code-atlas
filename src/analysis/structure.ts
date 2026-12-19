import type * as B from '@babel/types'
import { fingerprint } from './model'
// Babel's syntax tree excludes whitespace. Preserve literal values and operator order.
export function structure(node: B.Node): string {
  return fingerprint(
    JSON.stringify(node, (key, v) =>
      [
        'start',
        'end',
        'loc',
        'extra',
        'leadingComments',
        'trailingComments',
        'innerComments',
        'comments',
        'tokens',
        'errors',
      ].includes(key)
        ? undefined
        : v,
    ),
  )
}
export function viteAliases(program: B.Program) {
  const result: [string, string][] = []
  const string = (n: B.Node | undefined | null) => (n?.type === 'StringLiteral' ? n.value : undefined)
  function path(n: B.Node | undefined): string | undefined {
    if (!n) return
    if (n.type === 'StringLiteral') return n.value
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const callee =
        n.callee.type === 'Identifier'
          ? n.callee.name
          : n.callee.type === 'MemberExpression' && n.callee.property.type === 'Identifier'
            ? n.callee.property.name
            : ''
      if (callee === 'fileURLToPath') return path(n.arguments[0])
      if (
        callee === 'URL' &&
        n.arguments[1]?.type === 'MemberExpression' &&
        n.arguments[1].object.type === 'MetaProperty'
      )
        return string(n.arguments[0])
      if (['resolve', 'join'].includes(callee)) {
        const args = n.arguments
          .slice(n.arguments[0]?.type === 'Identifier' && n.arguments[0].name === '__dirname' ? 1 : 0)
          .map(string)
        if (args.length && args.every((x) => x !== undefined)) return args.join('/')
      }
    }
  }
  const props = (o?: B.Node | null) =>
    o?.type === 'ObjectExpression'
      ? (o.properties.filter((p) => p.type === 'ObjectProperty' && !p.computed) as B.ObjectProperty[])
      : []
  const key = (p: B.ObjectProperty) => (p.key.type === 'Identifier' ? p.key.name : string(p.key))
  const prop = (o: B.Node | undefined, k: string) => props(o).find((p) => key(p) === k)?.value
  for (const stmt of program.body)
    if (stmt.type === 'ExportDefaultDeclaration') {
      const d = stmt.declaration
      const config = d.type === 'CallExpression' ? d.arguments[0] : d
      const aliases = prop(prop(config, 'resolve'), 'alias')
      if (aliases?.type === 'ArrayExpression')
        for (const el of aliases.elements) {
          if (!el) continue
          const name = string(prop(el, 'find')),
            target = path(prop(el, 'replacement'))
          if (name && target) result.push([name, target])
        }
      for (const p of props(aliases)) {
        const name = key(p),
          target = path(p.value)
        if (name && target) result.push([name, target])
      }
    }
  return result
}
