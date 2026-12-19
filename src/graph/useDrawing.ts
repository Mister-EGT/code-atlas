import { useEffect, useMemo, useState } from 'react'
import { layout, type Layout, type Drawing, type Box } from './layout'
import type { Visual } from './project'
import LayoutWorker from './layout.worker?worker'
export function useDrawing(data: Visual, mode: Layout, tree: '' | 'loc' | 'cost', compact: boolean) {
  // Bind geometry only to topology and dimensions. Reuse it for new selections,
  // confidence labels and evidence until an endpoint or measured size changes.
  const signature = JSON.stringify([
    mode,
    tree,
    compact,
    data.nodes.map((n) => [n.id, n.name, n.path, tree ? n.end : 0, tree ? n.cost : 0]),
    data.edges.map((e) => [e.from, e.to]),
  ])
  const request = useMemo(
    () => ({
      visual: {
        nodes: data.nodes.map(({ id, name, path, kind, end, cost }) => ({
          id,
          name,
          path,
          kind,
          end,
          cost,
          line: 1,
          col: 1,
        })),
        edges: data.edges.map((e) => ({ ...e, label: undefined })),
        groups: new Map(),
        omitted: 0,
        hiddenEdges: 0,
      },
      mode,
      tree,
      compact,
    }),
    [signature],
  )
  const async = !tree && (mode === 'force' || data.nodes.length > 24 || data.edges.length > 48)
  const quick = useMemo(() => (async ? null : layout(data, mode, tree, compact)), [request, async])
  const [result, set] = useState<{ input: typeof request; value: Drawing }>()
  useEffect(() => {
    if (!async) return
    const worker = new LayoutWorker()
    worker.onmessage = (e) => set({ input: request, value: e.data })
    worker.onerror = () => set({ input: request, value: layout(data, 'grid', tree, compact) })
    worker.postMessage(request)
    return () => worker.terminate()
  }, [request, async])
  const pending = async && result?.input !== request
  const geometry = quick ?? result?.value
  const drawing = useMemo<Drawing>(() => {
    if (!geometry) return { width: 1, height: 1, boxes: [], lines: [] }
    if (pending) return geometry
    const byId = new Map(data.nodes.map((n) => [n.id, n]))
    return {
      ...geometry,
      boxes: geometry.boxes.map((b) => ({ ...b, item: byId.get(b.item.id) ?? b.item })),
      lines: geometry.lines.map((l, i) => ({ ...l, edge: data.edges[i] })),
    }
  }, [geometry, data, pending])
  return { drawing, pending }
}
export function spatial(boxes: Map<string, Box>) {
  const cells = new Map<string, string[]>(),
    cell = (x: number) => Math.floor(x / 360)
  for (const [id, b] of boxes) {
    for (let x = cell(b.x - b.w / 2); x <= cell(b.x + b.w / 2); x++)
      for (let y = cell(b.y - b.h / 2); y <= cell(b.y + b.h / 2); y++) {
        const k = x + ':' + y
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k)!.push(id)
      }
  }
  return (cam: { x: number; y: number; k: number }, size: { w: number; h: number }) => {
    if (cam.k < 0.25) return new Set(boxes.keys())
    const set = new Set<string>()
    for (let x = cell(-cam.x / cam.k) - 1; x <= cell((size.w - cam.x) / cam.k) + 1; x++)
      for (let y = cell(-cam.y / cam.k) - 1; y <= cell((size.h - cam.y) / cam.k) + 1; y++)
        for (const id of cells.get(x + ':' + y) ?? []) set.add(id)
    return set
  }
}
