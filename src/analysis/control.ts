import { parse } from '@babel/parser'
import type * as B from '@babel/types'
import type { ControlFlow, Item } from './model'
type Context = { ret: string; exception: string; stop?: string; repeat?: string }
function childNodes(n: B.Node) {
  const result: B.Node[] = []
  for (const [k, v] of Object.entries(n)) {
    if (
      ['extra', 'loc', 'comments', 'tokens', 'errors', 'typeAnnotation', 'returnType'].includes(k) ||
      !v ||
      typeof v !== 'object'
    )
      continue
    for (const x of Array.isArray(v) ? v : [v])
      if (x?.type && !String(x.type).includes('Comment')) result.push(x as B.Node)
  }
  return result
}
function fn(n: B.Node): n is B.Function {
  return [
    'FunctionDeclaration',
    'FunctionExpression',
    'ClassMethod',
    'ClassPrivateMethod',
    'ObjectMethod',
    'ArrowFunctionExpression',
  ].includes(n.type)
}
export function controlFlow(source: string, item: Item): ControlFlow {
  const ts = /\.[cm]?tsx?$/.test(item.path)
  const ast = parse(source, {
    sourceType: 'unambiguous',
    errorRecovery: true,
    allowAwaitOutsideFunction: true,
    allowReturnOutsideFunction: true,
    plugins: [
      ...(ts ? ['typescript' as const] : []),
      ...(!ts || item.path.endsWith('tsx') ? ['jsx' as const] : []),
      'decorators-legacy',
      'importAttributes',
    ],
  })
  let focus: B.Function | undefined
  const stack: B.Node[] = [ast.program]
  while (stack.length) {
    const n = stack.pop()!
    if (n.start === item.startOffset && fn(n)) {
      focus = n
      break
    }
    if (n.start! <= item.startOffset! && n.end! >= item.startOffset!) stack.push(...childNodes(n))
  }
  if (!focus) throw Error('Keine eindeutige Funktionsdefinition. Bitte das Projekt neu analysieren.')
  const blocks: ControlFlow['blocks'] = [],
    arcs: ControlFlow['arcs'] = []
  const raw = (n: B.Node) => source.slice(n.start!, n.end!).replace(/\s+/g, ' ').slice(0, 170)
  function block(kind: string, n: B.Node, text = raw(n)) {
    if (blocks.length >= 1200)
      throw Error('Diese Funktion überschreitet das Budget von 1.200 Kontrollflussblöcken.')
    const id = 'b' + blocks.length
    blocks.push({ id, line: n.loc?.start.line ?? 1, end: n.loc?.end.line ?? 1, text, kind })
    return id
  }
  function link(from: string, to: string, label = 'weiter') {
    arcs.push({ from, to, label })
    return from
  }
  const entry = block('Start', focus, item.name),
    exit = block('Ende', focus, 'Rückkehr'),
    error = block('Ausnahme', focus, 'Nicht abgefangen')
  function expr(n: B.Node | null | undefined, next: string, c: Context): string {
    if (!n || fn(n) || n.type === 'ClassExpression') return next
    if (n.type === 'ConditionalExpression')
      return test(n.test, expr(n.consequent, next, c), expr(n.alternate, next, c), c)
    if (n.type === 'LogicalExpression') {
      const rhs = expr(n.right, next, c)
      if (n.operator === '??') return expr(n.left, branch(n.left, rhs, next, 'nullish', 'Wert'), c)
      return test(n.left, n.operator === '&&' ? rhs : next, n.operator === '&&' ? next : rhs, c)
    }
    let tail = next
    if (
      n.type === 'AwaitExpression' ||
      n.type === 'CallExpression' ||
      n.type === 'NewExpression' ||
      n.type === 'OptionalCallExpression'
    ) {
      const wait = n.type === 'AwaitExpression'
      const call = block(wait ? 'Await' : 'Aufruf', n)
      link(call, next, wait ? 'Fortsetzung' : 'weiter')
      link(call, c.exception, wait ? 'Ablehnung' : 'evtl. Fehler')
      tail = call
      if (n.type === 'OptionalCallExpression')
        tail = branch(n.callee, call, next, 'vorhanden', 'nullish')
    }
    for (const child of childNodes(n).reverse()) tail = expr(child, tail, c)
    return tail
  }
  function branch(n: B.Node, yes: string, no: string, t = 'ja', f = 'nein') {
    const k = block('Bedingung', n)
    link(k, yes, t)
    link(k, no, f)
    return k
  }
  function test(n: B.Expression, yes: string, no: string, c: Context): string {
    if (n.type === 'LogicalExpression' && n.operator === '&&')
      return test(n.left, test(n.right, yes, no, c), no, c)
    if (n.type === 'LogicalExpression' && n.operator === '||')
      return test(n.left, yes, test(n.right, yes, no, c), c)
    return expr(n, branch(n, yes, no), c)
  }
  function sequence(nodes: B.Statement[], next: string, c: Context): string {
    for (let i = nodes.length - 1; i >= 0; i--) next = statement(nodes[i], next, c)
    return next
  }
  function statement(n: B.Statement, next: string, c: Context): string {
    switch (n.type) {
      case 'BlockStatement':
        return sequence(n.body, next, c)
      case 'FunctionDeclaration':
      case 'EmptyStatement':
        return next
      case 'LabeledStatement':
      case 'WithStatement':
        throw Error('Markierte Anweisungen und with werden im Kontrollfluss noch nicht unterstützt.')
      case 'ReturnStatement':
        return expr(n.argument, link(block('Return', n), c.ret, 'Rückgabe'), c)
      case 'ThrowStatement':
        return expr(n.argument, link(block('Throw', n), c.exception, 'Fehler'), c)
      case 'BreakStatement':
      case 'ContinueStatement': {
        if (n.label) throw Error('Sprünge mit Label werden nicht unterstützt.')
        const stop = n.type === 'BreakStatement'
        const dest = stop ? c.stop : c.repeat
        if (!dest) throw Error('Sprungziel fehlt.')
        return link(block(stop ? 'Break' : 'Continue', n), dest, stop ? 'abbrechen' : 'wiederholen')
      }
      case 'IfStatement':
        return test(
          n.test,
          statement(n.consequent, next, c),
          n.alternate ? statement(n.alternate, next, c) : next,
          c,
        )
      case 'ForStatement':
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const loop = block(
            'Schleife',
            n,
            'test' in n && n.test ? raw(n.test) : 'right' in n ? raw(n.right) : 'for (;;)',
          ),
          update = n.type === 'ForStatement' ? n.update : null
        const head = 'test' in n ? expr(n.test, loop, c) : loop
        const repeat = update ? expr(update, link(block('Schritt', update), head), c) : head
        const body = statement(n.body, next === repeat ? head : repeat, { ...c, stop: next, repeat })
        link(loop, body, 'Durchlauf')
        if (n.type !== 'ForStatement' || n.test) link(loop, next, 'Ende')
        if (n.type === 'DoWhileStatement') return body
        if (n.type === 'ForStatement' && n.init)
          return expr(n.init, link(block('Initialisierung', n.init), head), c)
        if ('right' in n) return expr(n.right, head, c)
        return head
      }
      case 'SwitchStatement': {
        let fall = next,
          other = next
        const bodies: string[] = []
        for (let i = n.cases.length - 1; i >= 0; i--) {
          const s = n.cases[i]
          fall = sequence(s.consequent, fall, { ...c, stop: next })
          bodies[i] = fall
          if (!s.test) other = fall
        }
        for (let i = n.cases.length - 1; i >= 0; i--) {
          const t = n.cases[i].test
          if (t) other = expr(t, branch(t, bodies[i], other, 'Fall', 'weiter'), c)
        }
        return expr(n.discriminant, link(block('Switch', n.discriminant), other), c)
      }
      case 'TryStatement': {
        const targets = new Map<string, string>()
        const through = (to: string) => {
          if (!n.finalizer) return to
          if (!targets.has(to))
            targets.set(
              to,
              link(block('Finally', n.finalizer, 'finally'), statement(n.finalizer, to, c)),
            )
          return targets.get(to)!
        }
        const after = through(next)
        const scope = {
          ret: through(c.ret),
          exception: through(c.exception),
          stop: c.stop && through(c.stop),
          repeat: c.repeat && through(c.repeat),
        }
        const catcher = n.handler
          ? link(
              block('Catch', n.handler, 'catch ' + (n.handler.param ? raw(n.handler.param) : '')),
              statement(n.handler.body, after, scope),
            )
          : scope.exception
        return link(block('Try', n, 'try'), statement(n.block, after, { ...scope, exception: catcher }))
      }
      default:
        return expr(n, link(block('Anweisung', n), next), c)
    }
  }
  const context = { ret: exit, exception: error }
  const start =
    focus.body.type === 'BlockStatement'
      ? statement(focus.body, exit, context)
      : expr(focus.body, link(block('Return', focus.body), exit, 'Rückgabe'), context)
  link(entry, start)
  const reachable = new Set([entry]),
    out = new Map<string, string[]>()
  for (const e of arcs) {
    if (!out.has(e.from)) out.set(e.from, [])
    out.get(e.from)!.push(e.to)
  }
  for (const id of reachable) for (const to of out.get(id) ?? []) reachable.add(to)
  return {
    blocks: blocks.filter((b) => reachable.has(b.id)),
    arcs: arcs.filter((e) => reachable.has(e.from)),
  }
}
