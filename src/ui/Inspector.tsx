import { coverage } from './coverage'
import { useState, useMemo, type ReactNode } from 'react'
import {
  ChevronRight,
  ChevronDown,
  ArrowDownLeft,
  ArrowUpRight,
  CodeXml,
  ScanSearch,
  X,
  FolderOpen,
  Layers3,
  TriangleAlert,
  FolderTree,
  Info,
  Link2,
  GitCompareArrows,
  ChartNoAxesColumn,
  ChevronUp,
  CheckCircle2,
} from 'lucide-react'
import {
  dir,
  base,
  lang,
  relNames,
  kindNames,
  certNames,
  type Edge,
  type Index,
  type Item,
} from '../analysis/model'
import { impact, compare } from '../analysis/inspect'
import type { Workspace } from '../storage/db'
import type { View, Visual } from '../graph/project'
import { views } from '../graph/project'
import { IconButton, Glyph, Virtual, icons, type Nav } from './common'

export function NavRail({
  w,
  idx,
  current,
  view,
  switchView,
  nav,
  onFolder,
  folder,
}: {
  w: Workspace
  idx: Index
  current: string
  view: View
  switchView: (v: View) => void
  nav: Nav
  onFolder: (s: string) => void
  folder: string
}) {
  const [expanded, setExpanded] = useState(['', 'src', 'src/components', 'src/store'])
  const [show, setShow] = useState(true)
  const [tree, setTree] = useState(true)
  const rows = useMemo(() => {
    const all = new Map<string, Item | null>()
    for (const { path } of w.sources) {
      let d = dir(path)
      while (d) {
        all.set(d, null)
        d = dir(d)
      }
      all.set(path, idx.nodes.get(path)!)
    }
    const children = new Map<string, string[]>()
    for (const path of all.keys()) {
      const key = dir(path)
      if (!children.has(key)) children.set(key, [])
      children.get(key)!.push(path)
    }
    const out: { depth: number; path: string; file?: Item | null }[] = []
    function walk(root: string, depth: number) {
      const paths = children.get(root) ?? []
      paths.sort((a, b) => Number(!!all.get(a)) - Number(!!all.get(b)) || a.localeCompare(b))
      for (const path of paths) {
        const file = all.get(path)
        out.push({ depth, path, file })
        if (!file && expanded.includes(path)) walk(path, depth + 1)
      }
    }
    walk('', 0)
    return out
  }, [w, expanded, idx])
  const toggle = (s: string) =>
    setExpanded(expanded.includes(s) ? expanded.filter((x) => x !== s) : [...expanded, s])
  return (
    <>
      <div className="navscroll">
        <button className="sectionlabel" onClick={() => setShow(!show)}>
          {show ? <ChevronDown /> : <ChevronRight />}Analysen
        </button>
        {show && (
          <div className="navlist">
            {(Object.keys(views) as View[])
              .filter((v) => v !== 'impact')
              .map((v) => {
                const C = icons[v]
                return (
                  <button
                    key={v}
                    className={'navitem ' + (v === view ? 'active' : '')}
                    aria-current={v === view ? 'page' : undefined}
                    onClick={() => switchView(v)}
                  >
                    <C />
                    {views[v]}
                  </button>
                )
              })}
          </div>
        )}
      </div>
      <div className="treelabel">
        <button className="sectionlabel" onClick={() => setTree(!tree)}>
          {tree ? <ChevronDown /> : <ChevronRight />}Projektstruktur
        </button>
        <IconButton title="Ordner einklappen" onClick={() => setExpanded([])}>
          <FolderTree />
        </IconButton>
      </div>
      {tree && (
        <Virtual
          items={rows}
          className="tree"
          height={29}
          render={({ file, path, depth }) => {
            const open = expanded.includes(path)
            return (
              <div
                className={
                  'treerow ' + (file?.path === current || folder === path + '/' ? 'active' : '')
                }
                style={{ paddingLeft: depth * 14 + 10 }}
              >
                <button
                  title={path}
                  onClick={() => (file ? nav.pick(file) : toggle(path))}
                  onDoubleClick={() => (file ? nav.code(file) : onFolder(path + '/'))}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    file ? nav.context(file, e.clientX, e.clientY) : onFolder(path + '/')
                  }}
                >
                  {file ? (
                    <>
                      <span className="filepad" />
                      <Glyph n={file} size={15} />
                    </>
                  ) : (
                    <>
                      {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <FolderOpen size={15} className="folder" />
                    </>
                  )}
                  <span className="truncate">{base(path)}</span>
                </button>
                {!file && (
                  <IconButton title="Ordner filtern" onClick={() => onFolder(path + '/')}>
                    <ScanSearch size={14} />
                  </IconButton>
                )}
              </div>
            )
          }}
        />
      )}
    </>
  )
}

