import { base, lang, Collector, type Source, type Unit } from './model'
import { javascript } from './javascript'
import { html, css } from './web'
import { sql } from './sql'
import { parse as json, type ParseError } from 'jsonc-parser'

export interface ParserPlugin {
  languages: string[]
  parse: (c: Collector, code: string, language: string) => void | Promise<void>
}
const config: ParserPlugin = {
  languages: ['YAML', 'JSON', 'TOML'],
  async parse(c, code, language) {
    const errors: ParseError[] = []
    const value =
      language === 'JSON'
        ? json(code, errors, { allowTrailingComma: true })
        : language === 'YAML'
          ? (await import('yaml')).parse(code, { maxAliasCount: 50 })
          : (await import('smol-toml')).parse(code)
    if (errors.length) c.problem('Ungültiges JSON', code.slice(0, errors[0].offset).split('\n').length)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return
    const name = base(c.file.path)
    for (const key of Object.keys(value).slice(0, 300)) {
      const pos = code.indexOf(language === 'JSON' ? JSON.stringify(key) : key)
      c.add('config', key, code.slice(0, Math.max(0, pos)).split('\n').length)
    }
    if (['package.json', 'Cargo.toml', 'pyproject.toml'].includes(name)) {
      c.u.workspace = typeof value.name === 'string' ? value.name : undefined
      c.u.pkgExports = value.exports
      c.u.pkgImports = value.imports
      c.u.isMono = !!(value.workspaces || value.workspace)
      c.u.entry = [value.module, value.main].find((v) => typeof v === 'string')
      for (const group of [
        value.dependencies,
        value.devDependencies,
        value.peerDependencies,
        value.tool?.poetry?.dependencies,
      ])
        if (group && typeof group === 'object' && !Array.isArray(group))
          c.u.deps.push(...Object.keys(group))
      if (Array.isArray(value.project?.dependencies))
        for (const d of value.project.dependencies)
          if (typeof d === 'string') c.u.deps.push(d.split(/[<>= ]/)[0])
    }
    if (value.compilerOptions || value.extends || /^(ts|js)config.*\.json$/.test(name)) {
      const opt = value.compilerOptions ?? {}
      if (typeof opt.baseUrl === 'string') c.u.baseUrl = opt.baseUrl
      c.u.inherits = [value.extends].flat().filter((x) => typeof x === 'string')
      if (opt.paths && typeof opt.paths === 'object') {
        c.u.aliases = []
        for (const [key, dest] of Object.entries(opt.paths))
          if (Array.isArray(dest))
            for (const d of dest) if (typeof d === 'string') c.u.aliases.push([key, d])
      }
    }
  },
}
export const parsers: ParserPlugin[] = [
  { languages: ['JavaScript', 'TypeScript', 'JSX', 'TSX'], parse: (c, s) => javascript(c, s) },
  { languages: ['HTML'], parse: (c, s) => html(c, s) },
  { languages: ['Vue', 'Svelte'], parse: async (c, code, l) => (await import('./sfc')).sfc(c, code, l) },
  { languages: ['SCSS'], parse: (c, s) => css(c, s, 0, true) },
  { languages: ['CSS'], parse: (c, s) => css(c, s) },
  { languages: ['SQL'], parse: (c, s) => sql(c, s) },
  config,
  {
    languages: ['Python', 'Java', 'C', 'C++', 'Rust', 'Go', 'Shell'],
    parse: async (c, s, l) => (await import('./native')).native(c, s, l),
  },
]
export async function parseFile(file: Source): Promise<Unit> {
  const c = new Collector(file),
    l = lang(file.path)
  const parser = parsers.find((p) => p.languages.includes(l))
  try {
    if (parser) await parser.parse(c, file.code, l)
    if (base(file.path) === 'requirements.txt')
      c.u.deps = file.code
        .split('\n')
        .map((s) => s.match(/^[\w.-]+/)?.[0] ?? '')
        .filter(Boolean)
  } catch (e) {
    c.problem(String(e), 1, 'error')
  }
  c.u.items[0].coverage = c.u.findings.some((f) => f.level === 'error')
    ? 'error'
    : !parser
      ? 'text'
      : c.u.findings.length ||
          ['Java', 'C', 'C++', 'Rust', 'Go', 'Shell', 'SQL', 'Vue', 'Svelte', 'SCSS'].includes(l)
        ? 'partial'
        : 'parsed'
  c.u.items[0].cost = c.u.items.reduce((s, n) => s + n.cost, 0)
  return c.u
}
