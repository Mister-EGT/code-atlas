import type { Collector } from './model'
// SQL lexer: never inspect comments, literal strings or dollar-quoted function bodies as statements.
export function sql(c: Collector, code: string, parent = c.file.path, start = 1) {
  const tokens: { word: string; line: number }[] = []
  let line = start
  for (const m of code.matchAll(
    /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|\$\$[\s\S]*?\$\$|"(?:""|[^"])*"|`[^`]*`|\[[^\]]+\]|[\p{L}_$][\w$]*|\s+|./gu,
  )) {
    const s = m[0]
    if (!/^(?:\s|--|\/\*|'|\$\$)/.test(s)) tokens.push({ word: s, line })
    line += s.split('\n').length - 1
  }
  let owner = parent
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i],
      w = tok.word.toUpperCase()
    if (w === ';') {
      owner = parent
      continue
    }
    if (!['TABLE', 'FROM', 'JOIN', 'UPDATE', 'INTO', 'REFERENCES'].includes(w)) continue
    if (w === 'TABLE' && !['CREATE', 'TEMP', 'TEMPORARY'].includes(tokens[i - 1]?.word.toUpperCase()))
      continue
    let j = i + 1
    if (tokens[j]?.word.toUpperCase() === 'IF') j += 3
    let name = tokens[j]?.word
    if (!name || !/^[\p{L}_$"`\[]/u.test(name)) continue
    if (tokens[j + 1]?.word === '.' && tokens[j + 2]) name += '.' + tokens[j + 2].word
    name = name.replace(/["`\[\]]/g, '')
    if (w === 'TABLE') {
      let end = j
      while (end < tokens.length - 1 && tokens[end].word !== ';') end++
      owner = c.add('table', name, tok.line, tokens[end].line, parent, {
        shape: tokens
          .slice(j + 1, end)
          .map((t) => t.word)
          .join(' '),
      }).id
    } else c.ref(owner, w === 'REFERENCES' ? 'foreign' : 'query', name, tok.line, { label: w })
  }
}
