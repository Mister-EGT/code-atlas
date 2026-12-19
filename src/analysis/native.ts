import { Parser, Language, type Tree, type Node as TSNode } from 'web-tree-sitter'
import wasm from 'web-tree-sitter/tree-sitter.wasm?url'
import python from 'tree-sitter-wasms/out/tree-sitter-python.wasm?url'
import java from 'tree-sitter-wasms/out/tree-sitter-java.wasm?url'
import rust from 'tree-sitter-wasms/out/tree-sitter-rust.wasm?url'
import go from 'tree-sitter-wasms/out/tree-sitter-go.wasm?url'
import cpp from 'tree-sitter-wasms/out/tree-sitter-cpp.wasm?url'
import clang from 'tree-sitter-wasms/out/tree-sitter-c.wasm?url'
import bash from 'tree-sitter-wasms/out/tree-sitter-bash.wasm?url'
import { Collector, type Item, isFunction } from './model'
import { sql } from './sql'

const grammars: Record<string, [string, string]> = {
  Python: ['python', python],
  Java: ['java', java],
  Rust: ['rust', rust],
  Go: ['go', go],
  'C++': ['cpp', cpp],
  C: ['c', clang],
  Shell: ['bash', bash],
}
const languages = new Map<string, Promise<Language>>()
let started: Promise<void> | undefined
// Trees never leave the worker. Keep the latest small inputs only.
const recent = new Map<string, { code: string; tree: Tree }>()
function position(text: string, end: number) {
  let row = 0,
    last = -1
  for (let i = 0; i < end; i++)
    if (text.charCodeAt(i) === 10) {
      row++
      last = i
    }
  return { row, column: end - last - 1 }
}
function updateTree(tree: Tree, before: string, after: string) {
  let start = 0,
    a = before.length,
    b = after.length
  while (start < a && start < b && before.charCodeAt(start) === after.charCodeAt(start)) start++
  while (a > start && b > start && before.charCodeAt(a - 1) === after.charCodeAt(b - 1)) {
    a--
    b--
  }
  tree.edit({
    startIndex: start,
    oldEndIndex: a,
    newEndIndex: b,
    startPosition: position(before, start),
    oldEndPosition: position(before, a),
    newEndPosition: position(after, b),
  })
}
const quote = (s: string) => s.replace(/^[rubf]*("{1,3}|'{1,3})|("{1,3}|'{1,3})$/gi, '')
export async function native(c: Collector, code: string, language: string) {
  const [id, url] = grammars[language]
  const test = import.meta.env.MODE === 'test'
  await (started ??= Parser.init(test ? undefined : { locateFile: () => wasm }))
  if (!languages.has(id))
    languages.set(
      id,
      Language.load(test ? 'node_modules/tree-sitter-wasms/out/tree-sitter-' + id + '.wasm' : url),
    )
  const grammar = await languages.get(id)!
  const parser = new Parser()
  parser.setLanguage(grammar)
  const previous = recent.get(c.file.path)
  recent.delete(c.file.path)
  let tree: Tree | null = null
  let retained = false
  try {
    if (previous) {
      try {
        updateTree(previous.tree, previous.code, code)
        tree = parser.parse(code, previous.tree)
        if (tree) c.u.incremental = true
      } catch {
        tree = null
      }
    }
    tree ??= parser.parse(code)
    if (!tree) throw Error('Kein Syntaxbaum')
    let warned = false
    const py = language === 'Python'
    function visit(n: TSNode, owner: Item) {
      let at = owner
      const t = n.type,
        line = n.startPosition.row + 1,
        end = n.endPosition.row + 1
      const field = (k: string) => n.childForFieldName(k)
      const text = (k: string) => field(k)?.text
      const name = text('name')
      if (n.isError && !warned) {
        warned = true
        c.problem('Syntaxfehler, Ergebnisse können unvollständig sein.', line)
      }
      if (py && (t === 'import_from_statement' || t === 'import_statement')) {
        const source = text('module_name')
        const names = n.childrenForFieldName('name')
        if (!names.length && source) c.u.imports.push({ line, source, remote: '*' })
        for (const part of names) {
          if (!part) continue
          const remote = part.childForFieldName('name')?.text ?? part.text
          c.u.imports.push({
            line,
            source: source || remote,
            remote: source ? remote : '*',
            local: part.childForFieldName('alias')?.text ?? remote,
          })
        }
        return
      }
      if (
        ['preproc_include', 'import_declaration', 'import_spec', 'use_declaration'].includes(t) &&
        !(language === 'Go' && t === 'import_declaration')
      ) {
        const source = (text('path') ?? n.text).replace(/^(?:import|use)\s+|[";<>]/g, '').trim()
        if (source) c.u.imports.push({ line, source })
        return
      }
      if (
        [
          'function_definition',
          'function_declaration',
          'function_item',
          'method_definition',
          'method_declaration',
          'constructor_declaration',
        ].includes(t)
      ) {
        const d = field('declarator')
        const fn = name ?? d?.childForFieldName('declarator')?.text
        if (fn) {
          const first = field('body')?.firstNamedChild
          const desc = first?.firstNamedChild?.type === 'string' ? quote(first.text) : undefined
          at = c.add(
            owner.kind === 'class' || t.startsWith('method') ? 'method' : 'function',
            fn,
            line,
            end,
            owner.id,
            {
              params: (text('parameters') ?? d?.childForFieldName('parameters')?.text ?? '').replace(
                /^\(|\)$/g,
                '',
              ),
              returns: text('return_type') ?? text('type') ?? text('result'),
              doc: desc,
              col: n.startPosition.column + 1,
            },
          )
          if (py && field('parameters'))
            for (const arg of field('parameters')!.namedChildren) {
              const param =
                arg?.type === 'identifier'
                  ? arg
                  : (arg?.childForFieldName('name') ?? arg?.firstNamedChild)
              if (param?.type === 'identifier')
                c.add(
                  'parameter',
                  param.text,
                  param.startPosition.row + 1,
                  param.endPosition.row + 1,
                  at.id,
                )
            }
          if (owner.kind === 'file' && py) c.u.exports[fn] = at.id
          if (py && n.parent?.type === 'decorated_definition')
            for (const deco of n.parent.namedChildren) {
              if (deco?.type !== 'decorator') continue
              const call = deco.firstNamedChild,
                verb = call?.childForFieldName('function')?.text.split('.').pop()
              const endpoint = call?.childForFieldName('arguments')?.firstNamedChild
              if (
                verb &&
                /^(get|post|patch|put|delete|route)$/.test(verb) &&
                endpoint?.type === 'string'
              ) {
                const args = call?.childForFieldName('arguments')
                const methods = args?.namedChildren
                  .find(
                    (a) =>
                      a?.type === 'keyword_argument' && a.childForFieldName('name')?.text === 'methods',
                  )
                  ?.childForFieldName('value')
                const verbs =
                  verb === 'route'
                    ? (methods?.namedChildren
                        .filter((m) => m?.type === 'string')
                        .map((m) => quote(m!.text).toUpperCase()) ?? [])
                    : [verb.toUpperCase()]
                at.tags = [verb === 'route' ? 'Flask · Route' : 'HTTP · ' + verb.toUpperCase()]
                for (const label of verbs.length ? verbs : ['ANY'])
                  c.ref(at.id, 'handles', quote(endpoint.text), deco.startPosition.row + 1, {
                    label,
                    router: call?.childForFieldName('function')?.text.split('.').slice(0, -1).join('.'),
                  })
              }
            }
        }
      } else if (
        name &&
        [
          'class_definition',
          'class_declaration',
          'class_specifier',
          'struct_item',
          'struct_specifier',
          'interface_declaration',
          'type_spec',
        ].includes(t)
      ) {
        at = c.add(t === 'interface_declaration' ? 'interface' : 'class', name, line, end, owner.id)
        if (
          py &&
          field('superclasses')?.namedChildren.some((sc) => sc && /^(?:Base|.*\.Model)$/.test(sc.text))
        )
          at.tags = ['ORM-Modell · möglich']
        if (owner.kind === 'file' && py) c.u.exports[name] = at.id
        if (field('superclasses'))
          for (const cl of field('superclasses')!.namedChildren)
            if (cl) c.ref(at.id, 'extends', cl.text, line)
      } else if (t === 'assignment' && field('left')?.type === 'identifier') {
        const variable = c.add('variable', text('left')!, line, end, owner.id)
        if (
          py &&
          owner.kind === 'class' &&
          variable.name === '__tablename__' &&
          field('right')?.type === 'string'
        ) {
          const table = c.add('table', quote(field('right')!.text), line, end, owner.id, {
            tags: ['SQLAlchemy'],
          })
          c.ref(owner.id, 'declares', table.id, line, { direct: true })
        }
        if (field('right')?.type === 'call')
          c.ref(variable.id, 'data', field('right')?.childForFieldName('function')?.text || '', line)
      } else if (['call', 'call_expression', 'method_invocation', 'command'].includes(t)) {
        const fn = text('function') ?? (text('object') ? text('object') + '.' : '') + (name ?? '')
        const first = field('arguments')?.firstNamedChild
        const value = first?.type === 'string' ? quote(first.text) : ''
        if (py && /^(?:path|re_path)$/.test(fn) && first?.type === 'string') {
          const handler = field('arguments')?.namedChildren[1]
          const api = c.add('api', '/' + value, line, end, owner.id, { meta: 'ANY', tags: ['Django'] })
          if (handler) c.ref(api.id, 'handles', handler.text, line, { confidence: 'likely' })
        } else if (/^(requests|httpx|client)\.(get|put|delete|patch|post)$/.test(fn) && value)
          c.ref(at.id, 'requests', value, line, {
            label: fn.split('.')[1].toUpperCase(),
            confidence: /[{}]/.test(value) ? 'open' : undefined,
          })
        else if (/\.(execute|query|executemany)$/.test(fn) && value) sql(c, value, at.id, line)
        else if (fn) c.ref(at.id, 'calls', fn, line)
      } else if (
        t === 'identifier' &&
        py &&
        !['parameters', 'typed_parameter', 'attribute', 'decorator'].includes(n.parent?.type ?? '') &&
        !['name', 'function', 'left'].some((k) => n.parent?.childForFieldName(k)?.id === n.id)
      ) {
        c.ref(owner.id, 'reads', n.text, line)
        if (n.parent?.type === 'argument_list') c.ref(owner.id, 'data', n.text, line)
      }
      if (
        isFunction(at.kind) &&
        [
          'if_statement',
          'elif_clause',
          'for_statement',
          'while_statement',
          'except_clause',
          'boolean_operator',
          'conditional_expression',
          'case_clause',
          'catch_clause',
          'if_expression',
          'for_expression',
          'while_expression',
          'match_arm',
        ].includes(t)
      )
        at.cost++
      for (const child of n.namedChildren) if (child) visit(child, at)
    }
    visit(tree.rootNode, c.u.items[0])
    if (code.length <= 196608) {
      if (recent.size >= 8) {
        const key = recent.keys().next().value!
        recent.get(key)!.tree.delete()
        recent.delete(key)
      }
      recent.set(c.file.path, { code, tree })
      retained = true
    }
  } finally {
    if (!retained) tree?.delete()
    previous?.tree.delete()
    parser.delete()
  }
}
