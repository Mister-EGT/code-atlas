import ignore from 'ignore'
import { unzipSync } from 'fflate'
import { base, dir, extensions, type Source } from '../analysis/model'

export const defaults =
  'node_modules/\ndist/\nbuild/\n.next/\n.venv/\nvenv/\nvendor/\ncoverage/\n__pycache__/\n*.min.js\n*.min.css\n*.map\n.env*'
export interface Request {
  mode: 'local' | 'github'
  files?: File[]
  repo?: string
  ref?: string
  rules: string
  gitignore: boolean
}
export type Omission = { path: string; reason: string }
export interface Imported {
  profile?: 'standard' | 'semantic'
  rules?: import('../analysis/explorer').Rule[]
  omissions?: Omission[]
  options?: Omit<Request, 'files'>
  name: string
  sources: Source[]
  skipped: number
  ref?: string
}
type Entry = { path: string; size: number; read: () => Promise<string> }
type Progress = (done: number, total: number, path: string) => void
const max = 96 * 1024 * 1024,
  perFile = 16 * 1024 * 1024
function valid(path: string) {
  return (
    !path.startsWith('/') &&
    !/[\0\\]|^[A-Za-z]:|(?:^|\/)(?:\.{1,2}|\.git)(?:\/|$)/.test(path) &&
    !path.endsWith('/') &&
    path.length < 2000
  )
}
function supported(path: string) {
  return (
    Object.hasOwn(extensions, base(path).split('.').pop()!.toLowerCase()) || base(path) === '.gitignore'
  )
}
export async function collect(
  entries: Entry[],
  opt: Request,
  progress: Progress,
  name: string,
  prepare?: (paths: string[]) => void,
): Promise<Imported> {
  const custom = ignore().add(opt.rules)
  let used = 0
  const rules = new Map<string, ReturnType<typeof ignore>>()
  const sources: Source[] = []
  const seen = new Set<string>()
  const omissions: Omission[] = []
  const skip = (entry: Entry, reason: string) => {
    omissions.push({ path: entry.path, reason })
    return false
  }
  const candidates = entries.filter((e) =>
    !valid(e.path) || e.path.startsWith('__MACOSX/') || base(e.path).startsWith('._')
      ? skip(e, 'Ungültiger oder geschützter Pfad')
      : !supported(e.path)
        ? skip(e, 'Kein unterstütztes Textformat')
        : custom.ignores(e.path)
          ? skip(e, 'Ausschlussregel')
          : true,
  )
  function ignored(path: string) {
    let folder = dir(path)
    const parents = [folder]
    while (folder) {
      folder = dir(folder)
      parents.unshift(folder)
    }
    let excluded = false
    for (const d of parents) {
      const result = rules.get(d)?.test(path.slice(d ? d.length + 1 : 0))
      if (result?.ignored) excluded = true
      if (result?.unignored) excluded = false
    }
    return excluded
  }
  if (opt.gitignore)
    for (const e of candidates
      .filter((e) => base(e.path) === '.gitignore')
      .sort((a, b) => a.path.length - b.path.length)) {
      if (e.size >= 1024 * 1024 || ignored(e.path)) continue
      try {
        rules.set(dir(e.path), ignore().add(await e.read()))
      } catch {
        skip(e, 'Regeldatei nicht lesbar')
      }
    }
  const allowed = candidates.filter((e) => {
    if (base(e.path) === '.gitignore') return skip(e, 'Regeldatei')
    if (ignored(e.path)) return skip(e, '.gitignore')
    if (e.size > perFile) return skip(e, 'Einzeldatei über 16 MiB')
    if (seen.has(e.path)) return skip(e, 'Doppelter Pfad')
    if (used + e.size > max || seen.size >= 15000) return skip(e, 'Importbudget ausgeschöpft')
    used += e.size
    seen.add(e.path)
    return true
  })
  prepare?.(allowed.map((e) => e.path))
  let index = 0,
    done = 0
  const run = async () => {
    while (index < allowed.length) {
      const entry = allowed[index++]
      try {
        const code = await entry.read()
        if (!code.includes('\0')) sources.push({ path: entry.path, code: code.replace(/\r\n?/g, '\n') })
        else skip(entry, 'Binärdaten')
      } catch (err) {
        skip(entry, 'Lesefehler · ' + String(err).slice(0, 160))
      }
      progress(++done, allowed.length, entry.path)
    }
  }
  await Promise.all(Array.from({ length: 6 }, run))
  if (!sources.length)
    throw Error('Keine unterstützten Textdateien übrig. Prüfe Dateitypen und Ausschlussregeln.')
  return {
    name,
    sources: sources.sort((a, b) => a.path.localeCompare(b.path)),
    skipped: entries.length - sources.length,
    omissions,
    options: {
      mode: opt.mode,
      rules: opt.rules,
      gitignore: opt.gitignore,
      ref: opt.ref,
      repo: opt.repo,
    },
  }
}
export async function local(opt: Request, progress: Progress) {
  const files = opt.files ?? []
  if (!files.length) throw Error('Bitte Dateien auswählen.')
  let name = files[0].webkitRelativePath?.split('/')[0] || files[0].name
  let entries: Entry[]
  let ref: string | undefined
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    if (files[0].size > 256 * 1024 * 1024) throw Error('ZIP größer als 256 MiB.')
    const data = new Uint8Array(await files[0].arrayBuffer())
    const inventory = new Map<string, number>(),
      bad = new Set<string>()
    let budget = 0,
      ruleSize = 0,
      n = 0
    // First pass only reads the central directory and small control files.
    const archive = unzipSync(data, {
      filter(e) {
        if (++n > 60000 || (budget += e.originalSize) > 4 * 1024 ** 3)
          throw Error('ZIP-Schutzgrenze überschritten (60.000 Einträge oder 4 GiB).')
        if (e.name.endsWith('/')) return false
        if (
          inventory.has(e.name) ||
          ![0, 8].includes(e.compression) ||
          (e.compression === 0 && e.size !== e.originalSize)
        )
          bad.add(e.name)
        inventory.set(e.name, e.originalSize)
        if (!valid(e.name) || bad.has(e.name)) return false
        const control =
          (base(e.name) === '.gitignore' && opt.gitignore) || e.name === '.code-atlas-ref.json'
        if (control && e.originalSize < 1024 ** 2 && (ruleSize += e.originalSize) < 4 * 1024 ** 2)
          return true
        return false
      },
    })
    const metadata = archive['.code-atlas-ref.json']
    if (metadata && metadata.byteLength < 4096) {
      try {
        const item = JSON.parse(new TextDecoder().decode(metadata))
        if (
          typeof item?.repo === 'string' &&
          typeof item.ref === 'string' &&
          typeof item.sha === 'string' &&
          /^[a-f0-9]{40,64}$/.test(item.sha)
        ) {
          name = item.repo.slice(0, 200)
          ref = item.ref.slice(0, 100) + ' · ' + item.sha.slice(0, 8)
          delete archive['.code-atlas-ref.json']
          inventory.delete('.code-atlas-ref.json')
        }
      } catch {
        /* A regular project file, not a Git snapshot. */
      }
    }
    const paths = [...inventory.keys()].filter(
      (p) => valid(p) && supported(p) && !p.startsWith('__MACOSX/') && !base(p).startsWith('._'),
    )
    const root = paths[0]?.split('/')[0] + '/'
    // Keep explicit source roots stable across comparisons, even if they are the only folder.
    const sourceRoot =
      /^(src|lib|app|apps|packages|backend|frontend|server|client|public|tests?|pages|components|api|include|cmd|internal|scripts|styles|assets|docs|config)\/$/i.test(
        root,
      )
    const strip = !ref && !sourceRoot && paths.every((p) => p.startsWith(root))
    if (!ref) name = name.slice(0, -4)
    const selected = new Map<string, string>()
    entries = [...inventory].map(([p, size]) => {
      const path = strip && p.startsWith(root) ? p.slice(root.length) : p
      if (!bad.has(p) && valid(p)) selected.set(path, p)
      return {
        path,
        size,
        read: async () => {
          if (bad.has(p) || !archive[p] || archive[p].length !== size)
            throw Error('ZIP-Eintrag fehlt, ist doppelt oder beschädigt')
          const code = new TextDecoder('utf-8', { fatal: true }).decode(archive[p])
          delete archive[p]
          return code
        },
      }
    })
    const prepare = (allowed: string[]) => {
      const needed = new Set(allowed.map((p) => selected.get(p)))
      const extract = (keys: Set<string | undefined>) =>
        unzipSync(data, { filter: (e) => keys.has(e.name) && !bad.has(e.name) })
      let retries = 0
      function recover(names: (string | undefined)[]) {
        if (!names.length) return
        try {
          Object.assign(archive, extract(new Set(names)))
        } catch {
          if (names.length === 1) return
          if (++retries > 64) throw Error('Zu viele beschädigte ZIP-Blöcke. Bitte Archiv neu erzeugen.')
          const half = Math.floor(names.length / 2)
          recover(names.slice(0, half))
          recover(names.slice(half))
        }
      }
      recover([...needed])
    }
    return { ...(await collect(entries, opt, progress, name, prepare)), ref }
  } else {
    entries = files.map((f) => ({
      path: f.webkitRelativePath ? f.webkitRelativePath.split('/').slice(1).join('/') : f.name,
      size: f.size,
      read: () => f.text(),
    }))
    if (files.length > 1 && !files[0].webkitRelativePath) name = 'Dateiauswahl'
  }
  return { ...(await collect(entries, opt, progress, name)), ref }
}
export function repoName(input: string) {
  const slug = input
    .trim()
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\/$/, '')
    .replace(/\.git$/, '')
  if (!/^[\w.-]+\/[\w.-]+$/.test(slug) || slug.split('/').some((s) => ['.', '..'].includes(s)))
    throw Error('GitHub-Adresse im Format owner/repo angeben.')
  return slug
}
async function request(url: string) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30000)
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok)
      throw Error(
        'GitHub HTTP ' +
          res.status +
          (res.status === 403 || res.status === 429
            ? ' · Abruflimit erreicht. ZIP-Import verwenden.'
            : ' · Repository oder Revision prüfen.'),
      )
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}
export async function refs(input: string) {
  const api = 'https://api.github.com/repos/' + repoName(input)
  const out = await Promise.all(
    ['branches', 'tags', 'commits'].map(async (k) => {
      const data: unknown = JSON.parse(await request(api + '/' + k + '?per_page=30'))
      if (!Array.isArray(data)) throw Error('Unerwartete GitHub-Antwort.')
      return data.flatMap((i) =>
        typeof i?.name === 'string'
          ? [{ value: i.name, label: k + ' · ' + i.name }]
          : typeof i?.sha === 'string'
            ? [
                {
                  value: i.sha,
                  label: i.sha.slice(0, 8) + ' · ' + String(i.commit?.message).split('\n')[0],
                },
              ]
            : [],
      )
    }),
  )
  return out.flat()
}
export async function github(opt: Request, progress: Progress) {
  const slug = repoName(opt.repo || '')
  const api = 'https://api.github.com/repos/' + slug
  const commit = JSON.parse(
    await request(api + '/commits/' + encodeURIComponent(opt.ref?.trim() || 'HEAD')),
  )
  if (typeof commit?.sha !== 'string' || !/^[a-f0-9]{40}$/.test(commit.sha))
    throw Error('Ungültige Git-Revision.')
  const tree = JSON.parse(await request(api + '/git/trees/' + commit.sha + '?recursive=1'))
  if (!Array.isArray(tree?.tree) || tree.truncated)
    throw Error('GitHub lieferte keinen vollständigen Baum. Bitte als ZIP importieren.')
  const entries: Entry[] = []
  for (const e of tree.tree)
    if (
      e?.type === 'blob' &&
      e.mode !== '120000' &&
      typeof e.path === 'string' &&
      Number.isFinite(e.size)
    ) {
      const url =
        'https://raw.githubusercontent.com/' +
        slug +
        '/' +
        commit.sha +
        '/' +
        e.path.split('/').map(encodeURIComponent).join('/')
      entries.push({ path: e.path, size: e.size, read: () => request(url) })
    }
  const result = await collect(entries, opt, progress, slug)
  return { ...result, ref: (opt.ref || 'HEAD') + ' · ' + commit.sha.slice(0, 8) }
}
