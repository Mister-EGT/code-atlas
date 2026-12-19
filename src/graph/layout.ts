import dagre from '@dagrejs/dagre'
import { hierarchy, treemap } from 'd3-hierarchy'
import { dir, type Item } from '../analysis/model'
import type { Visual, Link } from './project'
export type Point = { x: number; y: number }
export type Box = Point & { w: number; h: number; item: Item }
export type Drawing = {
  boxes: Box[]
  lines: { edge: Link; points: Point[] }[]
  width: number
  height: number
}
export const layouts = { TB: 'Hierarchisch', LR: 'Horizontal', circle: 'Kreis', grid: 'Raster' }
export type Layout = keyof typeof layouts
const w = 186,
  h = 66
export function layout(
  data: Visual,
  mode: Layout,
  tree: '' | 'loc' | 'cost' = '',
  compact = false,
): Drawing {
  const empty = { boxes: [], lines: [], width: 1, height: 1 }
  if (!data.nodes.length) return empty
  if (tree) {
    type Branch = { item?: Item; children?: Branch[] }
    const folders = new Map<string, Branch[]>()
    for (const item of data.nodes) {
      const folder = dir(item.path)
      if (!folders.has(folder)) folders.set(folder, [])
      folders.get(folder)!.push({ item })
    }
    const root = hierarchy<Branch>({ children: [...folders.values()].map((children) => ({ children })) })
      .sum((b) => (b.item ? Math.max(1, tree === 'loc' ? b.item.end : b.item.cost) : 0))
      .sort((a, b) => b.value! - a.value!)
    const treeLayout = treemap<Branch>().size([900, 635]).paddingInner(4).paddingOuter(3)(root)
    const boxes = treeLayout.leaves().map((n) => ({
      item: n.data.item!,
      x: (n.x0 + n.x1) / 2,
      y: (n.y0 + n.y1) / 2,
      w: n.x1 - n.x0,
      h: n.y1 - n.y0,
    }))
    return { boxes, lines: [], width: 900, height: 635 }
  }
  const boxes: Box[] = []
  let width = 0,
    height = 0
  const routes = new Map<string, Point[]>()
  if (mode === 'TB' || mode === 'LR') {
    const graph = new dagre.graphlib.Graph()
      .setGraph({
        rankdir: mode,
        nodesep: mode === 'TB' ? 46 : 34,
        ranksep: mode === 'TB' ? 76 : 80,
        edgesep: 18,
        marginx: 2,
        marginy: 2,
        ranker: 'tight-tree',
      })
      .setDefaultEdgeLabel(() => ({}))
    const ids = new Map(data.nodes.map((n, i) => [n.id, 'v' + i]))
    for (const n of data.nodes) graph.setNode(ids.get(n.id)!, { width: w, height: h })
    for (const e of data.edges) if (e.from !== e.to) graph.setEdge(ids.get(e.from)!, ids.get(e.to)!)
    dagre.layout(graph)
    for (const item of data.nodes) {
      const n = graph.node(ids.get(item.id)!)
      boxes.push({ x: n.x, y: n.y, w, h, item })
    }
    for (const e of data.edges) {
      const path = graph.edge(ids.get(e.from)!, ids.get(e.to)!)
      if (path) routes.set(e.from + '\0' + e.to, path.points)
    }
    width = graph.graph().width || w
    height = graph.graph().height || h
  } else {
    const columns = Math.ceil(Math.sqrt(data.nodes.length * 0.78)),
      radius = Math.max(155, data.nodes.length * 38)
    data.nodes.forEach((item, i) => {
      const a = (2 * Math.PI * i) / data.nodes.length - Math.PI / 2
      const x = mode === 'circle' ? radius * (1 + Math.cos(a)) : (i % columns) * (w + 80)
      const y = mode === 'circle' ? radius * (1 + Math.sin(a)) : Math.floor(i / columns) * (h + 70)
      boxes.push({ item, x: x + w / 2, y: y + h / 2, w, h })
      width = Math.max(width, x + w)
      height = Math.max(height, y + h)
    })
  }
  if (mode === 'TB' && compact) {
    const rows = new Map<number, Box[]>()
    for (const b of boxes) {
      if (!rows.has(b.y)) rows.set(b.y, [])
      rows.get(b.y)!.push(b)
    }
    width = 354
    let i = 0
    for (const y of [...rows.keys()].sort((a, b) => a - b)) {
      const row = rows.get(y)!.sort((a, b) => a.x - b.x)
      for (let j = 0; j < row.length; j += 2) {
        const part = row.slice(j, j + 2)
        part.forEach((b, k) => {
          b.w = 153
          b.h = 47
          b.x = part.length === 1 ? 177 : 94 + 166 * k
          b.y = i * 80 + 24
        })
        i++
      }
    }
    height = i * 80 - 32
    routes.clear()
  }
  const lines = data.edges.map((edge) => ({
    edge,
    points: routes.get(edge.from + '\0' + edge.to) || [],
  }))
  return { boxes, lines, width, height }
}
export function connector(a: Box, b: Box, mode: Layout, route: Point[]) {
  if (a === b)
    return {
      d: `M ${a.x + 30} ${a.y - 33} c0,-46 94,-42 62,22`,
      start: { x: a.x + 30, y: a.y - 33 },
      end: { x: a.x + 92, y: a.y - 11 },
    }
  const vertical = mode === 'TB' || (mode !== 'LR' && Math.abs(a.x - b.x) < w + 12)
  const sign = Math.sign(vertical ? b.y - a.y : b.x - a.x) || 1
  const start = {
    x: a.x + (vertical ? 0 : (sign * a.w) / 2),
    y: a.y + (vertical ? (sign * a.h) / 2 : 0),
  }
  const end = { x: b.x - (vertical ? 0 : (sign * b.w) / 2), y: b.y - (vertical ? (sign * b.h) / 2 : 0) }
  const point = (p: Point) => p.x + ',' + p.y
  function curve(u: Point, v: Point) {
    const x = (u.x + v.x) / 2,
      y = (u.y + v.y) / 2
    return vertical ? ` C ${u.x},${y} ${v.x},${y} ${point(v)}` : ` C ${x},${u.y} ${x},${v.y} ${point(v)}`
  }
  if (a.w < 170 && mode === 'TB' && Math.abs(b.y - a.y) > 85) {
    const x = a.x + b.x <= 354 ? 5 : 349
    const y1 = start.y + sign * 16,
      y2 = end.y - sign * 16
    return {
      d:
        'M ' +
        point(start) +
        ' Q ' +
        start.x +
        ',' +
        y1 +
        ' ' +
        (start.x + x) / 2 +
        ',' +
        y1 +
        ' T ' +
        x +
        ',' +
        (y1 + sign * 10) +
        ' L ' +
        x +
        ',' +
        (y2 - sign * 10) +
        ' Q ' +
        x +
        ',' +
        y2 +
        ' ' +
        (x + end.x) / 2 +
        ',' +
        y2 +
        ' T ' +
        point(end),
      start,
      end,
    }
  }
  let d = 'M ' + point(start)
  const mid = route.length > 3 ? route.slice(2, -2) : []
  let prev = start
  for (const p of [...mid, end]) {
    d += curve(prev, p)
    prev = p
  }
  return { d, start, end }
}
