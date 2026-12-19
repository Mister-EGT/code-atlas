import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useMemo,
  useState,
  type CSSProperties,
  type PointerEvent as Ptr,
} from 'react'
import {
  PanelLeft,
  PanelRight,
  ChevronDown,
  ChevronRight,
  Search,
  Command,
  FolderOpen,
  Download,
  Sun,
  Moon,
  Plus,
  X,
  SlidersHorizontal,
  Network,
  Layers3,
  CheckCircle2,
  FileCode2,
  FolderInput,
  GitBranch,
  ArrowLeft,
  Save,
  Bot,
  HardDrive,
  ArrowDownUp,
  LayoutGrid,
  CircleHelp,
  Box,
} from 'lucide-react'
import { demo } from './demo'
import { analyze } from './analysis/pipeline'
import { store, type Workspace } from './storage/db'
import type { Request, Imported } from './storage/import'
import { base, indexGraph, type Item, type Edge } from './analysis/model'
import {
  views,
  project,
  diffGraph,
  initial,
  type View,
  type Options,
  type Detail,
} from './graph/project'
import { layouts, type Layout } from './graph/layout'
import ArchitectureMap from './ui/Map'
import { Modal, Glyph as FocusIcon, IconButton, icons, palette, category, type Nav } from './ui/common'
import { Inspector, NavRail, Bottom, type Panel } from './ui/Inspector'
import {
  ImportDialog,
  Workspaces,
  Filters,
  Find,
  ExportDialog,
  Assistant,
  type Dialog,
  type Action,
} from './ui/Dialogs'
const Editor = lazy(() => import('./ui/Code'))
type Tab = {
  id: string
  name: string
  view?: View
  path?: string
  line?: number
  old?: boolean
  root?: string
}
type Menu = { x: number; y: number; actions: Action[] }
const first: Tab = { id: 'architecture', name: views.architecture, view: 'architecture' }
const details = { modules: 'Module', files: 'Dateien', symbols: 'Symbole' }
const short = (v: string) => v.replaceAll('Ctrl', 'Strg')
const sizeFromStorage = (key: string, value: number) =>
  Number(localStorage.getItem('size-' + key)) || value