function Section({
  title,
  children,
  count,
  initial = true,
}: {
  title: string
  children: ReactNode
  count?: number
  initial?: boolean
}) {
  const [open, set] = useState(initial)
  return (
    <section className="isection">
      <button className="sectionlabel" onClick={() => set(!open)}>
        {open ? <ChevronDown /> : <ChevronRight />}
        {title}
        {count !== undefined && <span>{count}</span>}
      </button>
      {open && <div className="scontent">{children}</div>}
    </section>
  )
}
function Rows({ items, nav, select }: { items: Item[]; nav: Nav; select?: (n: Item) => void }) {
  const [max, set] = useState(7)
  return (
    <>
      {items.slice(0, max).map((n) => (
        <div key={n.id} className="refrow">
          <button
            title={n.path + ' · ' + kindNames[n.kind]}
            onClick={() => (select ? select(n) : nav.pick(n))}
          >
            <Glyph n={n} />
            <span className="truncate">{n.name}</span>
          </button>
          {n.kind !== 'folder' && (
            <button className="line" title="Zur Definition" onClick={() => nav.code(n)}>
              L{n.line}
            </button>
          )}
        </div>
      ))}
      {items.length > max && (
        <button className="link" onClick={() => set(max + 25)}>
          Weitere {Math.min(25, items.length - max)} anzeigen
        </button>
      )}
    </>
  )
}
function Dependencies({
  edges,
  incoming,
  idx,
  nav,
}: {
  edges: Edge[]
  incoming: boolean
  idx: Index
  nav: Nav
}) {
  const [max, set] = useState(5)
  const Icon = incoming ? ArrowDownLeft : ArrowUpRight
  return (
    <>
      {edges.slice(0, max).map((e, i) => {
        const n = idx.nodes.get(incoming ? e.from : e.to)!
        return (
          <div key={i} className="refrow">
            <button
              title={
                n.path +
                ' · ' +
                relNames[e.type] +
                ' · ' +
                certNames[e.confidence] +
                (e.label ? ' · ' + e.label : '')
              }
              onClick={() => nav.pick(n)}
            >
              <Icon className={incoming ? 'in' : 'out'} />
              <span className="truncate">{n.name}</span>
              {e.confidence !== 'exact' && <small>{certNames[e.confidence]}</small>}
            </button>
            <button
              className="line"
              title={e.path + ' öffnen'}
              onClick={() => nav.code(idx.nodes.get(e.path)!, e.line)}
            >
              L{e.line}
            </button>
          </div>
        )
      })}
      {edges.length > max && (
        <button className="link" onClick={() => set(max + 30)}>
          Alle Verwendungen ansehen ({edges.length})
        </button>
      )}
    </>
  )
}

