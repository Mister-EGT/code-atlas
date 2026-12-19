import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  Waypoints,
  Columns2,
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

import { levels as details } from './graph/clusters'
import { useTabs, first } from './ui/useTabs'
import { query, check } from './analysis/explorer'
import { demo } from './demo'
import { usePanels } from './ui/usePanels'
import { useProject } from './ui/useProject'

import { useNavigation } from './ui/useNavigation'
import { indexGraph, kindNames, type Kind } from './analysis/model'
import { views, project, diffGraph, initial, type Detail } from './graph/project'
import { layouts, type Layout } from './graph/layout'
import ArchitectureMap from './ui/Map'
import { Modal, Glyph as FocusIcon, IconButton, icons, palette, category } from './ui/common'
import { Inspector, NavRail, Bottom } from './ui/Inspector'
import type { Dialog, Action } from './ui/Dialogs'
import { DialogHost } from './ui/DialogHost'
import { actions } from './ui/actions'
const Editor = lazy(() => import('./ui/Code'))
type Menu = { x: number; y: number; actions: Action[] }
const short = (v: string) => v.replaceAll('Ctrl', 'Strg')
export default function App() {
  const [floating, float] = useState(false)
  const [dark, setDark] = useState(() => localStorage.getItem('theme') !== 'light')
  const [dialog, open] = useState<Dialog | null>(null),
    [menu, setMenu] = useState<Menu | null>(null)
  const panels = usePanels()
  const { quick, setQuick, small, left, L, right, R, full, F, tab, B, widths, drag } = panels
  const tabsState = useTabs()
  const {
    opt,
    setOpt,
    auto,
    setAuto,
    mode,
    setMode,
    metric,
    setMetric,
    current,
    tabs,
    ids,
    select,
    center,
    edge,
    setEdge,
    codeLine,
    lineNumber,
    active,
    setOptions,
    setActive,
    drop,
    checkpoint,
    back,
    canBack,
    split,
    setSplit,
  } = tabsState
  const close = () => open(null)
  const projectState = useProject(tabsState, panels, close, () => show('architecture'))
  const {
    w,
    old,
    load,
    save,
    progress,
    renderMs,
    error,
    setError,
    notice,
    abort,
    setProgress,
    replacement,
    updateFile,
    rules,
  } = projectState

  const codeMode = !!active.path
  const idx = useMemo(() => (w ? indexGraph(w.graph) : null), [w])
  const issues = useMemo(() => (w && idx ? check(w.graph, idx, rules) : []), [w, idx, rules])
  const violations = useMemo(
    () => new Set(issues.flatMap((f) => [f.id, idx?.nodes.get(f.id)?.path ?? ''])),
    [issues, idx],
  )
  const diff =
    !opt.subset && !!old && tab === 'compare' && opt.view === 'architecture' && opt.detail === 'files'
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
  const snippet = w?.sources.find((s) => s.path === node?.path)
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('theme', dark ? 'dark' : 'light')
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', dark ? '#15171d' : '#ffffff')
  }, [dark])
  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.popup')) setMenu(null)
    }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [menu])
  const navigation = useNavigation(tabsState, panels, projectState, visual, idx, open, setMenu)
  const { show, code, choose, toggle, nav, reset, subset, pick } = navigation
  const { tools, commands } = actions({
    tabs: tabsState,
    panel: panels,
    project: projectState,
    navigation,
    idx,
    visual,
    issues,
    open,
    floating,
    float,
    dark,
    setDark,
  })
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
                {canBack && (
                  <IconButton title="Navigation zurück" onClick={back}>
                    <ArrowLeft />
                  </IconButton>
                )}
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
                {old && (
                  <button className="tool diffbtn" onClick={() => open('report')}>
                    Diff
                  </button>
                )}
                {!codeMode && (
                  <IconButton
                    title="Geteilte Ansicht"
                    aria-pressed={split}
                    onClick={() => setSplit(!split)}
                  >
                    <Columns2 />
                  </IconButton>
                )}
                <button
                  title="Analysewerkzeuge"
                  aria-label="Analysewerkzeuge"
                  className="tool explorer"
                  onClick={(e) => pickMenu(e.currentTarget, tools)}
                >
                  <Waypoints />
                  <span>Werkzeuge</span>
                  <ChevronDown />
                </button>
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
                  {diff && (
                    <select
                      aria-label="Vergleichsebene"
                      className="difflevel"
                      value={opt.diffKind ?? 'file'}
                      onChange={(e) => {
                        checkpoint()
                        select([])
                        setEdge(null)
                        setOptions({ diffKind: e.target.value as Kind | 'all', drill: undefined })
                      }}
                    >
                      <option value="file">Dateivergleich</option>
                      <option value="all">Alle Änderungen</option>
                      {Object.entries(kindNames)
                        .filter(([k]) =>
                          [
                            'class',
                            'function',
                            'component',
                            'method',
                            'api',
                            'variable',
                            'table',
                            'interface',
                            'package',
                            'selector',
                          ].includes(k),
                        )
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  )}
                  {(opt.drill || opt.subset) && (
                    <button
                      className="tool"
                      onClick={() => {
                        checkpoint()
                        setOpt({ ...initial, isolates: true })
                      }}
                    >
                      <ArrowLeft />
                      Gesamtkarte
                    </button>
                  )}
                  {opt.view === 'architecture' && !diff && !opt.subset && !opt.drill && (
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
                              checkpoint()
                              setOptions({ detail: v as Detail, expanded: [], drill: undefined })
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
                <div className={'mapsplit' + (split ? ' splitview' : '')}>
                  <ArchitectureMap
                    key={w.key + current}
                    storageKey={'map:1.1:' + w.name + ':' + current}
                    violations={violations}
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
                    semantic={(detail, focus) => {
                      checkpoint()
                      setOptions({ detail, focus: focus ?? opt.focus, expanded: [] })
                    }}
                    auto={auto && !diff}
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
                  {split && (
                    <>
                      <div
                        className="splitresize"
                        role="separator"
                        aria-label="Teilung anpassen"
                        onPointerDown={(e) => {
                          const el = e.currentTarget,
                            wrap = el.parentElement!
                          el.setPointerCapture(e.pointerId)
                          const r = wrap.getBoundingClientRect()
                          const vertical = innerWidth <= 760
                          el.onpointermove = (p) => {
                            const v = vertical
                              ? (r.bottom - p.clientY) / r.height
                              : (r.right - p.clientX) / r.width
                            wrap.style.setProperty('--share', Math.max(20, Math.min(80, v * 100)) + '%')
                          }
                          el.onlostpointercapture = () => {
                            el.onpointermove = null
                          }
                        }}
                      />
                      <div className="codepane">
                        <div className="splithead">
                          <span className="truncate">{snippet?.path ?? 'Element auswählen'}</span>
                          <IconButton title="Teilung schließen" onClick={() => setSplit(false)}>
                            <X />
                          </IconButton>
                        </div>
                        {snippet && node && (
                          <Suspense fallback={<p>Monaco lädt…</p>}>
                            <Editor source={snippet} line={node.line} at={lineNumber} dark={dark} />
                          </Suspense>
                        )}
                      </div>
                    </>
                  )}
                </div>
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
                    {visual.nodes.some((n) => n.id.startsWith('cluster:')) ? 'Gruppiert · ' : ''}
                    {visual.nodes.length} Knoten · {visual.edges.length} Kanten
                  </code>
                </div>
              </>
            )}
            {!full && (
              <div
                key={floating && tab ? 'floating' : 'docked'}
                className={'bottom ' + (tab ? 'opened' : '') + (floating && tab ? ' floating' : '')}
              >
                {floating && tab && (
                  <div
                    className="grip"
                    onPointerDown={(e) => {
                      const grip = e.currentTarget
                      if ((e.target as Element).closest('button')) return
                      grip.setPointerCapture(e.pointerId)
                      const panel = grip.parentElement!,
                        r = panel.getBoundingClientRect(),
                        x = e.clientX - r.left,
                        y = e.clientY - r.top
                      grip.onpointermove = (p) => {
                        panel.style.left =
                          Math.max(0, Math.min(innerWidth - r.width, p.clientX - x)) + 'px'
                        panel.style.top = Math.max(0, Math.min(innerHeight - 48, p.clientY - y)) + 'px'
                      }
                      grip.onlostpointercapture = () => {
                        grip.onpointermove = null
                      }
                    }}
                  >
                    <span>Analysepanel</span>
                    <button onClick={() => float(false)}>Andocken</button>
                  </div>
                )}
                {tab && !floating && (
                  <div className="resize y" onPointerDown={(e) => drag('bottom', e)} />
                )}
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
                old={old}
                ruleIssues={issues}
                review={() => open(old ? 'report' : 'projects')}
                explore={() => open('paths')}
                flow={(direction) => {
                  if (!node || !idx) return
                  const result = query(w.graph, idx, direction, node.id, 0)
                  subset(
                    direction === 'origin' ? 'Herkunft' : 'Weitergabe',
                    result.nodes.map((m) => m.id),
                    result.edges,
                  )
                }}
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
      {dialog && (
        <DialogHost
          dialog={dialog}
          open={open}
          panel={panels}
          project={projectState}
          tabs={tabsState}
          idx={idx}
          visual={visual}
          commands={commands}
          navigation={navigation}
          issues={issues}
          dark={dark}
        />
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
