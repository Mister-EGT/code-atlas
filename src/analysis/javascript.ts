import { parse } from '@babel/parser'
import type * as B from '@babel/types'
import { Collector, isFunction, lang, type Item, type Rel, type Ref } from './model'
import { sql } from './sql'

function literal(n?: B.Node | null): string | undefined {
  if (n?.type === 'StringLiteral' || n?.type === 'JSXText') return n.value
  if (n?.type === 'TemplateLiteral') return n.quasis.map((q) => q.value.cooked ?? '').join('{…}')
}
type Scope = { up?: Scope; defs: Map<string, Item> }
function bind(s: Scope, name: string): Item | undefined {
  return s.defs.get(name) ?? (s.up ? bind(s.up, name) : undefined)
}
function children(n: B.Node, fn: (child: B.Node, key: string) => void) {
  for (const [k, v] of Object.entries(n)) {
    if (
      k === 'loc' ||
      k === 'extra' ||
      k.includes('Comments') ||
      k === 'comments' ||
      !v ||
      typeof v !== 'object'
    )
      continue
    if (Array.isArray(v)) {
      for (const child of v) {
        if (child?.type) fn(child, k)
      }
    } else if ('type' in v) fn(v as B.Node, k)
  }
}
export function javascript(
  c: Collector,
  code: string,
  offset = 0,
  col = 0,
  mode = lang(c.file.path),
  root = c.u.items[0],
) {
  const line = (n: B.Node) => offset + (n.loc?.start.line ?? 1)
  const end = (n: B.Node) => offset + (n.loc?.end.line ?? 1)
  const raw = (n?: B.Node | null) => (n ? code.slice(n.start!, n.end!) : '')
  const doc = (n?: B.Node) =>
    n?.leadingComments
      ?.at(-1)
      ?.value.replace(/^\s*\* ?/gm, '')
      .trim()
  const ts = mode === 'TSX' || mode === 'TypeScript'
  let ast: ReturnType<typeof parse>
  try {
    ast = parse(code, {
      sourceType: 'unambiguous',
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      errorRecovery: true,
      plugins: [
        ...(ts ? ['typescript' as const] : []),
        ...(mode !== 'TypeScript' ? ['jsx' as const] : []),
        'decorators-legacy',
        'importAttributes',
      ],
    })
  } catch (err) {
    const e = err as Error & { loc?: { line: number } }
    c.problem(e.message, offset + (e.loc?.line || 1), 'error')
    return
  }
  for (const err of ast.errors ?? [])
    c.problem(String(err), offset + ((err as unknown as { loc?: { line: number } }).loc?.line || 1))
  const scope: Scope = { defs: new Map() }
  const pending: [Scope, Ref][] = []
  const used = new Set<string>()
  const callback = new Map<B.Node, Item>()
  // Type-only imports can be consumed in annotations outside the runtime traversal.
  if (ts) {
    const types = (n: B.Node) => {
      if (n.type === 'TSTypeReference') used.add(raw(n.typeName).split('.')[0])
      if (n.type === 'TSExpressionWithTypeArguments') used.add(raw(n.expression).split('.')[0])
      if (n.type === 'TSTypeQuery') used.add(raw(n.exprName).split('.')[0])
      children(n, types)
    }
    types(ast.program)
  }
  const paramPattern = (p: B.Node, s: Scope, owner: Item) => {
    if (p.type === 'Identifier') {
      s.defs.set(p.name, c.add('parameter', p.name, line(p), end(p), owner.id))
      return
    }
    if (p.type === 'ObjectPattern')
      for (const prop of p.properties)
        paramPattern(prop.type === 'ObjectProperty' ? prop.value : prop.argument, s, owner)
    if (p.type === 'ArrayPattern') for (const el of p.elements) if (el) paramPattern(el, s, owner)
    if (p.type === 'AssignmentPattern') paramPattern(p.left, s, owner)
    if (p.type === 'RestElement') paramPattern(p.argument, s, owner)
  }
  function visit(
    n: B.Node,
    owner: Item,
    s: Scope,
    parent?: B.Node,
    key = '',
    exportKind = '',
    inheritedDoc?: string,
  ) {
    let at = owner,
      local = s
    const loc = {
      col: (n.loc?.start.column || 0) + 1 + (n.loc?.start.line === 1 ? col : 0),
      doc: doc(n) || inheritedDoc,
    }
    const add = (name: string, kind: Item['kind'], data: Partial<Item> = {}) => {
      const symbol = c.add(kind, name, line(n), end(n), owner.id, {
        ...loc,
        ...data,
        exported: !!exportKind,
      })
      if (name && kind !== 'method' && kind !== 'event') s.defs.set(name, symbol)
      if (exportKind) c.u.exports[exportKind === 'default' ? 'default' : name] = symbol.id
      return symbol
    }
    const ref = (type: Rel, target: string, source = at.id, options: Partial<Ref> = {}) =>
      pending.push([s, { from: source, type, target, line: line(n), ...options }])
    const event = (name: string, handler: B.Node | undefined | null, target: string) => {
      const e = c.add('event', name, line(n), end(n), owner.id, { meta: target })
      c.ref(owner.id, 'triggers', e.id, line(n), { direct: true, label: target })
      if (!handler) return
      if (handler.type === 'ArrowFunctionExpression' || handler.type === 'FunctionExpression')
        callback.set(handler, e)
      else ref('listens', raw(handler), e.id)
    }
    if (n.type === 'ImportDeclaration') {
      const source = n.source.value
      if (!n.specifiers.length) c.u.imports.push({ source, line: line(n) })
      for (const spec of n.specifiers)
        c.u.imports.push({
          source,
          line: line(spec),
          local: spec.local.name,
          remote:
            spec.type === 'ImportDefaultSpecifier'
              ? 'default'
              : spec.type === 'ImportNamespaceSpecifier'
                ? '*'
                : raw(spec.imported),
        })
      return
    }
    if (n.type === 'ExportAllDeclaration') {
      c.u.imports.push({ source: n.source.value, line: line(n), reexport: true, remote: '*' })
      return
    }
    if (n.type === 'ExportDefaultDeclaration' || n.type === 'ExportNamedDeclaration') {
      if (n.declaration) {
        if (n.declaration.type === 'Identifier') {
          c.u.exports.default = n.declaration.name
          used.add(n.declaration.name)
        } else
          visit(
            n.declaration,
            owner,
            s,
            n,
            'declaration',
            n.type === 'ExportDefaultDeclaration' ? 'default' : 'named',
            doc(n),
          )
      }
      if (n.type === 'ExportNamedDeclaration')
        for (const el of n.specifiers) {
          if (el.type !== 'ExportSpecifier') continue
          const orig = raw(el.local),
            target = raw(el.exported)
          if (n.source)
            c.u.imports.push({
              source: n.source.value,
              local: target,
              remote: orig,
              line: line(el),
              reexport: true,
            })
          else {
            c.u.exports[target] = orig
            used.add(orig)
          }
        }
      return
    }
    if (n.type === 'VariableDeclaration') {
      for (const d of n.declarations)
        visit(d, owner, s, n, 'declarations', exportKind, doc(n) || inheritedDoc)
      return
    }
    if (n.type === 'VariableDeclarator') {
      const name = n.id.type === 'Identifier' ? n.id.name : raw(n.id)
      if (n.init?.type === 'ArrowFunctionExpression' || n.init?.type === 'FunctionExpression') {
        visit(n.init, owner, s, n, 'init', exportKind, doc(n) || inheritedDoc)
        return
      }
      if (
        n.init?.type === 'CallExpression' &&
        raw(n.init.callee) === 'require' &&
        literal(n.init.arguments[0])
      ) {
        const source = literal(n.init.arguments[0])!
        if (n.id.type === 'ObjectPattern') {
          for (const el of n.id.properties)
            if (el.type === 'ObjectProperty')
              c.u.imports.push({ source, line: line(n), remote: raw(el.key), local: raw(el.value) })
        } else c.u.imports.push({ source, line: line(n), local: name, remote: '*' })
        return
      }
      const variable = add(name, 'variable', {
        shape: 'typeAnnotation' in n.id ? raw(n.id.typeAnnotation) : '',
      })
      if (n.id.type !== 'Identifier') paramPattern(n.id, s, variable)
      if (n.init) {
        if (n.init.type === 'Identifier' || n.init.type === 'CallExpression')
          ref('data', raw(n.init.type === 'Identifier' ? n.init : n.init.callee), variable.id)
        visit(n.init, owner, s, n, 'init')
      }
      return
    }
    if (
      n.type === 'ClassDeclaration' ||
      n.type === 'ClassExpression' ||
      n.type === 'TSInterfaceDeclaration' ||
      n.type === 'TSTypeAliasDeclaration'
    ) {
      const name = n.id?.name ?? 'default'
      at = add(name, n.type.startsWith('TS') ? 'interface' : 'class', {
        shape: raw('body' in n ? n.body : n.typeAnnotation),
      })
      local = { up: s, defs: new Map() }
      if ('superClass' in n && n.superClass) ref('extends', raw(n.superClass))
      if (n.type === 'TSInterfaceDeclaration')
        for (const el of n.extends ?? []) ref('extends', raw(el.expression))
    }
    if (
      n.type === 'FunctionDeclaration' ||
      n.type === 'ClassMethod' ||
      n.type === 'ObjectMethod' ||
      n.type === 'ClassPrivateMethod' ||
      n.type === 'FunctionExpression' ||
      n.type === 'ArrowFunctionExpression'
    ) {
      const method = 'key' in n
      const assigned = parent?.type === 'VariableDeclarator'
      const name = method
        ? raw(n.key)
        : assigned && parent?.type === 'VariableDeclarator'
          ? raw(parent.id).split(':')[0].trim()
          : ('id' in n ? n.id?.name : undefined) ||
            (exportKind === 'default' ? 'default' : 'λ L' + line(n))
      const component =
        !method &&
        (/^[A-Z]/.test(name) || name === 'default') &&
        (/<[\w>]/.test(raw(n.body)) || mode === 'TSX' || mode === 'JSX')
      at = add(name, method ? 'method' : component ? 'component' : 'function', {
        params: n.params.map(raw).join(', '),
        returns: raw(n.returnType).replace(/^:\s*/, ''),
        meta: name.startsWith('λ ') ? 'Callback' : undefined,
      })
      if (method && parent?.type === 'ClassBody') s.defs.set('this.' + name, at)
      if (callback.has(n)) {
        const origin = callback.get(n)!
        c.ref(origin.id, origin.kind === 'api' ? 'handles' : 'listens', at.id, line(n), { direct: true })
      }
      local = { up: s, defs: new Map() }
      for (const p of n.params) paramPattern(p, local, at)
      const route = c.file.path.match(/(?:^|\/)app\/(api\/.*?)\/route\.[jt]s$/)
      if (route && exportKind && /^(GET|POST|DELETE|PUT|PATCH|OPTIONS|HEAD)$/.test(name))
        c.ref(at.id, 'handles', '/' + route[1], line(n), { label: name })
      if (exportKind === 'default' && /(^|\/)pages\/api\/.+\.[jt]s$/.test(c.file.path))
        c.ref(
          at.id,
          'handles',
          c.file.path.replace(/^.*pages/, '').replace(/(?:\/index)?\.[jt]s$/, ''),
          line(n),
        )
    }
    if (n.type === 'BlockStatement') local = { up: s, defs: new Map() }
    if (n.type === 'TSTypeReference') ref('reads', raw(n.typeName))
    if (
      isFunction(at.kind) &&
      [
        'IfStatement',
        'ForStatement',
        'ForInStatement',
        'ForOfStatement',
        'DoWhileStatement',
        'WhileStatement',
        'CatchClause',
        'ConditionalExpression',
        'LogicalExpression',
        'SwitchCase',
      ].includes(n.type) &&
      (n.type !== 'SwitchCase' || n.test)
    )
      at.cost++
    if (n.type === 'ReturnStatement' && n.argument && !at.returns && isFunction(at.kind))
      at.returns = raw(n.argument).slice(0, 160)
    if (
      n.type === 'CallExpression' ||
      n.type === 'OptionalCallExpression' ||
      n.type === 'NewExpression'
    ) {
      const name = raw(n.callee),
        a = n.arguments,
        val = literal(a[0]),
        maybe = val?.includes('{…}') ? 'open' : undefined
      if (['import', 'require'].includes(name)) {
        if (val && !maybe) c.u.imports.push({ source: val, line: line(n) })
        else ref('links', raw(a[0]) || name, at.id, { confidence: 'open' })
      } else if (
        name.endsWith('.addEventListener') ||
        name === 'addEventListener' ||
        name.endsWith('.on')
      ) {
        event(val ?? raw(a[0]), a[1], name.split('.').slice(0, -1).join('.') || 'window')
      } else if (/^(?:window\.)?fetch$|^axios(?:\.(get|put|post|patch|delete))?$/.test(name)) {
        const options =
          a[1]?.type === 'ObjectExpression'
            ? a[1].properties.find((p) => p.type === 'ObjectProperty' && raw(p.key) === 'method')
            : null
        const verb =
          options?.type === 'ObjectProperty'
            ? literal(options.value)
            : name.startsWith('axios.')
              ? name.split('.')[1].toUpperCase()
              : 'GET'
        ref('requests', val ?? raw(a[0]), at.id, { label: verb, confidence: val ? maybe : 'open' })
      } else if (/^(?:app|router|server)\.(get|post|put|delete|patch)$/.test(name) && val) {
        const handler = a.at(-1),
          api = c.add('api', val, line(n), end(n), owner.id, { meta: name.split('.')[1].toUpperCase() })
        if (handler?.type === 'Identifier') ref('handles', handler.name, api.id, { label: api.meta })
        else if (handler?.type === 'ArrowFunctionExpression' || handler?.type === 'FunctionExpression')
          callback.set(handler, api)
      } else if (/(?:^|\.)(?:query|execute|exec|prepare|raw)$/.test(name) && val) {
        sql(c, val, at.id, line(a[0]))
      } else if (/^(?:supabase|db)\.from$/.test(name) && val)
        c.ref(at.id, 'query', val, line(n), { confidence: 'likely' })
      else if (name && name.length < 180) {
        const args: NonNullable<Ref['args']> = []
        for (let i = 0; i < a.length; i++) {
          const arg = a[i]
          if (arg.type === 'SpreadElement') break
          if (arg.type === 'Identifier') args.push({ name: arg.name, index: i })
        }
        ref('calls', name, at.id, {
          confidence: n.type === 'OptionalCallExpression' ? 'likely' : undefined,
          args,
        })
      }
      for (const a0 of a) if (a0.type === 'Identifier') ref('data', a0.name)
    }
    if (n.type === 'JSXOpeningElement') {
      const name = raw(n.name)
      if (/^[A-Z]/.test(name)) {
        const args: NonNullable<Ref['args']> = []
        for (const attr of n.attributes) {
          if (
            attr.type === 'JSXAttribute' &&
            attr.value?.type === 'JSXExpressionContainer' &&
            attr.value.expression.type === 'Identifier'
          )
            args.push({ prop: raw(attr.name), index: 0, name: attr.value.expression.name })
        }
        ref('renders', name, owner.id, {
          label: n.attributes.map((a) => (a.type === 'JSXAttribute' ? raw(a.name) : '…')).join(', '),
          args,
        })
      }
      for (const a of n.attributes) {
        if (a.type !== 'JSXAttribute') continue
        const k = raw(a.name)
        const v = a.value?.type === 'JSXExpressionContainer' ? a.value.expression : a.value
        if (/^on[A-Z]/.test(k)) event(k.slice(2).toLowerCase(), v, name)
        if (['class', 'className', 'id'].includes(k)) {
          const value = literal(v)
          if (value)
            for (const token of value.split(/\s+/).filter(Boolean))
              ref('styles', (k === 'id' ? '#' : '.') + token)
          else if (v?.type === 'MemberExpression')
            ref('styles', '.' + raw(v.property), at.id, { confidence: 'likely' })
        }
      }
    }
    if (n.type === 'TaggedTemplateExpression' && /^(sql|db\.sql)$/.test(raw(n.tag)))
      sql(c, literal(n.quasi) ?? '', at.id, line(n))
    if (n.type === 'AssignmentExpression' && /^(module\.exports|exports)(\.|$)/.test(raw(n.left))) {
      const key = raw(n.left) === 'module.exports' ? 'default' : raw(n.left).split('.').pop()!
      if (n.right.type === 'Identifier') c.u.exports[key] = n.right.name
      if (n.right.type === 'ObjectExpression')
        for (const p of n.right.properties)
          if (p.type === 'ObjectProperty') c.u.exports[raw(p.key)] = raw(p.value)
    }
    if (
      n.type === 'Identifier' &&
      !['id', 'key', 'params', 'param', 'label', 'superClass', 'typeName'].includes(key) &&
      !(key === 'property' && parent?.type === 'MemberExpression' && !parent.computed) &&
      !(key === 'callee' && parent?.type === 'CallExpression')
    ) {
      ref('reads', n.name)
    }
    children(n, (child, k) => {
      if (
        ![
          'id',
          'params',
          'returnType',
          'typeAnnotation',
          'typeParameters',
          'typeArguments',
          'key',
        ].includes(k)
      )
        visit(child, at, local, n, k)
    })
  }
  visit(ast.program, root, scope)
  for (const [s, r] of pending) {
    const found = bind(s, r.target)
    for (const arg of r.args ?? []) arg.id = bind(s, arg.name)?.id
    if (!found) used.add(r.target.split('.')[0])
    if (r.type === 'calls' && root.kind === 'event') r.type = 'listens'
    if (found) {
      if (r.type === 'reads' && found.id === r.from) continue
      r.target = found.id
      r.direct = true
      if (r.type === 'calls' && ['parameter', 'variable'].includes(found.kind)) r.confidence = 'likely'
    }
    c.u.refs.push(r)
  }
  for (const [name, target] of Object.entries(c.u.exports)) {
    const found = scope.defs.get(target)
    if (found) {
      found.exported = true
      c.u.exports[name] = found.id
    }
  }
  for (const el of c.u.imports) if (el.local && used.has(el.local)) el.used = true
}
