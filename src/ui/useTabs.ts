import { useRef, useState } from 'react'
import { initial, views, type Options, type View } from '../graph/project'
import type { Layout } from '../graph/layout'
import type { Edge } from '../analysis/model'
export type Tab = {
  id: string
  name: string
  view?: View
  path?: string
  line?: number
  old?: boolean
  root?: string
}
export const first: Tab = { id: 'architecture', name: views.architecture, view: 'architecture' }
type Frame = {
  opt: Options
  mode: Layout
  ids: string[]
  auto: boolean
  metric: 'loc' | 'cost'
  split: boolean
}
type Stack = { tab: Tab; frame: Frame }
export function useTabs() {
  const [opt, setOpt] = useState(initial),
    [auto, setAuto] = useState(true),
    [mode, setMode] = useState<Layout>('TB'),
    [metric, setMetric] = useState<'loc' | 'cost'>('loc')
  const [current, activate] = useState(first.id),
    [tabs, setTabs] = useState<Tab[]>([first])
  const [ids, select] = useState<string[]>([]),
    [center, setCenter] = useState(''),
    [edge, setEdge] = useState<Edge | null>(null),
    [codeLine, lineNumber] = useState(1),
    [split, setSplit] = useState(false)
  const frames = useRef(new Map<string, Frame>()),
    stack = useRef<Stack[]>([])
  const active = tabs.find((t) => t.id === current) ?? first
  const frame = { opt, mode, ids, auto, metric, split }
  const setOptions = (o: Partial<Options>) => setOpt((p) => ({ ...p, ...o }))
  function checkpoint() {
    stack.current.push({ tab: active, frame })
    if (stack.current.length > 80) stack.current.shift()
  }
  function apply(t: Tab, f: Frame) {
    activate(t.id)
    setOpt(f.opt)
    select(f.ids)
    setAuto(f.auto)
    setMode(f.mode)
    setMetric(f.metric)
    setSplit(f.split)
    setEdge(null)
    setCenter('')
  }
  function back() {
    const hit = stack.current.pop()
    if (!hit) return
    frames.current.set(current, frame)
    setTabs((ts) => (ts.find((t) => t.id === hit.tab.id) ? ts : [...ts, hit.tab]))
    apply(hit.tab, hit.frame)
  }
  function setActive(t: Tab) {
    if (t.id !== current) {
      checkpoint()
      frames.current.set(current, frame)
      const stored = frames.current.get(t.id)
      const fresh = {
        ...frame,
        auto: true,
        split: false,
        opt: {
          ...initial,
          view: t.view ?? opt.view,
          impactRoot: t.root || opt.impactRoot,
          focus: ids.at(-1) ?? '',
          manual: opt.manual,
        },
      }
      const target = stored ?? fresh
      apply(t, { ...target, opt: { ...target.opt, impactRoot: t.root || target.opt.impactRoot } })
    }
    if (t.path && !t.old) {
      select([t.path])
      setOptions({ focus: t.path })
    }
  }
  function addTab(t: Tab) {
    setTabs((ts) =>
      ts.some((x) => x.id === t.id) ? ts.map((x) => (x.id === t.id ? t : x)) : [...ts, t],
    )
    setActive(t)
    requestAnimationFrame(() =>
      document.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    )
  }
  function drop(t: Tab) {
    const list = tabs.filter((x) => x.id !== t.id)
    setTabs(list)
    if (current === t.id) setActive(list.at(-1) ?? first)
    frames.current.delete(t.id)
  }
  function resetTabs() {
    frames.current.clear()
    stack.current = []
    setTabs([first])
    activate(first.id)
    setSplit(false)
    setCenter('')
    setMetric('loc')
  }
  function serialize() {
    const store = new Map(frames.current)
    store.set(current, frame)
    return JSON.stringify(
      tabs
        .filter((t) => !t.old)
        .map((t) => ({ tab: t, frame: store.get(t.id) }))
        .filter((s) => s.frame),
    )
  }
  function restore(raw?: string) {
    if (!raw) return
    try {
      const states = JSON.parse(raw) as Stack[]
      if (!states.some((s) => s.tab.id === first.id)) return
      setTabs(states.map((s) => s.tab))
      frames.current = new Map(states.map((s) => [s.tab.id, s.frame]))
      apply(first, frames.current.get(first.id)!)
    } catch {
      /* legacy workspace */
    }
  }
  return {
    opt,
    setOpt,
    auto,
    setAuto,
    mode,
    setMode,
    metric,
    setMetric,
    current,
    activate,
    tabs,
    setTabs,
    ids,
    select,
    center,
    setCenter,
    edge,
    setEdge,
    codeLine,
    lineNumber,
    active,
    setOptions,
    setActive,
    addTab,
    drop,
    checkpoint,
    back,
    canBack: !!stack.current.length,
    split,
    setSplit,
    resetTabs,
    serialize,
    restore,
  }
}
