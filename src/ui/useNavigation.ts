import type { useTabs } from './useTabs'
import type { useProject } from './useProject'
import type { usePanels } from './usePanels'
import { base, type Item, type Index, type Edge } from '../analysis/model'
import { initial, views, type Visual, type View } from '../graph/project'
import type { Action, Dialog } from './Dialogs'
import type { Nav } from './common'
export function useNavigation(
  state: ReturnType<typeof useTabs>,
  panels: ReturnType<typeof usePanels>,
  project: ReturnType<typeof useProject>,
  visual: Visual | null,
  idx: Index | null,
  open: (d: Dialog | null) => void,
  setMenu: (m: { x: number; y: number; actions: Action[] }) => void,
) {
  const { w, replacement, replacePath, say, setError } = project
  const { L, R, B, small, setQuick, full, F } = panels
  const {
    ids,
    opt,
    addTab,
    active,
    select,
    setEdge,
    setOpt,
    setOptions,
    setCenter,
    lineNumber,
    checkpoint,
    setMode,
    setAuto,
  } = state
  const codeMode = !!active.path,
    selected = ids.at(-1) ?? ''
  const close = () => open(null)
  function subset(name: string, items: string[], trace?: Edge[]) {
    if (!items.length) return
    const id = 'focus:' + Date.now()
    addTab({ id, view: 'architecture', name })
    setOpt({ ...initial, isolates: true, subset: items, trace, focus: items[0] })
    select([items[0]])
    setAuto(false)
    B(null)
    close()
    if (small) {
      L(false)
      R(false)
    }
  }
  function neighbours(n: Item) {
    if (!idx) return
    const ids = new Set([...(opt.subset ?? []), n.id])
    for (const e of [...(idx.incoming.get(n.id) ?? []), ...(idx.outgoing.get(n.id) ?? [])]) {
      ids.add(e.from)
      ids.add(e.to)
    }
    subset('Umfeld · ' + n.name, [...ids])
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
    if (n.kind !== 'folder' && visual?.changes?.get(n.id) === 'removed') {
      code(n, n.line, true)
      return
    }
    setEdge(null)
    select((prev) =>
      add ? (prev.includes(n.id) ? prev.filter((i) => i !== n.id) : [...prev, n.id]) : [n.id],
    )
    if (opt.focus !== n.id && !n.id.startsWith('cluster:') && !opt.drill) setOptions({ focus: n.id })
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
          drill: undefined,
          subset: undefined,
          trace: undefined,
          detail: n.kind === 'file' ? 'files' : 'symbols',
          isolates: true,
          expanded: n.kind === 'file' ? [] : [n.path],
          folder: '',
          hidden: [],
          relations: [],
          cert: [],
        })
    }
    setOptions({ reveal: n.id, drill: undefined, focus: n.id })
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
    if (n.kind !== 'folder' && visual?.changes?.get(n.id) === 'removed') {
      code(n, n.line, true)
      return
    }
    checkpoint()
    if (n.id.startsWith('cluster:')) {
      setOptions({ drill: visual?.groups.get(n.id)?.map((m) => m.id) })
      select([])
      if (small) R(false)
      return
    }
    if (n.id.startsWith('segment:')) {
      setOptions({ drill: undefined, expanded: [n.id], focus: '' })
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
        drill: undefined,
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
  const nav: Nav = {
    pick,
    code,
    impact,
    context: (n, x, y) => {
      if (n.kind !== 'folder' && visual?.changes?.get(n.id) === 'removed') {
        setMenu({ x, y, actions: [{ label: 'Basisversion öffnen', run: () => code(n, n.line, true) }] })
        return
      }
      const actions: Action[] =
        n.kind === 'folder'
          ? [
              { label: 'Modul öffnen', run: () => toggle(n) },
              {
                label: 'Modul isolieren',
                run: () => {
                  if (n.id.startsWith('cluster:')) toggle(n)
                  else subset(n.name, visual?.groups.get(n.id)?.map((m) => m.id) ?? [])
                },
              },
            ]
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
              { label: 'Nachbarschaft erweitern', run: () => neighbours(n) },
              {
                label: 'Verbindung suchen',
                run: () => {
                  select([n.id])
                  open('paths')
                },
              },
              {
                label: opt.pinned?.includes(n.id) ? 'Fixierung lösen' : 'Knoten fixieren',
                run: () =>
                  setOptions({
                    pinned: opt.pinned?.includes(n.id)
                      ? opt.pinned.filter((i) => i !== n.id)
                      : [...(opt.pinned ?? []), n.id],
                  }),
              },
              { label: 'Knoten zentrieren', run: () => setCenter(n.id + '\0' + performance.now()) },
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
  return { show, code, choose, toggle, nav, reset, subset, pick, impact }
}
