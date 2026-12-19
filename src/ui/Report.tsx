import { lazy, Suspense, useMemo, useState } from 'react'
import { report, reportText, statusNames } from '../analysis/report'
import type { Workspace } from '../storage/db'
import { download } from '../storage/export'
import { Modal, Virtual } from './common'
import { kindNames } from '../analysis/model'
const CodeDiff = lazy(() => import('./Code').then((m) => ({ default: m.CodeDiff })))
async function pdf(text: string) {
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Courier)
  let page = pdf.addPage([595, 842]),
    y = 800
  for (const raw of text
    .replaceAll('→', '->')
    .replaceAll('−', '-')
    .replace(/[^\x20-\x7e\xa0-\xff\n]/g, '?')
    .split('\n')) {
    for (let i = 0; i < Math.max(raw.length, 1); i += 95) {
      if (y < 34) {
        page = pdf.addPage([595, 842])
        y = 800
      }
      page.drawText(raw.slice(i, i + 95), { x: 32, y, size: 9, font })
      y -= 14
    }
  }
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' })
}
export function Report({
  w,
  old,
  close,
  dark,
  choose,
}: {
  w: Workspace
  old: Workspace
  close: () => void
  dark: boolean
  choose: () => void
}) {
  const r = useMemo(() => report(old, w), [old, w])
  const [filter, set] = useState(''),
    [i, select] = useState(0),
    [type, kind] = useState(''),
    [error, fail] = useState('')
  const rows = r.changes.filter(
      (c) => (!type || (c.after ?? c.before)?.kind === type) && (!filter || c.status === filter),
    ),
    change = rows[i]
  const before = old.sources.find((f) => f.path === change?.before?.path),
    after = w.sources.find((f) => f.path === change?.after?.path)
  const text = reportText(r)
  return (
    <Modal title="Änderungsbericht & Code-Diff" wide close={close}>
      <div className="dialogbody lab report">
        <div className="flexrow">
          <span className="truncate">
            {old.name} → {w.name}
          </span>
          <button className="secondary" onClick={choose}>
            Basis ändern
          </button>
          <button className="secondary" onClick={() => download(new Blob([text]), 'Impact.md')}>
            Markdown
          </button>
          <button
            className="secondary"
            onClick={() => download(new Blob([JSON.stringify(r, null, 2)]), 'Impact.json')}
          >
            JSON
          </button>
          <button
            className="secondary"
            onClick={() =>
              void pdf(text)
                .then((b) => download(b, 'Impact.pdf'))
                .catch((e) => fail(String(e)))
            }
          >
            PDF
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="summarygrid">
          {[
            ['Struktur', r.changes.length],
            ['Komplexität', r.complexity.join(' → ')],
            ['Neue Befunde', r.added.length],
            ['Entfallen', r.resolved.length],
            ['Betroffene Tests', r.tests.length],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <details>
          <summary>Auswirkungen, Pakete, Befunde und Regeln</summary>
          <pre>{text.slice(text.indexOf('## Neue Befunde'))}</pre>
        </details>
        <div className="twocol">
          <select
            aria-label="Änderungsart"
            value={filter}
            onChange={(e) => {
              set(e.target.value)
              select(0)
            }}
          >
            <option value="">Alle Änderungen</option>
            {Object.entries(statusNames).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Elementtyp"
            value={type}
            onChange={(e) => {
              kind(e.target.value)
              select(0)
            }}
          >
            <option value="">Alle Elemente</option>
            {Object.entries(kindNames).map(([v, n]) => (
              <option value={v} key={v}>
                {n}
              </option>
            ))}
          </select>
        </div>
        {change ? (
          <>
            <Virtual
              items={rows}
              className="changes"
              height={38}
              render={(c, j) => (
                <button
                  onClick={() => select(j)}
                  className={'diffrow ' + c.status + (i === j ? ' active' : '')}
                >
                  <b>{statusNames[c.status]}</b>
                  <span className="truncate">{c.label}</span>
                  <small className="truncate">{(c.after ?? c.before)?.path}</small>
                </button>
              )}
            />
            <div className="changeinfo">
              <b>
                {before?.path ?? '∅'} → {after?.path ?? '∅'}
              </b>
              <p>{change.detail}</p>
            </div>
            <Suspense fallback={<p>Monaco lädt…</p>}>
              <CodeDiff before={before} after={after} dark={dark} line={change.after?.line ?? 1} />
            </Suspense>
          </>
        ) : (
          <p>Keine passenden strukturellen Änderungen.</p>
        )}
      </div>
    </Modal>
  )
}
