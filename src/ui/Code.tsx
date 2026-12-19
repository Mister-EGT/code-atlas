import { useEffect, useRef } from 'react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import Worker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController.js'
import 'monaco-editor/esm/vs/editor/contrib/folding/browser/folding.js'
import 'monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching.js'
import 'monaco-editor/esm/vs/editor/contrib/linesOperations/browser/linesOperations.js'
import { lang, type Source } from '../analysis/model'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/shell/shell.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/xml/xml.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js'
self.MonacoEnvironment = { getWorker: () => new Worker() }
const languages: Record<string, string> = {
  JSX: 'javascript',
  TSX: 'typescript',
  C: 'cpp',
  'C++': 'cpp',
  JSON: 'javascript',
}
export default function Code({
  source,
  line,
  dark,
  at,
}: {
  source: Source
  line: number
  dark: boolean
  at: (l: number) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const callback = useRef(at)
  callback.current = at
  useEffect(() => {
    const language = lang(source.path)
    const e = monaco.editor.create(host.current!, {
      value: source.code,
      language: languages[language] || language.toLowerCase(),
      readOnly: true,
      domReadOnly: true,
      automaticLayout: true,
      theme: dark ? 'vs-dark' : 'vs',
      fontFamily: 'Geist Mono, monospace',
      fontSize: 13,
      lineHeight: 21,
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      padding: { top: 10 },
      minimap: { enabled: innerWidth > 1000 },
      links: false,
      contextmenu: false,
      accessibilitySupport: 'auto',
      renderLineHighlight: 'all',
      ariaLabel: source.path,
    })
    editor.current = e
    e.onDidChangeCursorPosition((ev) => callback.current(ev.position.lineNumber))
    return () => {
      const model = e.getModel()
      e.dispose()
      model?.dispose()
      editor.current = null
    }
  }, [source])
  useEffect(() => {
    monaco.editor.setTheme(dark ? 'vs-dark' : 'vs')
  }, [dark])
  useEffect(() => {
    editor.current?.setPosition({ lineNumber: line, column: 1 })
    editor.current?.revealLineInCenter(line)
    callback.current(line)
  }, [source, line])
  return <div className="editor" ref={host} />
}
export function CodeDiff({
  before,
  after,
  dark,
  line,
}: {
  before?: Source
  after?: Source
  dark: boolean
  line: number
}) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const source = (s?: Source) =>
      monaco.editor.createModel(
        s?.code ?? '',
        s ? (languages[lang(s.path)] ?? lang(s.path).toLowerCase()) : 'plaintext',
      )
    const original = source(before),
      modified = source(after)
    const editor = monaco.editor.createDiffEditor(host.current!, {
      readOnly: true,
      originalEditable: false,
      renderSideBySide: true,
      useInlineViewWhenSpaceIsLimited: true,
      automaticLayout: true,
      theme: dark ? 'vs-dark' : 'vs',
      fontSize: 12,
      links: false,
      minimap: { enabled: false },
      ignoreTrimWhitespace: true,
      scrollBeyondLastLine: false,
    })
    editor.setModel({ original, modified })
    editor.getModifiedEditor().revealLineInCenter(line)
    return () => {
      editor.dispose()
      original.dispose()
      modified.dispose()
    }
  }, [before, after, dark, line])
  return <div className="codediff" ref={host} />
}
