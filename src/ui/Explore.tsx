import { useState, useMemo } from 'react'
import {
  paths,
  queries,
  query,
  parseRules,
  makeRule,
  ruleNames,
  handoff,
  check,
  type Criteria,
  type Rule,
} from '../analysis/explorer'
import {
  certNames,
  relNames,
  kindNames,
  type Item,
  type Index,
  type Edge,
  type Finding,
} from '../analysis/model'
import { download } from '../storage/export'
import type { Workspace } from '../storage/db'
import { Modal, Virtual, type Nav } from './common'
export type Context = {
  w: Workspace
  idx: Index
  ids: string[]
  close: () => void
  nav: Nav
  subset: (name: string, ids: string[], edges?: Edge[]) => void
}
const title = (n: Item) => n.name + ' · ' + kindNames[n.kind] + ' · ' + n.path + ':' + n.line
export function Picker({
  label,
  items,
  id,
  set,
}: {
  label: string
  items: Item[]
  id: string
  set: (id: string) => void
}) {
  const [q, filter] = useState('')
  const current = items.find((n) => n.id === id)
  const matches = useMemo(
    () => items.filter((n) => !q || title(n).toLowerCase().includes(q.toLowerCase())),
    [q, items],
  )
  return (
    <div className="picker">
      <label>
        {label}
        <input
          aria-label={label + ' filtern'}
          placeholder="Name oder Pfad filtern"
          value={q}
          onChange={(e) => {
            filter(e.target.value)
            const found = items.find((n) => n.name === e.target.value)
            if (found) set(found.id)
          }}
        />
      </label>
      <select aria-label={label} value={id} onChange={(e) => set(e.target.value)}>
        {current && <option value={id}>{title(current)}</option>}
        {!current && <option value="">Element wählen</option>}
        {matches
          .slice(0, 250)
          .filter((n) => n.id !== id)
          .map((n) => (
            <option key={n.id} value={n.id}>
              {title(n)}
            </option>
          ))}
      </select>
      {matches.length > 250 && <small>250 von {matches.length} · Filter verfeinern</small>}
    </div>
  )
}
export function Explore({
  w,
  idx,
  ids,
  close,
  nav,
  subset,
  graphQuery,
}: { graphQuery: boolean } & Context) {
  const items = w.graph.items
  const [start, A] = useState(ids.find((id) => idx.nodes.has(id)) ?? items[0].id),
    [end, B] = useState(ids[1] ?? ''),
    [filter, set] = useState<Criteria>({ direction: 'out', max: 8 })
  const [kind, choose] = useState<keyof typeof queries>('callers'),
    [max, setMax] = useState(10)
  const answer = useMemo(
    () => (graphQuery ? query(w.graph, idx, kind, start, max) : null),
    [graphQuery, kind, start, max],
  )
  const routes = useMemo(
    () => (graphQuery || !end ? null : paths(idx, start, end, filter)),
    [start, end, filter, graphQuery],
  )
  const info = (e: Edge) =>
    [relNames[e.type], certNames[e.confidence], e.path + ':' + e.line + (e.col ? ':' + e.col : '')].join(
      ' · ',
    )
  const detail = (e: Edge) => {
    close()
    nav.code(idx.nodes.get(e.path)!, e.line)
  }
  return (
    <Modal title={graphQuery ? 'Graphabfrage' : 'Relationship Explorer'} close={close} wide>
      <div className="dialogbody lab">
        {graphQuery ? (
          <label>
            Abfrage
            <select value={kind} onChange={(e) => choose(e.target.value as typeof kind)}>
              {Object.entries(queries).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            Statische Verbindungen aus dem Projektgraphen. Die Reihenfolge belegt keine tatsächliche
            Ausführung.
          </p>
        )}
        <div className="twocol">
          {(!graphQuery || !['complex', 'cycles', 'unused'].includes(kind)) && (
            <Picker items={items} id={start} set={A} label="Start" />
          )}
          {!graphQuery && <Picker items={items} id={end} set={B} label="Ziel" />}
          {graphQuery && kind === 'complex' && (
            <label>
              Grenze
              <input
                type="number"
                min={0}
                value={max}
                onChange={(e) => setMax(Number(e.target.value))}
              />
            </label>
          )}
        </div>
        {answer ? (
          <>
            <div className="flexrow">
              <b>
                {answer.nodes.length} Elemente · {answer.edges.length} Kanten
              </b>
              <button
                className="primary"
                disabled={!answer.nodes.length}
                onClick={() =>
                  subset(
                    queries[kind],
                    answer.nodes.map((n) => n.id),
                    answer.edges.length ? answer.edges : undefined,
                  )
                }
              >
                Teilgraph öffnen
              </button>
            </div>
            <div role="table" className="queryrows">
              <div role="row" className="queryrow">
                <b>Symbol</b>
                <b>Typ</b>
                <b>Definition</b>
              </div>
              <Virtual
                items={answer.nodes}
                height={38}
                render={(n) => (
                  <div role="row" className="queryrow">
                    <button
                      title={title(n)}
                      onClick={() => {
                        close()
                        nav.pick(n)
                      }}
                    >
                      {n.name}
                    </button>
                    <span>{kindNames[n.kind]}</span>
                    <button
                      onClick={() => {
                        close()
                        nav.code(n)
                      }}
                    >
                      {n.path}:{n.line}
                    </button>
                  </div>
                )}
              />
            </div>
          </>
        ) : (
          <>
            <div className="twocol">
              <label>
                Richtung
                <select
                  value={filter.direction}
                  onChange={(e) =>
                    set({ ...filter, direction: e.target.value as Criteria['direction'] })
                  }
                >
                  <option value="out">Ausgehend</option>
                  <option value="in">Eingehend</option>
                  <option value="both">Beide Richtungen</option>
                </select>
              </label>
              <label>
                Maximale Schritte
                <input
                  type="number"
                  min="1"
                  max="40"
                  value={filter.max}
                  onChange={(e) =>
                    set({ ...filter, max: Math.min(40, Math.max(1, Number(e.target.value))) })
                  }
                />
              </label>
              <label>
                Beziehung
                <select
                  value={filter.type ?? ''}
                  onChange={(e) => set({ ...filter, type: e.target.value as Criteria['type'] })}
                >
                  <option value="">Alle Typen</option>
                  {Object.entries(relNames)
                    .filter(([v]) => w.graph.edges.some((e) => e.type === v))
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Sicherheit
                <select
                  value={filter.confidence ?? ''}
                  onChange={(e) =>
                    set({ ...filter, confidence: e.target.value as Criteria['confidence'] })
                  }
                >
                  <option value="">Alle Stufen</option>
                  {Object.entries(certNames).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Ausgeschlossene Pfadpräfixe
              <input
                placeholder="src/legacy/, tests/"
                value={filter.exclude ?? ''}
                onChange={(e) => set({ ...filter, exclude: e.target.value })}
              />
            </label>
            {routes?.limited && (
              <p className="error">Suchbudget erreicht. Die Liste ist unvollständig.</p>
            )}
            {routes && !routes.result.length && (
              <p>
                {start === end
                  ? 'Zwei verschiedene Elemente wählen.'
                  : 'Kein passender Pfad im Suchbereich.'}
              </p>
            )}
            {routes?.result.map((path, i) => (
              <div className="pathbox" key={i}>
                <div className="flexrow">
                  <b>
                    {i ? 'Alternative ' + i : 'Kürzester Pfad'} ·{' '}
                    {path.edges.length === 1 ? 'direkt' : path.edges.length + ' Schritte'}
                  </b>
                  <button
                    className="secondary"
                    onClick={() => subset('Pfad ' + (i + 1), path.ids, path.edges)}
                  >
                    Auf Karte zeigen
                  </button>
                </div>
                {path.edges.map((e, j) => (
                  <button className="proof" key={j} onClick={() => detail(e)}>
                    <b>
                      {idx.nodes.get(path.ids[j])?.name} {path.ids[j] === e.from ? '→' : '←'}{' '}
                      {idx.nodes.get(path.ids[j + 1])?.name}
                    </b>
                    <small>{info(e)}</small>
                    <code>
                      {w.sources
                        .find((s) => s.path === e.path)
                        ?.code.split('\n')
                        [e.line - 1]?.trim()
                        .slice(0, 200)}
                    </code>
                  </button>
                ))}
              </div>
            ))}
          </>
        )}
      </div>
    </Modal>
  )
}
export function Rules({
  w,
  idx,
  close,
  nav,
  rules,
  apply,
}: { rules: Rule[]; apply: (v: Rule[]) => void } & Context) {
  const [local, set] = useState(rules),
    [r, edit] = useState(makeRule('db')),
    [raw, json] = useState(JSON.stringify(rules, null, 2)),
    [error, fail] = useState('')
  function update(v: string) {
    json(v)
    try {
      set(parseRules(v))
      fail('')
    } catch (e) {
      fail(String(e))
    }
  }
  const result = useMemo(() => check(w.graph, idx, local), [local])
  return (
    <Modal title="Architekturregeln" wide close={close}>
      <div className="dialogbody lab">
        <div className="twocol">
          <label>
            Prüfung
            <select value={r.kind} onChange={(e) => edit(makeRule(e.target.value as Rule['kind']))}>
              {Object.entries(ruleNames).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Regelname
            <input value={r.name} onChange={(e) => edit({ ...r, name: e.target.value })} />
          </label>
          <label>
            Quellpfad beginnt mit
            <input
              placeholder="Alle Dateien"
              value={r.from}
              onChange={(e) => edit({ ...r, from: e.target.value })}
            />
          </label>
          {['deny', 'only'].includes(r.kind) && (
            <label>
              Zielpfad beginnt mit
              <input value={r.to} onChange={(e) => edit({ ...r, to: e.target.value })} />
            </label>
          )}
          {r.kind === 'only' && (
            <label>
              Erlaubter Pfad
              <input value={r.allow} onChange={(e) => edit({ ...r, allow: e.target.value })} />
            </label>
          )}
          {r.kind === 'complexity' && (
            <label>
              Maximalwert
              <input
                type="number"
                value={r.max}
                onChange={(e) => edit({ ...r, max: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
        <button className="secondary" onClick={() => update(JSON.stringify([...local, r], null, 2))}>
          Regel hinzufügen
        </button>
        {local.map((v, i) => (
          <div className="flexrow" key={i}>
            <span>
              {v.name} · {v.from || 'Projekt'}
            </span>
            <button
              className="secondary"
              onClick={() =>
                update(
                  JSON.stringify(
                    local.filter((_, k) => k !== i),
                    null,
                    2,
                  ),
                )
              }
            >
              Entfernen
            </button>
          </div>
        ))}
        <details>
          <summary>JSON bearbeiten</summary>
          <textarea
            rows={9}
            aria-label="Regeln als JSON"
            value={raw}
            onChange={(e) => update(e.target.value)}
          />
          <button
            className="secondary"
            onClick={() => download(new Blob([raw], { type: 'application/json' }), 'atlas.rules.json')}
          >
            JSON exportieren
          </button>
        </details>
        {error && <p className="error">{error}</p>}
        <div className="flexrow">
          <b>{result.length} Beanstandungen</b>
          <button className="primary" disabled={!!error} onClick={() => apply(local)}>
            Regeln anwenden
          </button>
        </div>
        {result.map((f, i) => (
          <button
            className="proof"
            key={i}
            onClick={() => {
              close()
              nav.code(idx.nodes.get(f.id)!, f.line)
            }}
          >
            <b>
              {f.title} · L{f.line}
            </b>
            <small>{f.detail}</small>
          </button>
        ))}
      </div>
    </Modal>
  )
}
export function Handoff({ w, idx, close, issues }: Context & { issues: Finding[] }) {
  const findings = [...issues, ...w.graph.findings]
  const [selected, set] = useState<number[]>([]),
    [agent, choose] = useState('Codex')
  const prompt = useMemo(
    () =>
      selected.length
        ? handoff(
            w.graph,
            idx,
            selected.map((i) => findings[i]),
            agent,
          )
        : '',
    [agent, selected],
  )
  return (
    <Modal title="Agent Handoff" wide close={close}>
      <div className="dialogbody lab">
        <p>Der Auftrag wird lokal erstellt. Pfade, Namen und Befunde vor der Weitergabe prüfen.</p>
        <label>
          Ziel
          <select value={agent} onChange={(e) => choose(e.target.value)}>
            <option>Codex</option>
            <option>Astra</option>
            <option>Coding-Agent</option>
          </select>
        </label>
        {findings.length ? (
          <Virtual
            className="issuepick"
            items={findings}
            height={49}
            render={(f, i) => (
              <label className="check">
                <input
                  type="checkbox"
                  checked={selected.includes(i)}
                  onChange={(e) =>
                    set(e.target.checked ? [...selected, i] : selected.filter((j) => j !== i))
                  }
                />
                <span className="truncate">
                  {f.title} · {idx.nodes.get(f.id)?.path}:{f.line}
                </span>
              </label>
            )}
          />
        ) : (
          <p>Keine Befunde. Regeln lassen sich unter „Architekturregeln“ hinzufügen.</p>
        )}
        {prompt && (
          <>
            <textarea aria-label="Auftrag" rows={10} value={prompt} readOnly />
            <button
              className="primary"
              onClick={() => download(new Blob([prompt], { type: 'text/markdown' }), 'Agent-Handoff.md')}
            >
              Als Markdown speichern
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
