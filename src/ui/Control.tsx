import { useMemo, useState } from 'react'
import { controlFlow } from '../analysis/control'
import { isFunction } from '../analysis/model'
import { Modal } from './common'
import { Picker, type Context } from './Explore'
import { useDrawing } from '../graph/useDrawing'
import { connector } from '../graph/layout'
import type { Visual } from '../graph/project'
export default function Control({ w, idx, nav, close, ids }: Context) {
  const items = useMemo(
    () => w.graph.items.filter((n) => isFunction(n.kind) && /\.[cm]?[jt]sx?$/.test(n.path)),
    [w],
  )
  const [id, select] = useState(
    items.find((n) => ids.includes(n.id))?.id ??
      items.find((n) => ids.includes(n.path))?.id ??
      items[0]?.id ??
      '',
  )
  const [focus, set] = useState('b0'),
    [zoom, scale] = useState(0.85)
  const item = idx.nodes.get(id),
    code = w.sources.find((s) => s.path === item?.path)?.code ?? ''
  const result = useMemo(() => {
    if (!item)
      return { error: 'Für diese Ansicht wird eine JavaScript- oder TypeScript-Funktion benötigt.' }
    try {
      return { flow: controlFlow(code, item) }
    } catch (e) {
      return { error: String(e) }
    }
  }, [id, code])
  const flow = result.flow
  const visual = useMemo<Visual>(
    () => ({
      nodes: (flow?.blocks ?? []).map((b) => ({
        ...item!,
        id: b.id,
        name: b.kind,
        line: b.line,
        end: b.end,
        meta: b.text,
      })),
      edges: (flow?.arcs ?? []).map((e) => ({
        ...e,
        path: item!.path,
        type: 'control',
        types: ['control'],
        line: 1,
        confidence: 'exact',
        count: 1,
      })),
      groups: new Map(),
      omitted: 0,
      hiddenEdges: 0,
    }),
    [flow],
  )
  const { drawing, pending } = useDrawing(visual, 'TB', '', false)
  const byId = new Map(drawing.boxes.map((b) => [b.item.id, b]))
  const block = flow?.blocks.find((b) => b.id === focus)
  return (
    <Modal title="Kontrollfluss" wide close={close}>
      <div className="dialogbody lab cfg">
        {items.length > 0 && (
          <Picker
            items={items}
            id={id}
            set={(v) => {
              select(v)
              set('b0')
            }}
            label="Funktion"
          />
        )}
        {result.error && <p>{result.error}</p>}
        {item && flow && block && (
          <>
            <div className="flexrow">
              <span>
                Statischer Kontrollfluss · {flow.blocks.length} Blöcke · Komplexität {item.cost}
              </span>
              <button className="secondary" onClick={() => scale(Math.max(0.12, zoom - 0.14))}>
                Kleiner
              </button>
              <button className="secondary" onClick={() => scale(Math.min(2, zoom + 0.14))}>
                Größer
              </button>
            </div>
            <div className="cfgarea">
              <div className="cfgscroll">
                {pending ? (
                  'Layout wird berechnet…'
                ) : (
                  <svg
                    width={(drawing.width + 60) * zoom}
                    height={(drawing.height + 60) * zoom}
                    viewBox={[-30, -30, drawing.width + 60, drawing.height + 60].join(' ')}
                  >
                    <defs>
                      <marker
                        id="arrow"
                        markerWidth={7}
                        markerHeight={7}
                        refX={6}
                        refY={3}
                        orient="auto-start-reverse"
                      >
                        <path d="M0,0 L6,3 L0,6Z" fill="var(--accent)" />
                      </marker>
                    </defs>
                    {drawing.lines.map(({ edge: e, points }, i) => {
                      const a = byId.get(e.from)!,
                        b = byId.get(e.to)!
                      const d = points.length
                          ? 'M' + points.map((p) => p.x + ',' + p.y).join(' L')
                          : connector(a, b, 'TB', []).d,
                        p = points[Math.floor(points.length / 2)] ?? a
                      return (
                        <g key={i}>
                          <path
                            d={d}
                            markerEnd="url(#arrow)"
                            stroke={e.from === focus ? 'var(--accent)' : 'var(--muted)'}
                            fill="none"
                            strokeWidth={e.from === focus ? 2.3 : 1.3}
                          />
                          <text x={p.x + 5} y={p.y} fontSize={12} fill="var(--body)">
                            {e.label}
                          </text>
                        </g>
                      )
                    })}
                    {drawing.boxes.map(({ x, y, item: n, w, h }) => (
                      <g
                        key={n.id}
                        data-block={n.id}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') set(n.id)
                        }}
                        onClick={() => set(n.id)}
                        transform={'translate(' + x + ' ' + y + ')'}
                      >
                        <rect
                          x={-w / 2}
                          y={-h / 2}
                          width={w}
                          height={h}
                          rx={6}
                          fill={focus === n.id ? 'var(--selected)' : 'var(--surface)'}
                          stroke={focus === n.id ? 'var(--accent)' : 'var(--strong)'}
                        />
                        <text x={-w / 2 + 12} y={-4} fill="var(--text)" fontWeight={600}>
                          {n.name} · L{n.line}
                        </text>
                        <text x={-w / 2 + 12} y={16} fill="var(--body)" fontSize={12}>
                          {n.meta?.slice(0, 23)}
                        </text>
                      </g>
                    ))}
                  </svg>
                )}
              </div>
              <section>
                <b>
                  {block.kind} · L{block.line}
                </b>
                <pre>
                  {code
                    .split('\n')
                    .slice(block.line - 1, Math.min(block.end, block.line + 22))
                    .join('\n')}
                </pre>
                <button
                  className="primary"
                  onClick={() => {
                    close()
                    nav.code(item, block.line)
                  }}
                >
                  Quellcode öffnen
                </button>
                {flow.arcs
                  .filter((e) => e.from === focus)
                  .map((e, i) => (
                    <button
                      className="proof"
                      key={i}
                      onClick={() => {
                        set(e.to)
                        document
                          .querySelector('[data-block="' + e.to + '"]')
                          ?.scrollIntoView({ block: 'center', inline: 'center' })
                      }}
                    >
                      {e.label} → {flow.blocks.find((b) => b.id === e.to)?.kind}
                    </button>
                  ))}
              </section>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
