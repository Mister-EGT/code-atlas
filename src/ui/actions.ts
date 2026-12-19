import type { Session } from './DialogHost'
import type { Action } from './Dialogs'
import { views, type View } from '../graph/project'
export function actions({
  tabs,
  panel,
  project,
  navigation,
  idx,
  visual,
  issues,
  open,
  floating,
  float,
  dark,
  setDark,
}: Session & { floating: boolean; float: (v: boolean) => void; setDark: (v: boolean) => void }) {
  const { w, old, save } = project
  const { ids, opt, mode, setMode, setAuto, auto, addTab, setOpt, active, setOptions, select, setEdge } =
    tabs
  const { R, F, full, tab, B } = panel
  const { subset, show, reset } = navigation
  const codeMode = !!active.path
  const tools: Action[] = [
    { label: 'Relationship Explorer', run: () => open('paths') },
    { label: 'Graphabfrage', run: () => open('query') },
    { label: 'Kontrollfluss', run: () => open('control') },
    {
      label: 'Architekturregeln' + (issues.length ? ' · ' + issues.length : ''),
      run: () => open('rules'),
    },
    { label: 'Projekte und Snapshots', run: () => open('projects') },
    { label: 'Änderungsbericht & Code-Diff', run: () => open(old ? 'report' : 'compare') },
    { label: 'Agent Handoff', run: () => open('handoff') },
    {
      label: floating ? 'Analysepanel andocken' : 'Analysepanel ablösen',
      run: () => {
        float(!floating)
        if (!tab) B('findings')
      },
    },
    {
      label: 'Ansicht duplizieren',
      run: () => {
        addTab({ id: 'copy:' + Date.now(), view: opt.view, name: active.name + ' · Kopie' })
        setOpt({ ...opt })
        setAuto(auto)
        setMode(mode)
      },
    },
    {
      label: opt.compact ? 'Ausführliche Knoten' : 'Kompakte Knoten',
      run: () => setOptions({ compact: !opt.compact }),
    },
    ...(ids.length > 0 && ids.every((id) => idx?.nodes.has(id))
      ? [{ label: 'Auswahl isolieren', run: () => subset('Auswahl', ids) }]
      : []),
    ...(ids.length > 1 &&
    w?.sources.length === 1 &&
    ids.every((id) => {
      const n = idx?.nodes.get(id)
      return n?.parent && n.kind !== 'parameter'
    }) &&
    opt.view === 'architecture' &&
    !opt.subset
      ? [
          {
            label: 'Auswahl gruppieren',
            run: () => {
              const name = prompt('Modulname')?.trim()
              if (name)
                setOptions({
                  manual: { ...opt.manual, [name]: ids },
                  drill: undefined,
                  expanded: [],
                  focus: '',
                  detail: 'symbols',
                })
            },
          },
        ]
      : []),
    ...Object.keys(opt.manual ?? {}).map((label) => ({
      label: 'Gruppe auflösen · ' + label,
      run: () => {
        const manual = { ...opt.manual }
        delete manual[label]
        setOptions({ manual, drill: undefined, focus: '', expanded: [] })
      },
    })),
    {
      label: 'Teilgraph als Tab sichern',
      run: () => {
        const name = prompt('Name des Teilgraphen')?.trim()
        if (!name || !visual) return
        const flatten = (id: string): string[] =>
          visual.groups.has(id) ? visual.groups.get(id)!.flatMap((n) => flatten(n.id)) : [id]
        subset(
          name,
          visual.nodes.flatMap((n) => flatten(n.id)),
        )
      },
    },
    { label: 'Arbeitsbereich mit Tabs speichern', run: save },
  ]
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
    ...tools,
    { label: 'Bedienung und Tastatur', key: '?', run: () => open('help') },
  ]
  return { tools, commands }
}