export default function App() {
  const [w, setW] = useState<Workspace>(),
    [old, setOld] = useState<Workspace>()
  const [dark, setDark] = useState(() => localStorage.getItem('theme') !== 'light')
  const [dialog, open] = useState<Dialog | null>(null),
    [menu, setMenu] = useState<Menu | null>(null)
  const [progress, setProgress] = useState<{ value: number; stage: string; path: string } | null>(null)
  const [renderMs, setRenderMs] = useState(0)
  const commitAt = useRef(0)
  const [error, setError] = useState(''),
    [notice, say] = useState('')
  const abort = useRef<AbortController | null>(null)
  const replacement = useRef<HTMLInputElement>(null)
  const replacePath = useRef('')
  const [quick, setQuick] = useState(false)
  const [small, setSmall] = useState(innerWidth <= 1050)
  const [left, L] = useState(innerWidth > 1050),
    [right, R] = useState(innerWidth > 1050)
  const [full, F] = useState(false),
    [tab, B] = useState<Panel | null>(null)
  const [widths, width] = useState({
    left: sizeFromStorage('left', 226),
    right: sizeFromStorage('right', 296),
    bottom: sizeFromStorage('bottom', 220),
  })
  const [opt, setOpt] = useState<Options>(initial),
    [auto, setAuto] = useState(true)
  const [mode, setMode] = useState<Layout>('TB'),
    [metric, setMetric] = useState<'loc' | 'cost'>('loc')
  const [current, activate] = useState(first.id),
    [tabs, setTabs] = useState<Tab[]>([first])
  const [ids, select] = useState<string[]>([]),
    [center, setCenter] = useState(''),
    [edge, setEdge] = useState<Edge | null>(null),
    [codeLine, lineNumber] = useState(1)
  const close = () => open(null)
  const active = tabs.find((t) => t.id === current) ?? first
  const codeMode = !!active.path
  const idx = useMemo(() => (w ? indexGraph(w.graph) : null), [w])
  const diff = !!old && tab === 'compare' && opt.view === 'architecture' && opt.detail === 'files'
  const visual = useMemo(
    () => (w && idx ? (diff && old ? diffGraph(w, old, opt) : project(w.graph, idx, opt)) : null),
    [w, idx, opt, old, diff],
  )
  const selected = ids.at(-1) ?? ''
  const node = idx?.nodes.get(selected) ?? visual?.nodes.find((n) => n.id === selected)
  const src = (active.old ? old : w)?.sources.find((s) => s.path === active.path)
  const total = useMemo(
    () => w?.graph.items.reduce((s, n) => s + (n.kind === 'file' ? n.end : 0), 0) ?? 0,
    [w],
  )
  const groups = useMemo(() => [...new Set(visual?.nodes.map(category))], [visual])
  const setOptions = (o: Partial<Options>) => setOpt((p) => ({ ...p, ...o }))
  function initialize(work: Workspace) {
    commitAt.current = performance.now()
    setQuick(false)
    setW(work)
    setOld(undefined)
    setTabs([first])
    activate(first.id)
    B(null)
    setEdge(null)
    close()
    setError('')
    const picked =
      work.preferences?.selected ||
      work.sources.find((f) => f.path === 'src/store/cartStore.ts')?.path ||
      work.graph.info.entries[0] ||
      work.sources[0].path
    const has = work.graph.items.some((n) => n.id === picked)
    select(has ? [picked] : [])
    const level: Detail =
      work.sources.length > 65 ? 'modules' : work.sources.length === 1 ? 'symbols' : 'files'
    setOpt({
      ...initial,
      focus: picked,
      detail: level,
      ...(work.preferences?.opt ? JSON.parse(work.preferences.opt) : {}),
      view: 'architecture',
    })
    setMode((work.preferences?.mode as Layout) || 'TB')
    setAuto(true)
    if (small) {
      L(false)
      R(false)
    }
  }
  async function load(input: Request | Imported, compare = false, previous?: Workspace) {
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    close()
    setError('')
    try {
      const work = await analyze(input, ac.signal, (value, stage, path) => {
        if (!ac.signal.aborted) setProgress({ value, stage, path })
      })
      if (ac.signal.aborted) return
      if (compare) {
        show('architecture')
        setOptions({ detail: 'files', folder: '', expanded: [] })
        setOld(work)
        B('compare')
        setTabs((list) => list.filter((t) => !t.old))
        if (active.old) activate(first.id)
      } else {
        initialize(work)
        localStorage.removeItem('last')
        if (previous) {
          setOld(previous)
          B('compare')
          setOptions({ detail: 'files', focus: replacePath.current, isolates: true })
          select([replacePath.current])
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) {
        setError(e instanceof Error ? e.message : String(e))
        ac.abort()
      }
    } finally {
      if (abort.current === ac) setProgress(null)
    }
  }
  useEffect(() => {
    let alive = true
    const key = localStorage.getItem('last')
    if (key)
      store
        .read(key)
        .then((p) => {
          if (alive) p ? initialize(p) : void load(demo)
        })
        .catch(() => {
          if (alive) void load(demo)
        })
    else void load(demo)
    return () => {
      alive = false
      abort.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (!w) return
    const start = commitAt.current
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (start === commitAt.current) {
          const duration = Math.round(performance.now() - start)
          setRenderMs(duration)
          document.documentElement.dataset.render = JSON.stringify({
            name: w.name,
            analysis: w.elapsed,
            render: duration,
            cached: w.cached,
            incremental: w.incremental ?? 0,
            files: w.sources.length,
            items: w.graph.items.length,
            edges: w.graph.edges.length,
          })
        }
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [w])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('theme', dark ? 'dark' : 'light')
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', dark ? '#15171d' : '#ffffff')
  }, [dark])
  useEffect(() => {
    function resize() {
      const s = innerWidth <= 1050
      if (s !== small) {
        setSmall(s)
        L(!s)
        R(!s)
      }
    }
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [small])
  useEffect(() => {
    const timer = setTimeout(() => say(''), 3500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.popup')) setMenu(null)
    }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [menu])
  const setActive = (t: Tab) => {
    activate(t.id)
    setEdge(null)
    if (t.view) setOptions({ view: t.view, impactRoot: t.root || opt.impactRoot })
    else if (t.path && !t.old) {
      select([t.path])
      setOptions({ focus: t.path })
    }
  }
  const addTab = (t: Tab) => {
    setTabs((ts) =>
      ts.some((x) => x.id === t.id) ? ts.map((x) => (x.id === t.id ? t : x)) : [...ts, t],
    )
    setActive(t)
    requestAnimationFrame(() =>
      document.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    )
  }
  const drop = (t: Tab) => {
    const list = tabs.filter((x) => x.id !== t.id)
    setTabs(list)
    if (current === t.id) setActive(list.at(-1) ?? first)
  }
  const show = (v: View, root?: string) => {
    if (v === 'impact' && !root && !opt.impactRoot) return
    addTab({ id: v, name: views[v], view: v, root: root || opt.impactRoot })
    if (small) {
      L(false)
      R(false)
      setQuick(false)
    }
  }
  const choose = (n: Item, add = false, locate = false) => {
    if (visual?.changes?.get(n.id) === 'removed') {
      code(n, n.line, true)
      return
    }
    setEdge(null)
    select((prev) =>
      add ? (prev.includes(n.id) ? prev.filter((i) => i !== n.id) : [...prev, n.id]) : [n.id],
    )
    if (opt.focus !== n.id) setOptions({ focus: n.id })
    if (locate) setCenter(n.id + '\0' + performance.now())
    if (small && !add && !locate) setQuick(true)
    if (!full && !add && (!small || locate)) {
      R(true)
      if (small) L(false)
    }
  }
  const pick = (n: Item) => {
    if (codeMode || !visual?.nodes.some((v) => v.id === n.id)) {
      const special: Partial<Record<Item['kind'], View>> = {
        package: 'dependencies',
        table: 'database',
        api: 'api',
        event: 'events',
        selector: 'css',
        property: 'css',
        media: 'css',
        unknown: 'calls',
      }
      const v = special[n.kind] || 'architecture'
      show(v)
      if (v === 'architecture')
        setOptions({
          detail: n.kind === 'file' ? 'files' : 'symbols',
          isolates: true,
          expanded: n.kind === 'file' ? [] : [n.path],
          folder: '',
          hidden: [],
          relations: [],
          cert: [],
        })
    }
    choose(n, false, true)
  }
  const code = (n: Item, line = n.line, previous = false) => {
    addTab({
      id: (previous ? 'old:' : 'code:') + n.path,
      name: (previous ? 'Basis · ' : '') + base(n.path),
      path: n.path,
      line,
      old: previous,
    })
    lineNumber(line)
    if (!previous) select([n.id])
    if (small) {
      L(false)
      R(false)
    }
  }
  const impact = (n: Item) => {
    if (n.kind === 'folder') {
      toggle(n)
      return
    }
    show('impact', n.id)
    choose(n)
  }
  const toggle = (n: Item) => {
    if (visual?.changes?.get(n.id) === 'removed') {
      code(n, n.line, true)
      return
    }
    if (n.id.startsWith('segment:')) {
      setOptions({ expanded: [n.id], focus: '' })
      select([])
      if (small) R(false)
      return
    }
    if (n.kind === 'folder' || (n.kind === 'file' && opt.view === 'architecture')) {
      const open =
        opt.expanded.includes(n.id) ||
        (opt.detail === 'symbols' &&
          n.kind === 'file' &&
          visual?.nodes.some((child) => child.path === n.path && child.parent))
      setOptions({
        expanded: open ? opt.expanded.filter((x) => x !== n.id) : [...opt.expanded, n.id],
        focus: n.id,
        detail: n.kind === 'file' && opt.detail === 'symbols' ? 'files' : opt.detail,
      })
      if (n.kind === 'folder') {
        select([])
        if (small) R(false)
      }
    } else code(n)
  }
  async function updateFile(f: File) {
    if (!w || !replacePath.current) return
    if (f.size > 16 * 1024 * 1024) {
      setError('Die einzelne Datei überschreitet 16 MiB.')
      return
    }
    try {
      const code = (await f.text()).replace(/\r\n?/g, '\n')
      if (code.includes('\0')) throw Error('Binärdatei erkannt.')
      const path = replacePath.current
      const sources = w.sources.map((s) => (s.path === path ? { path, code } : s))
      await load({ name: w.name, sources, skipped: w.skipped || 0 }, false, w)
    } catch (e) {
      setError(String(e))
    }
  }
  const nav: Nav = {
    pick,
    code,
    impact,
    context: (n, x, y) => {
      if (visual?.changes?.get(n.id) === 'removed') {
        setMenu({ x, y, actions: [{ label: 'Basisversion öffnen', run: () => code(n, n.line, true) }] })
        return
      }
      const actions: Action[] =
        n.kind === 'folder'
          ? [{ label: 'Modul öffnen', run: () => toggle(n) }]
          : [
              {
                label: 'Im Inspektor ansehen',
                run: () => {
                  choose(n, false, true)
                  F(false)
                  R(true)
                },
              },
              { label: 'Quellcode öffnen', run: () => code(n) },
              { label: 'Auswirkungen analysieren', run: () => impact(n) },
              ...(n.kind === 'file' && opt.view === 'architecture'
                ? [
                    {
                      label: opt.expanded.includes(n.id) ? 'Datei einklappen' : 'Symbole einblenden',
                      run: () => toggle(n),
                    },
                  ]
                : []),
              { label: 'Zu Auswahl hinzufügen / entfernen', run: () => choose(n, true) },
              ...(n.kind === 'file'
                ? [
                    {
                      label: 'Datei im Projekt aktualisieren',
                      run: () => {
                        replacePath.current = n.path
                        replacement.current?.click()
                      },
                    },
                  ]
                : []),
              {
                label: 'Pfad kopieren',
                run: () =>
                  void navigator.clipboard
                    .writeText(n.path)
                    .then(() => say('Pfad kopiert'))
                    .catch(() => setError(n.path)),
              },
            ]
      setMenu({ x, y, actions })
    },
  }
  const save = async () => {
    if (!w) return
    const work = { ...w, preferences: { selected, mode, opt: JSON.stringify(opt) } }
    try {
      await store.save(work)
      localStorage.setItem('last', w.key)
      close()
      say('Arbeitsbereich lokal gespeichert.')
    } catch (e) {
      setError('Speichern fehlgeschlagen. ' + String(e))
    }
  }
  function drag(which: keyof typeof widths, e: Ptr<HTMLDivElement>) {
    e.preventDefault()
    const min = which === 'bottom' ? 125 : which === 'left' ? 180 : 252
    const max =
      which === 'bottom'
        ? innerHeight * 0.63
        : which === 'left'
          ? Math.min(390, innerWidth * 0.3)
          : Math.min(510, innerWidth * 0.39)
    const change = (p: PointerEvent) => {
      const delta =
        which === 'bottom'
          ? e.clientY - p.clientY
          : (p.clientX - e.clientX) * (which === 'left' ? 1 : -1)
      const v = Math.max(min, Math.min(max, widths[which] + delta))
      width({ ...widths, [which]: v })
      localStorage.setItem('size-' + which, String(v))
    }
    const end = () => {
      removeEventListener('pointermove', change)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
    addEventListener('pointermove', change)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
  }
  const reset = () => {
    show('architecture')
    setOpt({
      ...initial,
      focus: selected,
      detail: w && w.sources.length > 65 ? 'modules' : 'files',
      isolates: true,
    })
    setMode('TB')
    setAuto(true)
  }
  const commands: Action[] = [
    { label: 'Projekt importieren', key: 'Ctrl+O', run: () => open('import') },
    { label: 'Projekt durchsuchen', key: 'Ctrl+K', run: () => open('search') },
    { label: 'Arbeitsbereich speichern', key: 'Ctrl+S', run: save },
    { label: 'Arbeitsbereiche öffnen', run: () => open('workspaces') },
    { label: 'Version vergleichen', run: () => open('compare') },
    {
      label: 'Exportieren',
      run: () => {
        if (codeMode) show(opt.view)
        open('export')
      },
    },
    { label: 'KI-Assistent', run: () => open('assistant') },
    { label: 'Karte zurücksetzen', run: reset },
    { label: dark ? 'Helles Design' : 'Dunkles Design', run: () => setDark(!dark) },
    { label: 'Vollbild umschalten', key: 'F', run: () => F(!full) },
    {
      label: 'Projektprofil',
      run: () => {
        select([])
        setEdge(null)
        R(true)
        F(false)
      },
    },
    ...Object.entries(views)
      .filter(([k]) => k !== 'impact')
      .map(([k, v]) => ({ label: v, run: () => show(k as View) })),
    { label: 'Bedienung und Tastatur', key: '?', run: () => open('help') },
  ]
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog || progress || error) return
      const k = e.key.toLowerCase(),
        ctrl = e.metaKey || e.ctrlKey
      if (k === 'escape') {
        if (menu) setMenu(null)
        else if (full) F(false)
        else if (small && (left || right)) {
          L(false)
          R(false)
        } else if (codeMode) show(opt.view)
        else if (tab) B(null)
        else {
          select([])
          setEdge(null)
        }
        return
      }
      if (ctrl && ['k', 'o', 's', 'p', 'b', 'j'].includes(k)) {
        e.preventDefault()
        if (k === 's') void save()
        else if (k === 'b') {
          L(!left)
          if (small) R(false)
        } else if (k === 'j') B(tab ? null : 'findings')
        else open(k === 'o' ? 'import' : k === 'k' ? 'search' : 'commands')
        return
      }
      if ((e.target as HTMLElement).closest('input,textarea,select,.monaco-editor') || ctrl || e.altKey)
        return
      if (k === 'f') F(!full)
      if (k === '?') open('help')
      if (k === '/' && !codeMode) {
        e.preventDefault()
        open('search')
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const pickMenu = (button: HTMLElement, actions: Action[]) => {
    const r = button.getBoundingClientRect()
    setMenu({ x: r.left, y: r.bottom + 5, actions })
  }
  const pop = (title: string, icon: React.ReactNode, actions: Action[]) => (
    <IconButton title={title} onClick={(e) => pickMenu(e.currentTarget, actions)}>
      {icon}
    </IconButton>
  )
  const mapBack = () => {
    const owner = idx?.byFile
      .get(active.path || '')
      ?.filter((n) => n.parent && n.line <= codeLine && n.end >= codeLine)
      .sort((a, b) => a.end - a.line - (b.end - b.line))[0]
    const target = owner || idx?.nodes.get(active.path || '')
    if (target && !active.old) {
      pick(target)
      if (small) R(false)
    } else show(opt.view)
  }
  const filters =
    opt.hidden.length +
    opt.cert.length +
    opt.relations.length +
    Number(!!opt.folder) +
    Number(opt.isolates)
  const css = {
    '--rail': widths.left + 'px',
    '--inspect': widths.right + 'px',
    '--bottom': widths.bottom + 'px',
  } as CSSProperties
  const viewActions = commands.filter((a) => Object.values(views).includes(a.label as never))
  return (
    <div id="shell" className={full ? 'full' : ''} style={css}>
      <input
        hidden
        ref={replacement}
        data-testid="replacement"
        type="file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void updateFile(file)
          e.target.value = ''
        }}
      />
      {!full && (
        <header>
          <div className="brand">
            <img alt="" src="./atlas.svg" />
            <b>Code Atlas</b>
          </div>
          <span className="divider" />
          <button
            className="projectbtn"
            title="Arbeitsbereiche"
            onClick={() => open('workspaces')}
            disabled={!w}
          >
            <FolderOpen />
            <span className="truncate">{w?.name || 'Workspace'}</span>
            <ChevronDown />
          </button>
          <button
            className="topsearch"
            aria-label="Projekt durchsuchen"
            onClick={() => open('search')}
            disabled={!w}
          >
            <Search />
            <span>Projekt durchsuchen</span>
            <kbd>Strg K</kbd>
          </button>
          <div className="headeractions">
            <IconButton title="Befehlspalette" disabled={!w} onClick={() => open('commands')}>
              <Command />
            </IconButton>
            <IconButton title={dark ? 'Helles Design' : 'Dunkles Design'} onClick={() => setDark(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </IconButton>
            <span className="divider" />
            <button
              className="secondary importbtn"
              aria-label="Importieren"
              onClick={() => open('import')}
            >
              <FolderInput />
              <span>Importieren</span>
            </button>
            {w && (
              <button className="primary exportbtn" aria-label="Exportieren" onClick={commands[5].run}>
                <Download />
                <span>Exportieren</span>
              </button>
            )}
          </div>
        </header>
      )}
      {w && idx && visual ? (
        <main>
          {!full && small && (left || right) && (
            <button
              className="scrim"
              onClick={() => {
                L(false)
                R(false)
              }}
              aria-label="Seitenleiste schließen"
            />
          )}
          {!full && left && (
            <aside className="rail">
              <NavRail
                w={w}
                idx={idx}
                current={node?.path || ''}
                view={opt.view}
                switchView={show}
                nav={nav}
                folder={opt.folder}
                onFolder={(folder) => {
                  show('architecture')
                  setOptions({
                    folder: folder === opt.folder ? '' : folder,
                    detail: 'files',
                    isolates: true,
                  })
                  if (small) L(false)
                }}
              />
              <div className="railfoot">
                <button onClick={() => open('assistant')}>
                  <Bot />
                  KI-Assistent
                </button>
                <IconButton title="Bedienung" onClick={() => open('help')}>
                  <CircleHelp />
                </IconButton>
              </div>
              <div className="resize left" onPointerDown={(e) => drag('left', e)} />
            </aside>
          )}
          <div className="stage">
            {!full && (
              <div className="tabstrip">
                <IconButton
                  title="Projektleiste"
                  onClick={() => {
                    L(!left)
                    if (small) R(false)
                  }}
                >
                  <PanelLeft />
                </IconButton>
                <div className="tabs">
                  {tabs.map((t) => {
                    const C = t.view ? icons[t.view] : FileCode2
                    return (
                      <div key={t.id} className={'tab ' + (t.id === current ? 'active' : '')}>
                        <button title={t.path || t.name} onClick={() => setActive(t)}>
                          <C />
                          <span className="truncate">{t.name}</span>
                        </button>
                        {t.id !== first.id && (
                          <IconButton title="Tab schließen" onClick={() => drop(t)}>
                            <X />
                          </IconButton>
                        )}
                      </div>
                    )
                  })}
                  {pop('Neue Ansicht', <Plus />, viewActions)}
                </div>
                <IconButton
                  title="Inspektor"
                  onClick={() => {
                    R(!right)
                    if (small) L(false)
                  }}
                >
                  <PanelRight />
                </IconButton>
              </div>
            )}
            {codeMode && src ? (
              <>
                <div className="toolbar codebar">
                  <button className="tool" onClick={mapBack}>
                    <ArrowLeft />
                    Zur Karte
                  </button>
                  <span className="truncate">{src.path}</span>
                  <code>L{codeLine}</code>
                  <div className="spacer" />
                  {full && (
                    <IconButton title="Vollbild beenden" onClick={() => F(false)}>
                      <X />
                    </IconButton>
                  )}
                </div>
                <Suspense fallback={<div className="empty">Monaco wird geladen…</div>}>
                  <Editor source={src} line={active.line || 1} at={lineNumber} dark={dark} />
                </Suspense>
              </>
            ) : (
              <>
                <div className="toolbar">
                  <div className="crumbs">
                    <button
                      title="Projektprofil"
                      onClick={() => {
                        select([])
                        setEdge(null)
                        R(true)
                        F(false)
                      }}
                    >
                      <Box />
                      {w.name}
                    </button>
                    <ChevronRight />
                    {opt.folder ? (
                      <button className="tool" onClick={() => setOptions({ folder: '' })}>
                        {opt.folder}
                        <X />
                      </button>
                    ) : (
                      <span>{views[opt.view]}</span>
                    )}
                  </div>
                  <div className="spacer" />
                  {opt.view === 'architecture' &&
                    visual.groups.has('segment:0') &&
                    !visual.nodes.some((n) => n.kind === 'folder') &&
                    visual.groups.size > 1 && (
                      <button
                        className="tool"
                        title="Abschnitte anzeigen"
                        onClick={() => {
                          setOptions({ expanded: [], focus: '' })
                          select([w.sources[0].path])
                        }}
                      >
                        <ArrowLeft />
                        Abschnitte
                      </button>
                    )}
                  {opt.view === 'architecture' && (
                    <button
                      className="tool"
                      title="Detailebene"
                      onClick={(e) =>
                        pickMenu(e.currentTarget, [
                          {
                            label: 'Automatischer Zoom ' + (auto ? '✓' : ''),
                            run: () => setAuto(!auto),
                          },
                          ...Object.entries(details).map(([v, label]) => ({
                            label: label + (opt.detail === v ? ' ✓' : ''),
                            run: () => {
                              setOptions({ detail: v as Detail, expanded: [] })
                              setAuto(false)
                            },
                          })),
                        ])
                      }
                    >
                      <Layers3 />
                      {details[opt.detail]}
                      <ChevronDown />
                    </button>
                  )}
                  {opt.view === 'treemap' ? (
                    <button
                      className="tool"
                      onClick={() => setMetric(metric === 'loc' ? 'cost' : 'loc')}
                    >
                      <LayoutGrid />
                      {metric === 'loc' ? 'Zeilen' : 'Komplexität'}
                      <ArrowDownUp />
                    </button>
                  ) : (
                    <button
                      className="tool"
                      title="Layout"
                      onClick={(e) =>
                        pickMenu(
                          e.currentTarget,
                          Object.entries(layouts).map(([v, label]) => ({
                            label: label + (mode === v ? ' ✓' : ''),
                            run: () => setMode(v as Layout),
                          })),
                        )
                      }
                    >
                      <Network />
                      {layouts[mode]}
                      <ChevronDown />
                    </button>
                  )}
                  <span className="divider" />
                  <button
                    className={'tool filter ' + (filters ? 'accent' : '')}
                    aria-label="Filter"
                    onClick={() => open('filters')}
                  >
                    <SlidersHorizontal />
                    <span>Filter{filters ? ' · ' + filters : ''}</span>
                  </button>
                  {full && (
                    <IconButton title="Vollbild beenden" onClick={() => F(false)}>
                      <X />
                    </IconButton>
                  )}
                </div>
                <ArchitectureMap
                  data={visual}
                  options={opt}
                  mode={mode}
                  metric={metric}
                  nav={nav}
                  dark={dark}
                  selected={ids}
                  select={choose}
                  multi={(items) => {
                    select(items)
                    setEdge(null)
                    if (!items.length && small) R(false)
                  }}
                  toggle={toggle}
                  semantic={(detail) => setOptions({ detail, expanded: [] })}
                  auto={auto}
                  full={full}
                  maximize={() => F(!full)}
                  reset={reset}
                  center={center}
                  edgeInfo={(e) => {
                    if ('change' in e && e.change === 'removed') {
                      const past = old?.graph.items.find((n) => n.id === e.path)
                      if (past) code(past, e.line, true)
                      return
                    }
                    setEdge(e)
                    select([])
                    R(true)
                    F(false)
                  }}
                />
                {small && quick && node && ids.length === 1 && !right && !full && (
                  <div className="quick">
                    <button
                      className="truncate"
                      onClick={() => {
                        R(true)
                        setQuick(false)
                      }}
                    >
                      <FocusIcon n={node} />
                      <span className="truncate">{node.name}</span>
                      <ChevronRight />
                    </button>
                    {node.kind !== 'folder' && (
                      <IconButton
                        title="Code anzeigen"
                        onClick={() => {
                          setQuick(false)
                          code(node)
                        }}
                      >
                        <FileCode2 />
                      </IconButton>
                    )}
                    <IconButton
                      title="Auswahl schließen"
                      onClick={() => {
                        setQuick(false)
                        select([])
                      }}
                    >
                      <X />
                    </IconButton>
                  </div>
                )}
                <div className="legend">
                  {diff ? (
                    <>
                      <span>
                        <i style={{ background: 'var(--ok)' }} />
                        Hinzugefügt
                      </span>
                      <span>
                        <i style={{ background: 'var(--bad)' }} />
                        Entfernt
                      </span>
                      <span>
                        <i style={{ background: 'var(--warn)' }} />
                        Geändert
                      </span>
                    </>
                  ) : visual.edges.some((e) => e.confidence !== 'exact') ? (
                    <>
                      <span>
                        <i className="exact" />
                        Aufgelöst
                      </span>
                      <span>
                        <i className="likely" />
                        Wahrscheinlich
                      </span>
                      <span>
                        <i className="open" />
                        Offen
                      </span>
                    </>
                  ) : (
                    groups.slice(0, 6).map((k) => (
                      <span key={k}>
                        <i style={{ background: palette[k][dark ? 0 : 1] }} />
                        {palette[k][2]}
                      </span>
                    ))
                  )}
                  <div className="spacer" />
                  <code>
                    {visual.nodes.length} Knoten · {visual.edges.length} Kanten
                  </code>
                </div>
              </>
            )}
            {!full && (
              <div className={'bottom ' + (tab ? 'opened' : '')}>
                {tab && <div className="resize y" onPointerDown={(e) => drag('bottom', e)} />}
                <Bottom
                  renderMs={renderMs}
                  w={w}
                  old={old}
                  idx={idx}
                  nav={nav}
                  tab={tab}
                  change={(p) => {
                    B(p)
                    if (p === 'compare' && old) {
                      show('architecture')
                      setOptions({ detail: 'files', folder: '', expanded: [] })
                    }
                  }}
                  compareOpen={() => open('compare')}
                  oldCode={(n) => code(n, n.line, true)}
                />
              </div>
            )}
          </div>
          {!full && right && (
            <aside className="inspector">
              <div className="resize right" onPointerDown={(e) => drag('right', e)} />
              <Inspector
                w={w}
                idx={idx}
                ids={ids}
                data={visual}
                nav={nav}
                close={() => R(false)}
                view={opt.view}
                root={opt.impactRoot}
                toggle={toggle}
                edge={edge}
              />
            </aside>
          )}
        </main>
      ) : (
        <main className="loading">
          <img src="./atlas.svg" alt="Code Atlas" />
          <b>Code Atlas</b>
          {!progress && (
            <button className="secondary" onClick={() => void load(demo)}>
              Beispiel laden
            </button>
          )}
        </main>
      )}
      {w && !full && (
        <footer>
          <span>
            <CheckCircle2 className="ok" />
            {w === undefined ? '' : 'Analysiert'}
          </span>
          <span>{w.sources.length} Dateien</span>
          <span>{total.toLocaleString('de-DE')} Zeilen</span>
          <span>{w.graph.edges.length.toLocaleString('de-DE')} Beziehungen</span>
          <div className="spacer" />
          {w.ref ? (
            <span>
              <GitBranch />
              {w.ref}
            </span>
          ) : w.name === demo.name && w.sources.some((f) => f.code === demo.sources[0].code) ? (
            <button onClick={() => open('import')}>Beispielprojekt</button>
          ) : null}
          <span>
            <HardDrive />
            Lokal
          </span>
          <button aria-label="Arbeitsbereich speichern" title="Arbeitsbereich speichern" onClick={save}>
            <Save />
          </button>
        </footer>
      )}
      {menu && (
        <div
          className="popup"
          style={{
            left: Math.max(6, Math.min(innerWidth - 255, menu.x)),
            top: Math.max(
              6,
              Math.min(innerHeight - Math.min(430, menu.actions.length * 36 + 14) - 8, menu.y),
            ),
          }}
        >
          {menu.actions.map((a) => (
            <button
              key={a.label}
              onClick={() => {
                setMenu(null)
                a.run()
              }}
            >
              {a.label}
              {a.key && <kbd>{short(a.key)}</kbd>}
            </button>
          ))}
        </div>
      )}
      {(dialog === 'import' || dialog === 'compare') && (
        <ImportDialog
          close={close}
          compare={dialog === 'compare'}
          load={(o) => void load(o, dialog === 'compare')}
          openSaved={(p) => {
            if (dialog === 'compare') {
              show('architecture')
              setOptions({ detail: 'files', folder: '', expanded: [] })
              setOld(p)
              B('compare')
              setTabs((ts) => ts.filter((t) => !t.old))
              if (active.old) activate(first.id)
            } else {
              initialize(p)
              localStorage.setItem('last', p.key)
            }
            close()
          }}
        />
      )}
      {w && idx && visual && (
        <>
          {dialog === 'workspaces' && (
            <Workspaces
              close={close}
              w={w}
              open={(p) => {
                initialize(p)
                localStorage.setItem('last', p.key)
              }}
              save={save}
              demo={() => load(demo)}
            />
          )}
          {(dialog === 'search' || dialog === 'commands') && (
            <Find
              close={close}
              w={w}
              idx={idx}
              nav={nav}
              actions={commands}
              commands={dialog === 'commands'}
            />
          )}
          {dialog === 'filters' && <Filters close={close} opt={opt} apply={setOpt} />}
          {dialog === 'export' && <ExportDialog close={close} w={w} v={visual} />}
          {dialog === 'assistant' && <Assistant close={close} w={w} idx={idx} n={node} />}
          {dialog === 'help' && (
            <Modal close={close} title="Bedienung">
              <div className="dialogbody help">
                <p>
                  Ziehe die Karte oder einzelne Knoten. Zoome mit Mausrad oder zwei Fingern. Ein
                  Doppelklick öffnet Dateien in der Karte oder Symbole im Quellcode. Rechtsklick oder
                  langes Drücken öffnet das Kontextmenü.
                </p>
                <p>
                  Mit Strg oder Umschalt lassen sich mehrere Knoten auswählen. Mit dem Auswahlwerkzeug
                  kannst du ein Rechteck ziehen. Auf kleinen Bildschirmen öffnet der Schalter rechts oben
                  den Inspektor zur Auswahl.
                </p>
                <p>
                  Die Standardkarte zeigt verknüpfte Dateien. Unter „Filter“ lassen sich isolierte
                  Elemente einblenden. Eine durchgezogene Linie steht für einen statischen Beleg, Striche
                  für eine wahrscheinliche Zuordnung und Punkte für offene Ziele.
                </p>
                {commands
                  .filter((a) => a.key)
                  .map((a) => (
                    <div className="shortcut" key={a.label}>
                      {a.label}
                      <kbd>{short(a.key!)}</kbd>
                    </div>
                  ))}
                <div className="shortcut">
                  Projektleiste / Analysepanel<kbd>Strg+B / Strg+J</kbd>
                </div>
              </div>
            </Modal>
          )}
        </>
      )}
      {progress && (
        <Modal
          title="Projektanalyse"
          close={() => {
            abort.current?.abort()
            setProgress(null)
          }}
        >
          <div className="dialogbody">
            <b>{progress.stage}</b>
            <progress max="100" value={progress.value} />
            <small className="truncate">{progress.path}</small>
            <button
              className="secondary"
              onClick={() => {
                abort.current?.abort()
                setProgress(null)
              }}
            >
              Abbrechen
            </button>
          </div>
        </Modal>
      )}
      {error && (
        <Modal title="Vorgang fehlgeschlagen" close={() => setError('')}>
          <div className="dialogbody">
            <p>{error}</p>
            <button className="secondary" onClick={() => setError('')}>
              Schließen
            </button>
          </div>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {notice}
        </div>
      )}
    </div>
  )
}