export function Inspector({
  old,
  ruleIssues,
  review,
  explore,
  flow,
  w,
  idx,
  ids,
  data,
  nav,
  close,
  view,
  root,
  toggle,
  edge,
}: {
  w: Workspace
  idx: Index
  ids: string[]
  data: Visual
  nav: Nav
  close: () => void
  view: View
  root: string
  toggle: (n: Item) => void
  edge: Edge | null
  old?: Workspace
  ruleIssues: import('../analysis/model').Finding[]
  review: () => void
  explore: () => void
  flow: (d: 'origin' | 'usage') => void
}) {
  const [section, sectionTo] = useState('Übersicht')
  const selected = ids
    .map((id) => idx.nodes.get(id) ?? data.nodes.find((n) => n.id === id))
    .filter((n): n is Item => !!n)
  const n = selected.at(-1)
  const g = w.graph
  const hits = useMemo(
    () => (view === 'impact' ? [...impact(root, idx).values()] : []),
    [root, idx, view],
  )
  const file = n?.kind === 'file'
  const incoming = n ? (idx.incoming.get(n.id) ?? []) : []
  const outgoing = n ? (idx.outgoing.get(n.id) ?? []).filter((e) => e.type !== 'exports') : []
  const children = (n ? (idx.children.get(n.id) ?? []) : []).filter((c) => !c.name.startsWith('λ '))
  const issues = n
    ? [...ruleIssues, ...g.findings].filter(
        (f) => f.id === n.id || (file && idx.nodes.get(f.id)?.path === n.path),
      )
    : []
  const lines = n ? (w.sources.find((s) => s.path === n.path)?.code.split('\n') ?? []) : []
  const history = useMemo(
    () =>
      old && section === 'Verlauf' && n
        ? compare(old, w).filter(
            (c) =>
              c.after?.id === n.id ||
              c.before?.id === n.id ||
              (file && (c.after?.path === n.path || c.before?.path === n.path)),
          )
        : [],
    [old, w, n, section],
  )
  const isFlow = (e: Edge) =>
    ['reads', 'writes', 'data', 'returns', 'requests', 'query', 'mutates', 'callback'].includes(e.type)
  const start = Math.max(0, (n?.line ?? 1) - 1)
  const inCount = new Set(incoming.map((e) => e.from)).size,
    outCount = new Set(outgoing.map((e) => e.to)).size
  const project = (
    <>
      <div className="identity">
        <div className="name">
          <Layers3 />
          {w.name}
        </div>
        <p>
          {w.sources.length} Dateien · {g.items.length} Elemente
        </p>
      </div>
      <Section title="Projektprofil">
        <dl>
          {[
            ['Sprachen', g.info.languages],
            ['Frameworks', g.info.frameworks],
            ['Werkzeuge', g.info.tools],
            ['Paketmanager', g.info.managers],
          ].map(([label, values]) =>
            (values as string[]).length ? (
              <div key={String(label)}>
                <dt>{label}</dt>
                <dd>{(values as string[]).join(', ')}</dd>
              </div>
            ) : null,
          )}
          <div>
            <dt>Profil</dt>
            <dd>{w.graph.semantic ?? 'Standard'}</dd>
          </div>
          <div>
            <dt>Monorepo</dt>
            <dd>{g.info.mono ? 'Indizien erkannt' : 'Keine Indizien'}</dd>
          </div>
        </dl>
      </Section>
      <Section title="Einstiegspunkte" count={g.info.entries.length}>
        <Rows items={g.info.entries.map((id) => idx.nodes.get(id)!)} nav={nav} />
      </Section>
      <Section title="Konfiguration" count={g.info.configs.length}>
        <Rows items={g.info.configs.map((id) => idx.nodes.get(id)!)} nav={nav} />
      </Section>
    </>
  )
  return (
    <>
      <div className="inspectorbar">
        <span>Inspektor</span>
        <IconButton title="Inspektor schließen" onClick={close}>
          <X size={17} />
        </IconButton>
      </div>
      <div className="inspectbody" key={ids.join('|') + view + edge?.line}>
        {edge ? (
          <>
            <div className="identity">
              <div className="name">
                <Link2 />
                {relNames[edge.type]}
              </div>
              <p>
                {certNames[edge.confidence]}
                {edge.evidence &&
                  ' · ' +
                    {
                      syntax: 'Syntax',
                      lexical: 'Lexikalisch',
                      typescript: 'TypeScript',
                      resolver: 'Modulauflösung',
                      heuristic: 'Heuristik',
                      projection: 'Bündel',
                    }[edge.evidence]}{' '}
                {edge.label && ' · ' + edge.label}
              </p>
              {'count' in edge && Number(edge.count) > 1 && (
                <p>{String(edge.count)} zusammengefasste Beziehungen. Gezeigt wird der erste Beleg.</p>
              )}
              <button
                className="secondary"
                onClick={() => nav.code(idx.nodes.get(edge.path)!, edge.line)}
              >
                <CodeXml />
                {base(edge.path)} · L{edge.line}
              </button>
            </div>
            <Section title="Quelle">
              <Rows items={data.nodes.filter((n) => n.id === edge.from)} nav={nav} />
            </Section>
            <Section title="Ziel">
              <Rows items={data.nodes.filter((n) => n.id === edge.to)} nav={nav} />
            </Section>
          </>
        ) : !n ? (
          project
        ) : selected.length > 1 ? (
          <Section title="Ausgewählt" count={selected.length}>
            <Rows items={selected} nav={nav} />
          </Section>
        ) : n.kind === 'folder' ? (
          <>
            <div className="identity">
              <div className="name">
                <FolderOpen />
                {n.name}
              </div>
              <p>{n.path}</p>
              <button className="secondary" onClick={() => toggle(n)}>
                Modul öffnen
              </button>
            </div>
            <Section title={n.id.startsWith('segment:') ? 'Symbole' : 'Dateien'}>
              <Rows
                items={data.groups.get(n.id) || []}
                nav={nav}
                select={(m) => (m.kind === 'folder' ? toggle(m) : nav.pick(m))}
              />
            </Section>
          </>
        ) : (
          <>
            <div className="identity">
              <div className="name">
                <span className="symbolbox">
                  <Glyph n={n} size={21} />
                </span>
                <div>
                  <h2>{n.name}</h2>
                  <small>
                    {file ? lang(n.path) : kindNames[n.kind]}
                    {file
                      ? ' · ' + (n.coverage ? coverage[n.coverage] : 'Datei')
                      : n.exported
                        ? ' · Export'
                        : ''}
                  </small>
                </div>
              </div>
              <button className="path" onClick={() => nav.code(n)} title="Position im Quellcode">
                {n.path}
                {!file ? ' · L' + n.line + ':' + n.col : ''}
              </button>
              <div className="iactions">
                <button className="primary" onClick={() => nav.code(n)}>
                  <CodeXml />
                  Quellcode
                </button>
                <button
                  className="secondary"
                  title="Auswirkungen analysieren"
                  onClick={() => nav.impact(n)}
                >
                  <ScanSearch />
                  Impact
                </button>
              </div>
              {n.doc && <p>{n.doc}</p>}
              {n.meta && <p>{n.meta}</p>}

              {!!n.tags?.length && <p>{n.tags.join(' · ')}</p>}
              {n.typeInfo && <pre>{n.typeInfo}</pre>}
              {n.endpoint && (
                <>
                  <p>
                    {[
                      n.endpoint.application,
                      n.endpoint.router,
                      n.endpoint.host,
                      n.endpoint.method,
                      n.endpoint.version,
                      ...n.endpoint.parameters,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {!!n.endpoint.candidates?.length && (
                    <Section title="Mögliche Zuordnungen">
                      <Rows items={n.endpoint.candidates.map((id) => idx.nodes.get(id)!)} nav={nav} />
                    </Section>
                  )}
                </>
              )}
              {(n.params !== undefined || n.returns || n.shape) && (
                <div className="signature">
                  {n.params !== undefined ? n.name + '(' + n.params + ')' : ''}
                  {n.returns ? ' → ' + n.returns : ''}
                  {n.shape?.slice(0, 400)}
                </div>
              )}
            </div>
            <div className="inspecttabs">
              {['Übersicht', 'Bezüge', 'Daten', 'Verlauf'].map((label) => (
                <button key={label} aria-pressed={section === label} onClick={() => sectionTo(label)}>
                  {label}
                </button>
              ))}
            </div>
            {section === 'Bezüge' ? (
              <>
                <Section title="Definition">
                  <button className="path" onClick={() => nav.code(n)}>
                    {n.qualified || n.name} · L{n.line}
                  </button>
                  <button className="secondary" onClick={explore}>
                    Verbindung suchen
                  </button>
                </Section>
                <Section title="Referenzen" count={incoming.length}>
                  <Dependencies edges={incoming} idx={idx} incoming nav={nav} />
                </Section>
                <Section title="Abhängigkeiten" count={outgoing.length}>
                  <Dependencies edges={outgoing} idx={idx} incoming={false} nav={nav} />
                </Section>
              </>
            ) : section === 'Daten' ? (
              <>
                <Section title="Datenfluss">
                  <div className="iactions">
                    <button className="secondary" onClick={() => flow('origin')}>
                      Herkunft
                    </button>
                    <button className="secondary" onClick={() => flow('usage')}>
                      Weitergabe
                    </button>
                  </div>
                  <p>Statische Wertbezüge. Schreibzugriffe laufen in umgekehrter Richtung.</p>
                </Section>
                <Section title="Eingehend" count={incoming.filter(isFlow).length}>
                  <Dependencies edges={incoming.filter(isFlow)} idx={idx} incoming nav={nav} />
                </Section>
                <Section title="Ausgehend" count={outgoing.filter(isFlow).length}>
                  <Dependencies edges={outgoing.filter(isFlow)} idx={idx} incoming={false} nav={nav} />
                </Section>
              </>
            ) : section === 'Verlauf' ? (
              <Section title="Versionsvergleich">
                <button className="secondary" onClick={review}>
                  {old ? 'Bericht & Diff' : 'Snapshots öffnen'}
                </button>
                {old && (
                  <p>
                    Basis · {old.name} · {new Date(old.date).toLocaleString('de-DE')}
                  </p>
                )}
                {old && !history.length && <p>Keine strukturelle Änderung erkannt.</p>}
                {history.map((h, i) => (
                  <p key={i}>
                    {h.label} · {h.detail}
                  </p>
                ))}
              </Section>
            ) : (
              <>
                {view === 'impact' && (
                  <Section title="Betroffene Elemente" count={hits.length}>
                    {(['Direkt', 'Indirekt', 'Möglich'] as const).map((name, i) => {
                      const group = hits.filter((h) =>
                        i === 2 ? h.possible : !h.possible && (i === 0 ? h.depth === 1 : h.depth > 1),
                      )
                      return group.length ? (
                        <div key={i}>
                          <div className="subtitle">
                            {name} · {group.length}
                          </div>
                          <Rows items={group.map((h) => idx.nodes.get(h.id)!)} nav={nav} />
                        </div>
                      ) : null
                    })}
                    {!hits.length && <p>Keine eingehenden Abhängigkeiten ermittelt.</p>}
                  </Section>
                )}
                <Section title="Metriken">
                  <div className="metrics">
                    {[
                      [n.end - n.line + 1, 'Zeilen'],
                      [n.cost, 'Komplexität'],
                      [inCount, 'Fan-in'],
                      [outCount, 'Fan-out'],
                    ].map(([value, label]) => (
                      <div
                        key={label}
                        title={
                          label === 'Komplexität'
                            ? 'Summe der zyklomatischen Komplexität erkannter Funktionen'
                            : String(label)
                        }
                      >
                        <b>{value}</b>
                        <small>{label}</small>
                      </div>
                    ))}
                  </div>
                </Section>
                {children.length > 0 && (
                  <Section title={file ? 'Symbole' : 'Enthält'} count={children.length}>
                    <Rows items={children} nav={nav} />
                  </Section>
                )}
                {n.parent && (
                  <Section title="Zugehörigkeit">
                    <Rows items={[idx.nodes.get(n.parent)!]} nav={nav} />
                  </Section>
                )}
                {incoming.length > 0 && (
                  <Section title="Eingehend" count={incoming.length}>
                    <Dependencies edges={incoming} idx={idx} incoming nav={nav} />
                  </Section>
                )}
                {outgoing.length > 0 && (
                  <Section title="Ausgehend" count={outgoing.length}>
                    <Dependencies edges={outgoing} idx={idx} incoming={false} nav={nav} />
                  </Section>
                )}
                {issues.length > 0 && (
                  <Section title="Hinweise" count={issues.length}>
                    {issues.slice(0, 12).map((f, i) => (
                      <button
                        className="issue"
                        title={f.detail}
                        onClick={() => nav.code(idx.nodes.get(f.id)!, f.line)}
                        key={i}
                      >
                        <TriangleAlert />
                        {f.title} · L{f.line}
                      </button>
                    ))}
                  </Section>
                )}
                <Section title="Codevorschau">
                  <button className="snippet" onClick={() => nav.code(n)}>
                    {lines.slice(start, Math.min(n.end, start + 7)).map((l, i) => (
                      <span key={i}>
                        <i>{i + start + 1}</i>
                        {l || ' '}
                      </span>
                    ))}
                  </button>
                </Section>
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}
export const panels = {
  findings: 'Hinweise',
  stats: 'Metriken',
  edges: 'Beziehungen',
  compare: 'Vergleich',
}
export type Panel = keyof typeof panels
export function Bottom({
  renderMs,
  w,
  old,
  idx,
  nav,
  tab,
  change,
  compareOpen,
  oldCode,
}: {
  renderMs: number
  w: Workspace
  old?: Workspace
  idx: Index
  nav: Nav
  tab: Panel | null
  change: (k: Panel | null) => void
  compareOpen: () => void
  oldCode: (n: Item) => void
}) {
  const g = w.graph
  const changes = useMemo(() => (tab === 'compare' && old ? compare(old, w) : []), [tab, old, w])
  const labels = { added: 'Hinzugefügt', removed: 'Entfernt', changed: 'Geändert', moved: 'Verschoben?' }
  return (
    <>
      <div className="paneltabs">
        {(Object.keys(panels) as Panel[]).map((k, i) => {
          const C = [TriangleAlert, ChartNoAxesColumn, Link2, GitCompareArrows][i]
          return (
            <button
              key={k}
              className={tab === k ? 'active' : ''}
              onClick={() => change(tab === k ? null : k)}
            >
              <C />
              {panels[k]}
              {k === 'findings' && <span>{g.findings.length}</span>}
            </button>
          )
        })}
        <div className="spacer" />
        <IconButton
          title={tab ? 'Panel schließen' : 'Panel öffnen'}
          onClick={() => change(tab ? null : 'findings')}
        >
          {tab ? <ChevronDown /> : <ChevronUp />}
        </IconButton>
      </div>
      {tab === 'findings' &&
        (g.findings.length ? (
          <Virtual
            height={40}
            items={g.findings}
            render={(f) => {
              const n = idx.nodes.get(f.id)!
              return (
                <button
                  className={'finding ' + f.level}
                  onClick={() => nav.code(n, f.line)}
                  title={f.detail}
                >
                  {f.level === 'info' ? <Info /> : <TriangleAlert />}
                  <b>{f.title}</b>
                  <span className="truncate">{f.detail}</span>
                  <code>
                    {base(n.path)}:{f.line}
                  </code>
                </button>
              )
            }}
          />
        ) : (
          <div className="empty">
            <CheckCircle2 />
            Keine strukturellen Hinweise erkannt.
          </div>
        ))}
      {tab === 'stats' && (
        <div className="statspanel">
          <p>
            {g.info.languages.join(' · ')} · {g.info.frameworks.join(' · ')} {g.info.tools.join(' · ')}{' '}
            {g.info.managers.join(' · ')}
          </p>
          <p>
            {w.elapsed} ms Analyse inkl. Import · {renderMs} ms Darstellung · {w.cached} Cache-Treffer ·{' '}
            {w.graph.reused ?? 0} wiederverwendete Verknüpfungen · {w.incremental ?? 0} Teilanalysen ·{' '}
            {w.skipped || 0} übersprungen · {g.info.mono ? 'Monorepo-Indizien' : 'Kein Monorepo erkannt'}
          </p>
          <Virtual
            height={32}
            items={w.sources}
            render={(s) => {
              const file = idx.nodes.get(s.path)!
              const incoming = new Set(
                  (idx.incoming.get(file.id) ?? [])
                    .filter((e) => e.type === 'imports')
                    .map((e) => e.from),
                ).size,
                outgoing = new Set(
                  (idx.outgoing.get(file.id) ?? []).filter((e) => e.type === 'imports').map((e) => e.to),
                ).size
              return (
                <button className="finding" onClick={() => nav.pick(file)}>
                  <Glyph n={file} />
                  <span className="truncate">{s.path}</span>
                  <code>
                    {file.end} Z. · CC {file.cost} · Tiefe {s.path.split('/').length - 1} · In {incoming}{' '}
                    · Out {outgoing} · Kopplung {incoming + outgoing}
                  </code>
                </button>
              )
            }}
          />
        </div>
      )}
      {tab === 'edges' && (
        <Virtual
          height={34}
          items={g.edges}
          render={(e) => (
            <button
              className="finding"
              onClick={() => nav.code(idx.nodes.get(e.path)!, e.line)}
              title={e.path + ' L' + e.line}
            >
              <span className="truncate">
                {idx.nodes.get(e.from)?.name} → {idx.nodes.get(e.to)?.name}
              </span>
              <b>{relNames[e.type]}</b>
              <span>{certNames[e.confidence]}</span>
              <code>L{e.line}</code>
            </button>
          )}
        />
      )}
      {tab === 'compare' && (
        <>
          <div className="comparebar">
            <button className="secondary" onClick={compareOpen}>
              <GitCompareArrows />
              Basisversion wählen
            </button>
            {old && (
              <span className="truncate">
                {old.name} → {w.name} · {changes.length} Änderungen
              </span>
            )}
          </div>
          {old && (
            <Virtual
              height={36}
              items={changes}
              render={(c) => (
                <button
                  className={'finding ' + c.status}
                  title={c.detail}
                  onClick={() => (c.after ? nav.code(c.after) : oldCode(c.before!))}
                >
                  <b>{labels[c.status]}</b>
                  <span>{c.label}</span>
                  <span className="truncate">{c.detail}</span>
                </button>
              )}
            />
          )}
        </>
      )}
    </>
  )
}
