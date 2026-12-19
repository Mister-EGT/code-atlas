import { useLayoutEffect, useState, useRef, useMemo, type PointerEvent as Ptr } from 'react'
import {
  Scan,
  Plus,
  Minus,
  Map as MapIcon,
  Layers3,
  Maximize2,
  Minimize2,
  CheckSquare2,
} from 'lucide-react'
import { kindNames, relNames, certNames, dir, base, type Item, type Edge } from '../analysis/model'
import { levels } from '../graph/clusters'
import { useDrawing, spatial } from '../graph/useDrawing'
import { connector, type Point, type Layout, type Box } from '../graph/layout'
import { type Visual, type Options, type Detail } from '../graph/project'
import { IconButton, category, palette, kindIcons, type Nav } from './common'
type Camera = { x: number; y: number; k: number }
type Props = {
  storageKey: string
  violations?: Set<string>
  data: Visual
  options: Options
  mode: Layout
  metric: 'loc' | 'cost'
  nav: Nav
  dark: boolean
  selected: string[]
  select: (n: Item, add: boolean) => void
  multi: (ids: string[]) => void
  toggle: (n: Item) => void
  semantic: (level: Detail, focus?: string) => void
  auto: boolean
  full: boolean
  maximize: () => void
  reset: () => void
  center: string
  edgeInfo: (e: Edge) => void
}
function cut(name: string, max = 19) {
  if (max <= 2) return ''
  if (name.length <= max) return name
  return name.slice(0, max - 5) + '…' + name.slice(-4)
}
function dist(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export default function ArchitectureMap({
  storageKey,
  violations,
  data,
  options,
  mode,
  metric,
  nav,
  dark,
  selected,
  select,
  multi,
  toggle,
  semantic,
  auto,
  full,
  maximize,
  reset,
  center,
  edgeInfo,
}: Props) {
  const tree = options.view === 'treemap'
  const phone = innerWidth <= 540
  const { drawing, pending } = useDrawing(data, mode, tree ? metric : '', phone || !!options.compact)
  const key =
    options.view +
    mode +
    metric +
    drawing.boxes.map((n) => n.item.id).join('|') +
    drawing.width +
    ',' +
    drawing.height
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 650 })
  const [cam, change] = useState<Camera>({ x: 0, y: 0, k: 1 })
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? '{}') as {
        cam?: Camera
        moves?: Record<string, Point>
        key?: string
      }
    } catch {
      return {}
    }
  }, [storageKey])
  const [moves, move] = useState<Record<string, Point>>(saved.moves ?? {})
  const ready = useRef(false),
    anchor = useRef<{ id: string; path: string; x: number; y: number; k: number } | null>(null)
  const levelFit = useRef(0)
  const latest = useRef({ key, cam, moves })
  if (!pending) latest.current = { key, cam, moves }
  useLayoutEffect(() => {
    const save = () => {
      try {
        if (ready.current) localStorage.setItem(storageKey, JSON.stringify(latest.current))
      } catch {
        /* storage quota */
      }
    }
    const id = setTimeout(save, 190)
    return () => clearTimeout(id)
  }, [key, cam, moves, pending])
  useLayoutEffect(
    () => () => {
      try {
        if (ready.current) localStorage.setItem(storageKey, JSON.stringify(latest.current))
      } catch {
        /* storage quota */
      }
    },
    [storageKey],
  )
  useLayoutEffect(() => {
    if (pending) return
    const pinned = drawing.boxes.filter(
      (b) => options.pinned?.includes(b.item.id) && !Object.hasOwn(moves, b.item.id),
    )
    if (pinned.length)
      move((prev) => ({
        ...prev,
        ...Object.fromEntries(pinned.map((b) => [b.item.id, { x: b.x, y: b.y }])),
      }))
  }, [options.pinned, key, pending])
  const [mini, setMini] = useState(() => innerWidth > 700)
  const [add, setAdd] = useState(false)
  const [hover, setHover] = useState('')
  const [marquee, setMarquee] = useState<Point[] | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const last = useRef({ t: 0, id: '' })
  const gesture = useRef<
    | {
        start: Point
        cam: Camera
        node?: Box
        group?: Box[]
        edge?: Edge
        moved: boolean
        multi: boolean
        pinch?: number
        anchor?: Point
        timer?: number
      }
    | undefined
  >(undefined)
  const availableH = size.h - (size.h > 400 ? (phone ? 125 : 105) : 32)
  const fit = Math.max(
    0.018,
    Math.min(
      (size.w - (phone ? 18 : 64)) / drawing.width,
      availableH / drawing.height,
      tree ? 1.4 : 1.28,
    ),
  )
  const camera = (k = fit) => ({
    k,
    x: (size.w - drawing.width * k) / 2,
    y: (size.h - (size.h > 400 ? (phone ? 58 : 36) : 0) - drawing.height * k) / 2,
  })
  useLayoutEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (pending || !drawing.boxes.length) return
    const a = anchor.current
    const target =
      a &&
      (drawing.boxes.find((b) => b.item.id === a.id) ??
        drawing.boxes.find(
          (b) =>
            b.item.path === a.path ||
            data.groups.get(b.item.id)?.some((m) => m.id === a.id || m.path === a.path),
        ))
    const at = target && (Object.hasOwn(moves, target.item.id) ? moves[target.item.id] : target)
    const next =
      a && at
        ? { k: a.k, x: a.x - at.x * a.k, y: a.y - at.y * a.k }
        : !ready.current && saved.key === key && saved.cam
          ? saved.cam
          : camera()
    change(next)
    levelFit.current = next.k
    if (size.w === ref.current?.clientWidth && size.h === ref.current?.clientHeight) ready.current = true
    anchor.current = null
    setTip(null)
    setHover('')
  }, [key, size.w, size.h, options.detail])
  const boxes = useMemo(
    () =>
      new Map(
        drawing.boxes.map((b) => [
          b.item.id,
          { ...b, ...(Object.hasOwn(moves, b.item.id) ? moves[b.item.id] : {}) },
        ]),
      ),
    [drawing, moves],
  )
  useLayoutEffect(() => {
    if (!center) return
    const b = boxes.get(center.split('\0')[0])
    if (!b) return
    const k = Math.max(fit, Math.min(2, Math.max(1.05, cam.k)))
    change({ x: size.w / 2 - b.x * k, y: size.h / 2 - b.y * k, k })
  }, [center, pending])
  const nextLevel = (k: number, p: Point = { x: size.w / 2, y: size.h / 2 }) => {
    if (
      !auto ||
      options.view !== 'architecture' ||
      pointers.current.size > 1 ||
      options.subset ||
      options.drill ||
      pending
    )
      return false
    const order = Object.keys(levels) as Detail[],
      i = order.indexOf(options.detail)
    const direction = k > levelFit.current * 1.6 ? 1 : k < levelFit.current * 0.62 ? -1 : 0
    const to = order[i + direction]
    if (!direction || !to) return false
    const distance = (b: Box) => Math.hypot(b.x * cam.k + cam.x - p.x, b.y * cam.k + cam.y - p.y)
    const focus = [...boxes.values()].sort((a, b) => distance(a) - distance(b))[0]
    if (!focus) return false
    const member = data.groups.get(focus.item.id)?.[0] ?? focus.item
    anchor.current = {
      id: member.id,
      path: member.path,
      x: focus.x * cam.k + cam.x,
      y: focus.y * cam.k + cam.y,
      k,
    }
    levelFit.current = k
    semantic(to, member.id)
    return true
  }
  const zoom = (factor: number, p: Point = { x: size.w / 2, y: size.h / 2 }) => {
    const k = Math.max(fit * 0.15, Math.min(5, cam.k * factor))
    if (nextLevel(k, p)) return
    change({ k, x: p.x - ((p.x - cam.x) * k) / cam.k, y: p.y - ((p.y - cam.y) * k) / cam.k })
  }
  const point = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  useLayoutEffect(() => {
    const el = ref.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoom(
        Math.exp(
          -Math.max(-200, Math.min(200, e.deltaY * (e.deltaMode === 1 ? 16 : 1))) *
            (e.ctrlKey ? 0.008 : 0.002),
        ),
        point(e),
      )
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })
  function down(e: Ptr<SVGSVGElement>) {
    if (e.button !== 0) return
    const target = (e.target as Element).closest<SVGGElement>('[data-node]')
    const node = target ? boxes.get(target.dataset.node!) : undefined
    const p = point(e)
    pointers.current.set(e.pointerId, p)
    e.currentTarget.setPointerCapture(e.pointerId)
    setTip(null)
    clearTimeout(gesture.current?.timer)
    const pts = [...pointers.current.values()]
    if (pts.length > 1) {
      gesture.current = {
        start: mid(pts[0], pts[1]),
        pinch: dist(pts[0], pts[1]) || 1,
        cam,
        moved: true,
        multi: false,
      }
      setMarquee(null)
      return
    }
    const edgeIndex = (e.target as Element).getAttribute('data-edge')
    const edge = edgeIndex === null ? undefined : drawing.lines[Number(edgeIndex)]?.edge
    const g = (gesture.current = {
      node,
      group:
        node && selected.includes(node.item.id)
          ? Array.from(boxes.values()).filter((b) => selected.includes(b.item.id))
          : node
            ? [node]
            : [],
      edge,
      cam,
      start: p,
      moved: false,
      multi: add || e.ctrlKey || e.metaKey || e.shiftKey,
      timer: undefined as number | undefined,
    })
    if (node && e.pointerType === 'touch') {
      const { clientX, clientY } = e
      g.timer = window.setTimeout(() => {
        if (gesture.current) {
          gesture.current.moved = true
          nav.context(node.item, clientX, clientY)
        }
      }, 550)
    }
  }
  function drag(e: Ptr<SVGSVGElement>) {
    const g = gesture.current
    if (!g || !pointers.current.has(e.pointerId)) return
    const p = point(e)
    pointers.current.set(e.pointerId, p)
    const pts = [...pointers.current.values()]
    if (g.pinch && pts.length >= 2) {
      const m = mid(pts[0], pts[1]),
        k = Math.min(5, Math.max(fit * 0.15, (g.cam.k * dist(pts[0], pts[1])) / g.pinch))
      change({
        k,
        x: m.x - ((g.start.x - g.cam.x) * k) / g.cam.k,
        y: m.y - ((g.start.y - g.cam.y) * k) / g.cam.k,
      })
      return
    }
    if (g.pinch || (!g.moved && dist(p, g.start) < 4)) return
    clearTimeout(g.timer)
    g.moved = true
    const dx = p.x - g.start.x,
      dy = p.y - g.start.y
    if (g.node && !tree) {
      move((prev) => ({
        ...prev,
        ...Object.fromEntries(
          (g.group ?? [])
            .filter((b) => !options.pinned?.includes(b.item.id))
            .map((b) => [b.item.id, { x: b.x + dx / cam.k, y: b.y + dy / cam.k }]),
        ),
      }))
    } else if (g.multi && !g.node) setMarquee([g.start, p])
    else change({ ...g.cam, x: g.cam.x + dx, y: g.cam.y + dy })
  }
  function up(e: Ptr<SVGSVGElement>) {
    const g = gesture.current
    pointers.current.delete(e.pointerId)
    if (!g) return
    clearTimeout(g.timer)
    if (g.pinch && pointers.current.size === 1) nextLevel(cam.k)
    if (!pointers.current.size) gesture.current = undefined
    if (marquee) {
      const [a, b] = marquee
      multi(
        [...boxes.values()]
          .filter(
            (n) =>
              Math.abs(n.x * cam.k + cam.x - (a.x + b.x) / 2) <= Math.abs(a.x - b.x) / 2 &&
              Math.abs(n.y * cam.k + cam.y - (a.y + b.y) / 2) <= Math.abs(a.y - b.y) / 2,
          )
          .map((n) => n.item.id),
      )
      setMarquee(null)
    } else if (!g.moved && e.type !== 'pointercancel') {
      if (g.node) {
        const n = g.node.item,
          t = performance.now()
        if (t - last.current.t < 320 && last.current.id === n.id && !g.multi) {
          toggle(n)
          last.current = { t: 0, id: '' }
        } else {
          select(n, g.multi)
          last.current = { t, id: n.id }
        }
      } else if (g.edge) edgeInfo(g.edge)
      else if (!g.multi) multi([])
    }
  }
  const bg = dark ? '#101217' : '#f6f7fa',
    fg = dark ? '#f2f4fa' : '#202331',
    muted = dark ? '#9ca5b5' : '#687082'
  const link = dark ? '#596478' : '#94a0b0',
    active = dark ? '#a698ff' : '#6752d7'
  const diffColor = {
    added: dark ? '#60d7b1' : '#087757',
    removed: dark ? '#fa8b98' : '#b03043',
    changed: dark ? '#edb369' : '#9e6100',
  }
  const highlighted = new Set(hover ? [hover] : selected)
  const adjacent = new Set<string>()
  for (const { edge: e } of drawing.lines) {
    if (highlighted.has(e.from)) adjacent.add(e.to)
    if (highlighted.has(e.to)) adjacent.add(e.from)
  }

  function miniMove(e: Ptr<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) * drawing.width) / r.width,
      y = ((e.clientY - r.top) * drawing.height) / r.height
    change({ ...cam, x: size.w / 2 - x * cam.k, y: size.h / 2 - y * cam.k })
  }
  const cells = useMemo(() => spatial(boxes), [boxes])
  const visible = cells(cam, size)
  const bounds = [...boxes.values()]
  const left = Math.min(0, ...bounds.map((b) => b.x - b.w / 2)),
    top = Math.min(0, ...bounds.map((b) => b.y - b.h / 2))
  const right = Math.max(drawing.width, ...bounds.map((b) => b.x + b.w / 2)),
    bottom = Math.max(drawing.height, ...bounds.map((b) => b.y + b.h / 2))
  return (
    <div
      className="canvas"
      ref={ref}
      data-testid="canvas"
      data-layout={pending ? 'pending' : 'ready'}
      style={{
        backgroundPosition: cam.x + 'px ' + cam.y + 'px',
        backgroundSize:
          Math.min(34, Math.max(14, 22 * cam.k)) + 'px ' + Math.min(34, Math.max(14, 22 * cam.k)) + 'px',
      }}
    >
      {pending && <div className="layoutwait">Layout wird berechnet…</div>}
      <svg
        style={pending ? { pointerEvents: 'none', opacity: 0.4 } : undefined}
        className="map"
        data-extent={[left - 35, top - 35, right - left + 70, bottom - top + 70].join(' ')}
        data-bg={bg}
        width="100%"
        height="100%"
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => {
          setHover('')
          setTip(null)
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          {[link, active, '#cc9650'].map((col, i) => (
            <marker
              id={'end' + i}
              key={i}
              viewBox="0 0 9 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path fill={col} d="M0 0 L9 5 L0 10 L2 5Z" />
            </marker>
          ))}
        </defs>
        <g
          data-layer="graph"
          transform={`translate(${cam.x} ${cam.y}) scale(${cam.k})`}
          fontFamily="Inter, Segoe UI, sans-serif"
        >
          {drawing.lines.map(({ edge: e, points }, i) => {
            const a = boxes.get(e.from)!,
              b = boxes.get(e.to)!
            const offscreen =
              !visible.has(e.from) &&
              !visible.has(e.to) &&
              [
                [1, 0],
                [0, 1],
              ].some(([x, y]) => {
                const pts = [a, b, ...points]
                const projected = pts.map((p) => x * (p.x * cam.k + cam.x) + y * (p.y * cam.k + cam.y))
                return (
                  Math.max(...projected) < -200 || Math.min(...projected) > x * size.w + y * size.h + 200
                )
              })
            const on =
              !!options.trace ||
              highlighted.has(e.from) ||
              highlighted.has(e.to) ||
              options.view === 'impact'
            const { d, start } = connector(a, b, mode, moves[e.from] || moves[e.to] ? [] : points)
            const col = e.change
              ? diffColor[e.change]
              : e.confidence === 'open'
                ? '#cc9650'
                : on
                  ? active
                  : link
            const info = `${a.item.name} → ${b.item.name} · ${e.types.map((t) => relNames[t]).join(', ')} · ${certNames[e.confidence]} · ${e.path}:${e.line}`
            return (
              <g
                key={i}
                display={offscreen ? 'none' : undefined}
                fill="none"
                stroke={col}
                opacity={on ? 1 : 0.86}
              >
                <path
                  d={d}
                  strokeWidth={on ? 2.15 : 1.6}
                  strokeDasharray={
                    e.confidence === 'open' ? '3 6' : e.confidence === 'likely' ? '8 5' : undefined
                  }
                  markerEnd={`url(#end${e.confidence === 'open' ? 2 : on ? 1 : 0})`}
                />
                <circle cx={start.x} cy={start.y} r="3" fill={col} />
                <path
                  d={d}
                  stroke="transparent"
                  strokeWidth="14"
                  style={{ cursor: 'pointer' }}
                  data-edge={i}
                  onPointerMove={(ev) => {
                    if (!gesture.current && ev.pointerType === 'mouse')
                      setTip({ ...point(ev), text: info })
                  }}
                  onPointerLeave={() => setTip(null)}
                />
              </g>
            )
          })}
          {bounds.map((b) => {
            const n = b.item,
              cat = palette[category(n)]
            const change = data.changes?.get(n.id)
            const accent =
                violations?.has(n.id) || data.groups.get(n.id)?.some((m) => violations?.has(m.id))
                  ? '#ef626d'
                  : change
                    ? diffColor[change]
                    : cat[dark ? 0 : 1],
              C = n.kind === 'file' ? cat[3] : kindIcons[n.kind]
            const chosen = selected.includes(n.id),
              hot = hover === n.id || adjacent.has(n.id)
            const sub =
              n.kind === 'file'
                ? (dir(n.path) || '.') + '/'
                : n.kind === 'folder'
                  ? n.meta!
                  : kindNames[n.kind] + (n.parent ? ' · ' + base(n.path) : '')
            const label = change
              ? { added: '+ Hinzugefügt', removed: '− Entfernt', changed: '~ Geändert' }[change]
              : tree
                ? (metric === 'loc' ? n.end : n.cost) + (metric === 'loc' ? ' Zeilen' : ' Komplexität')
                : (options.pinned?.includes(n.id) ? 'Fixiert · ' : '') +
                  (options.detail === 'evidence' ? 'L' + n.line + ' · ' : '') +
                  sub
            const small = tree && (b.w < 130 || b.h < 56)
            const compact = !tree && b.w < 170
            const offset = small ? 8 : compact ? 33 : 56
            return (
              <g
                key={n.id}
                data-node={n.id}
                display={visible.has(n.id) ? undefined : 'none'}
                aria-label={n.name}
                tabIndex={0}
                role="button"
                transform={`translate(${b.x - b.w / 2} ${b.y - b.h / 2})`}
                style={{ cursor: 'pointer' }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') select(n, e.shiftKey)
                  if (e.key === ' ') toggle(n)
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse' && !gesture.current) setHover(n.id)
                }}
                onPointerLeave={() => setHover('')}
                onContextMenu={(e) => {
                  e.preventDefault()
                  nav.context(n, e.clientX, e.clientY)
                }}
              >
                <title>{n.path + ' · ' + n.name}</title>
                {chosen && (
                  <rect
                    x="-4"
                    y="-4"
                    width={b.w + 8}
                    height={b.h + 8}
                    rx="12"
                    fill={active}
                    opacity=".16"
                  />
                )}
                <rect
                  x="0"
                  y="3"
                  width={b.w}
                  height={b.h}
                  rx="8"
                  fill="#060815"
                  opacity={dark ? 0.28 : 0.06}
                />
                <rect
                  width={b.w}
                  height={b.h}
                  rx={tree ? 4 : 8}
                  fill={chosen ? (dark ? '#282740' : '#f0edff') : dark ? '#1d212a' : '#ffffff'}
                  stroke={
                    change
                      ? accent
                      : chosen
                        ? active
                        : hot
                          ? dark
                            ? '#717b93'
                            : '#8179bc'
                          : dark
                            ? '#393f4e'
                            : '#cbd1dd'
                  }
                  strokeWidth={chosen ? 2 : 1.25}
                />
                {tree && <rect width={b.w} height={b.h} rx="4" fill={accent} opacity=".13" />}
                {compact && <C x={9} y={b.h / 2 - 8} size={16} color={accent} strokeWidth={1.8} />}
                {!small && !compact && (
                  <>
                    <rect
                      x="12"
                      y={b.h / 2 - 16.5}
                      width="33"
                      height="33"
                      rx="7"
                      fill={accent}
                      opacity={dark ? 0.13 : 0.1}
                    />
                    <C x={18.5} y={b.h / 2 - 10} size={20} color={accent} strokeWidth={1.8} />
                  </>
                )}
                {b.h >= 22 && b.w >= 40 && (
                  <text
                    x={offset}
                    y={b.h / 2 + (small ? 4 : -3)}
                    fill={fg}
                    fontSize={compact ? 12 : small ? 11 : 14}
                    fontWeight="590"
                    letterSpacing="-.22"
                  >
                    {cut(n.name, Math.floor((b.w - offset - 8) / (compact ? 6.25 : 7.2)))}
                  </text>
                )}
                {!small && (
                  <text
                    x={offset}
                    y={b.h / 2 + (compact ? 12 : 15)}
                    fontSize={compact ? 10 : 11.5}
                    fill={change ? accent : muted}
                  >
                    {cut(label, Math.floor((b.w - offset - 7) / 6.1))}
                  </text>
                )}
              </g>
            )
          })}
        </g>
        {marquee && (
          <rect
            x={Math.min(marquee[0].x, marquee[1].x)}
            y={Math.min(marquee[0].y, marquee[1].y)}
            width={Math.abs(marquee[0].x - marquee[1].x)}
            height={Math.abs(marquee[0].y - marquee[1].y)}
            fill={active}
            fillOpacity=".15"
            stroke={active}
          />
        )}
      </svg>
      {!data.nodes.length ? (
        <div className="empty centered">
          <Layers3 size={28} />
          <strong>Keine passenden Elemente</strong>
          <span>Prüfe die Filter oder wechsle die Ansicht.</span>
          <button className="secondary" onClick={reset}>
            Architektur anzeigen
          </button>
        </div>
      ) : (
        <>
          <div className="zoomtools group">
            <IconButton title="Verkleinern" onClick={() => zoom(0.8)}>
              <Minus />
            </IconButton>
            <button className="zoomnumber" title="Karte einpassen" onClick={() => change(camera())}>
              {Math.round(cam.k * 100)}%
            </button>
            <IconButton title="Vergrößern" onClick={() => zoom(1.25)}>
              <Plus />
            </IconButton>
            <i />
            <IconButton
              title="Karte einpassen"
              onClick={() => {
                move((prev) =>
                  Object.fromEntries(
                    Object.entries(prev).filter(([id]) => options.pinned?.includes(id)),
                  ),
                )
                change(camera())
              }}
            >
              <Scan />
            </IconButton>
            <IconButton title="Mehrfachauswahl" aria-pressed={add} onClick={() => setAdd(!add)}>
              <CheckSquare2 />
            </IconButton>
            <IconButton title="Minikarte" aria-pressed={mini} onClick={() => setMini(!mini)}>
              <MapIcon />
            </IconButton>
            <IconButton title={full ? 'Vollbild beenden' : 'Vollbild'} onClick={maximize}>
              {full ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          </div>
          {mini && (
            <div className="minimap">
              <svg
                width="100%"
                height="100%"
                viewBox={`0 0 ${drawing.width} ${drawing.height}`}
                preserveAspectRatio="none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  miniMove(e)
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) miniMove(e)
                }}
              >
                {drawing.lines.map(({ edge: e }, i) => {
                  const a = boxes.get(e.from)!,
                    b = boxes.get(e.to)!
                  return (
                    <line
                      key={i}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={muted}
                      strokeWidth={4}
                      opacity=".55"
                    />
                  )
                })}
                {bounds.map((b) => (
                  <rect
                    key={b.item.id}
                    x={b.x - b.w / 2}
                    y={b.y - b.h / 2}
                    width={b.w}
                    height={b.h}
                    rx="7"
                    fill={palette[category(b.item)][dark ? 0 : 1]}
                    opacity={selected.includes(b.item.id) ? 1 : 0.52}
                  />
                ))}
                <rect
                  x={-cam.x / cam.k}
                  y={-cam.y / cam.k}
                  width={size.w / cam.k}
                  height={size.h / cam.k}
                  stroke={active}
                  strokeWidth={6}
                  fill={active}
                  fillOpacity=".06"
                />
              </svg>
            </div>
          )}
        </>
      )}
      {(data.omitted > 0 || data.hiddenEdges > 0) && (
        <div className="limit">
          {data.omitted} Knoten · {data.hiddenEdges} Kanten ausgeblendet
        </div>
      )}
      {tip && (
        <div
          className="graphtip"
          style={{
            left: Math.max(5, Math.min(size.w - 286, tip.x + 10)),
            top: Math.max(4, Math.min(size.h - 88, tip.y + 12)),
          }}
        >
          {tip.text}
        </div>
      )}
    </div>
  )
}
