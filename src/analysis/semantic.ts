import type { Unit, Source, Item } from './model'
import { resolvePaths } from './resolution'
import ts from 'typescript'
// In-memory compiler host. Never access a disk, package loader or network.
export function semantic(units: Unit[], sources: Source[]) {
  const input = sources.filter((f) => /\.[mc]?[jt]sx?$/.test(f.path))
  if (!input.length) return 'Keine JS- oder TS-Datei'
  if (input.length > 3000 || input.reduce((s, f) => s + f.code.length, 0) > 10000000)
    return 'Babel · Speichergrenze des optionalen Typchecks'
  const { locate, paths } = resolvePaths(units)
  const files = new Map(
    input.map((f) => [
      '/' + f.path,
      ts.createSourceFile('/' + f.path, f.code, ts.ScriptTarget.Latest, true),
    ]),
  )
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.Preserve,
    allowJs: true,
    checkJs: true,
    noEmit: true,
    noLib: true,
    types: [],
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  }
  const host: ts.CompilerHost = {
    getSourceFile: (n) => files.get(n),
    getDefaultLibFileName: () => '',
    getCurrentDirectory: () => '/',
    writeFile() {},
    getCanonicalFileName: (s) => s,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (n) => files.has(n),
    readFile: (n) => files.get(n)?.text,
    resolveModuleNames(names, from) {
      return names.map((source) => {
        const p = locate(from.slice(1), { source, line: 1 })
        return p.path && !p.guess && files.has('/' + p.path)
          ? { resolvedFileName: '/' + p.path }
          : undefined
      })
    },
  }
  const program = ts.createProgram([...files.keys()], options, host),
    checker = program.getTypeChecker()
  const positions = new Map<string, Item>()
  for (const u of units)
    for (const n of u.items)
      if (n.startOffset !== undefined) positions.set('/' + u.path + ':' + n.startOffset, n)
  let count = 0,
    types = 0
  for (const [name, file] of files) {
    const u = paths.get(name.slice(1))!
    const calls = new Map(
      u.refs.filter((r) => r.type === 'calls' && !r.direct).map((r) => [r.line + ':' + r.col, r]),
    )
    function visit(n: ts.Node) {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const pos = file.getLineAndCharacterOfPosition(n.getStart(file))
        const r = calls.get(pos.line + 1 + ':' + (pos.character + 1))
        const declaration = r && checker.getResolvedSignature(n)?.declaration
        if (
          r &&
          declaration &&
          ts.isMethodDeclaration(declaration) &&
          declaration.body &&
          declaration.name.getText() === n.expression.name.text
        ) {
          const s = declaration.getSourceFile(),
            match = positions.get(s.fileName + ':' + declaration.getStart(s))
          if (match?.kind === 'method') {
            r.direct = true
            r.blocked = false
            r.target = match.id
            r.confidence = 'likely'
            r.evidence = 'typescript'
            count++
          }
        }
      }
      if (ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) {
        const match = positions.get(name + ':' + n.getStart(file))
        if (match && n.name) {
          const info = checker.typeToString(checker.getTypeAtLocation(n.name))
          if (info !== 'any' && info !== 'unknown') {
            match.typeInfo = match.typeInfo ?? info
            types++
          }
        }
      }
      ts.forEachChild(n, visit)
    }
    visit(file)
  }
  return 'TypeScript · ' + types + ' Typen · ' + count + ' ergänzte Methodenaufrufe'
}
