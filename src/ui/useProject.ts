import { useState, useRef, useEffect } from 'react'
import type { useTabs } from './useTabs'
import { first } from './useTabs'
import type { usePanels } from './usePanels'
import { initial, type Detail } from '../graph/project'
import type { Layout } from '../graph/layout'
import { demo } from '../demo'
import { analyze } from '../analysis/pipeline'
import { asInput } from '../storage/backup'
import { store, type Workspace } from '../storage/db'
import type { Request, Imported } from '../storage/import'
import type { Rule } from '../analysis/explorer'
export function useProject(
  tabs: ReturnType<typeof useTabs>,
  panels: ReturnType<typeof usePanels>,
  close: () => void,
  openMap: () => void,
) {
  const { B, setQuick, small, L, R } = panels
  const {
    opt,
    setOpt,
    mode,
    setMode,
    ids,
    select,
    setEdge,
    active,
    resetTabs,
    restore,
    setAuto,
    setOptions,
    serialize,
    setTabs,
    activate,
  } = tabs
  const selected = ids.at(-1) ?? ''
  const [w, setW] = useState<Workspace>(),
    [old, setOld] = useState<Workspace>()
  const [progress, setProgress] = useState<{ value: number; stage: string; path: string } | null>(null)
  const [renderMs, setRenderMs] = useState(0)
  const commitAt = useRef(0)
  const [error, setError] = useState(''),
    [notice, say] = useState('')
  const abort = useRef<AbortController | null>(null)
  const replacement = useRef<HTMLInputElement>(null)
  const replacePath = useRef('')
  const [autoSave, saveAuto] = useState(localStorage.getItem('autoSnapshot') === 'true')
  const [rules, setRules] = useState<Rule[]>([])
  function initialize(work: Workspace) {
    commitAt.current = performance.now()
    setQuick(false)
    setW(work)
    setOld(undefined)
    resetTabs()
    setRules(work.rules ?? [])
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
    restore(work.preferences?.tabs)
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
        openMap()
        setOptions({ detail: 'files', folder: '', expanded: [] })
        setOld(work)
        B('compare')
        setTabs((list) => list.filter((t) => !t.old))
        if (active.old) activate(first.id)
      } else {
        initialize(work)
        localStorage.removeItem('last')
        if (previous) {
          if (autoSave)
            void Promise.all([store.save({ ...previous, rules }), store.save(work)])
              .then(() => localStorage.setItem('last', work.key))
              .catch((e) => setError(String(e)))
          if (!work.sources.some((f) => f.path === replacePath.current))
            replacePath.current = work.sources[0].path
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
          if (alive) {
            if (p && !p.graph.projectId) void load(asInput(p))
            else if (p) initialize(p)
            else void load(demo)
          }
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
    let frame = requestAnimationFrame(function finish() {
      if (document.querySelector('[data-layout=pending]')) {
        frame = requestAnimationFrame(finish)
        return
      }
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
            reused: w.graph.reused ?? 0,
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
    const timer = setTimeout(() => say(''), 3500)
    return () => clearTimeout(timer)
  }, [notice])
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
      await load({ ...asInput(w), rules, sources }, false, w)
    } catch (e) {
      setError(String(e))
    }
  }
  const save = async () => {
    if (!w) return
    const work = {
      ...w,
      rules,
      preferences: { selected, mode, opt: JSON.stringify(opt), tabs: serialize() },
    }
    try {
      await store.save(work)
      localStorage.setItem('last', w.key)
      close()
      say('Arbeitsbereich lokal gespeichert.')
    } catch (e) {
      setError('Speichern fehlgeschlagen. ' + String(e))
    }
  }
  return {
    w,
    old,
    setOld,
    load,
    initialize,
    save,
    progress,
    renderMs,
    error,
    setError,
    notice,
    say,
    abort,
    setProgress,
    replacement,
    replacePath,
    updateFile,
    autoSave,
    saveAuto,
    rules,
    setRules,
  }
}
