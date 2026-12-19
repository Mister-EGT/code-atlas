import { useEffect, useState } from 'react'
import { store, type Workspace } from '../storage/db'
import { download } from '../storage/export'
import { backup, restoreBackup, asInput } from '../storage/backup'
import { defaults, type Imported } from '../storage/import'
import { job, cacheBudget } from '../analysis/pipeline'
import { Modal, Virtual } from './common'
import { lang } from '../analysis/model'
import { coverage } from './coverage'
export function Projects({
  w,
  close,
  update,
  select,
  save,
  compare,
  auto,
  toggle,
}: {
  w: Workspace
  close: () => void
  update: (d: Imported, previous?: Workspace) => void
  select: (w: Workspace) => void
  save: (w: Workspace) => Promise<void>
  compare: (w: Workspace) => void
  auto: boolean
  toggle: () => void
}) {
  const [keys, refresh] = useState<string[]>([]),
    [message, say] = useState(''),
    [name, rename] = useState(w.name)
  const [profile, mode] = useState(w.profile ?? 'standard'),
    [rules, change] = useState(w.options?.rules ?? defaults),
    [budget, setBudget] = useState(cacheBudget() / 1048576),
    [stats, info] = useState('')
  const [remove, mark] = useState(new Set<string>()),
    [prefix, dir] = useState(''),
    [q, filter] = useState(''),
    [busy, wait] = useState<AbortController | null>(null)
  const settings = {
    ...asInput(w),
    name: name.trim() || w.name,
    profile,
    options: { mode: 'local' as const, gitignore: true, ...w.options, rules },
  }
  const prune = async () => {
    localStorage.setItem('budget', String(budget))
    const s = await store.prune(cacheBudget())
    info(
      s.count +
        ' Einträge · ca. ' +
        (s.size / 1048576).toFixed(1) +
        ' MiB · ' +
        s.removed +
        ' bereinigt',
    )
  }
  useEffect(() => {
    void store
      .list()
      .then(refresh)
      .catch((e) => say(String(e)))
    void prune().catch((e) => say(String(e)))
  }, [])
  async function snapshot() {
    const date = Date.now(),
      key = settings.name + ' · ' + new Date(date).toISOString()
    await save({ ...w, ...settings, key, date })
    refresh(await store.list())
    say('Projektstand gespeichert.')
  }
  const onClose = () => {
    busy?.abort()
    close()
  }
  async function merge(files: File[], git = false, folder = false) {
    const ac = new AbortController()
    wait(ac)
    say('')
    try {
      const project = await job<Imported>(
        { type: 'load', opt: { ...settings.options, mode: git ? 'github' : 'local', files } },
        ac.signal,
        (i, n, p) => say(i + ' / ' + n + ' · ' + p),
      )
      const original = new Map(w.sources.filter((s) => !remove.has(s.path)).map((s) => [s.path, s]))
      if (!git)
        for (const f of project.sources) {
          const targets = w.sources.filter((s) => s.path === f.path || s.path.endsWith('/' + f.path))
          if (!folder && !prefix && targets.length > 1 && !original.has(f.path))
            throw Error('Mehrdeutige Datei ' + f.path + '. Bitte Zielordner angeben.')
          const path = folder
            ? f.path
            : prefix
              ? prefix.replace(/\/$/, '') + '/' + f.path
              : original.has(f.path)
                ? f.path
                : (targets[0]?.path ?? f.path)
          if (/(^|\/)(?:\.{1,2}|\.git)(\/|$)|^\/|[\\:\0]/.test(path))
            throw Error('Ungültiger Zielordner.')
          original.set(path, { ...f, path })
        }
      const sources = git ? project.sources : [...original.values()]
      if (
        sources.length > 15000 ||
        sources.reduce((s, f) => s + new TextEncoder().encode(f.code).length, 0) > 96 * 1048576
      )
        throw Error('Gesamtprojekt über Importbudget.')
      update(
        {
          ...settings,
          sources,
          omissions: project.omissions,
          skipped: project.skipped,
          ref: git ? project.ref : w.ref,
        },
        w,
      )
    } catch (e) {
      if (!ac.signal.aborted) say(String(e))
    } finally {
      wait(null)
    }
  }
  const visible = w.graph.items.filter(
    (n) => n.kind === 'file' && n.path.toLowerCase().includes(q.toLowerCase()),
  )
  const byProject = new Map<string, string[]>()
  for (const k of keys.toReversed()) {
    const p = k.split(' · ').slice(0, -1).join(' · ')
    if (!byProject.has(p)) byProject.set(p, [])
    byProject.get(p)!.push(k)
  }
  return (
    <Modal title="Projekte und Snapshots" wide close={onClose}>
      <div className="dialogbody lab">
        <div className="twocol">
          <label>
            Projektname
            <input value={name} onChange={(e) => rename(e.target.value)} />
          </label>
          <label>
            Analyseprofil
            <select value={profile} onChange={(e) => mode(e.target.value as typeof profile)}>
              <option value="standard">Standard · AST</option>
              <option value="semantic">Vertieft · TypeScript Compiler</option>
            </select>
          </label>
        </div>
        <div className="flexrow">
          <button className="primary" onClick={() => void snapshot().catch((e) => say(String(e)))}>
            Snapshot speichern
          </button>
          <button
            className="secondary"
            onClick={() =>
              update({ ...settings, sources: w.sources.filter((f) => !remove.has(f.path)) }, w)
            }
            disabled={!!busy || remove.size === w.sources.length}
          >
            {remove.size ? remove.size + ' entfernen und analysieren' : 'Neu analysieren'}
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={auto} onChange={toggle} />
          Bei Aktualisierungen beide Stände lokal speichern
        </label>
        {message && <p role="status">{message}</p>}
        {busy && (
          <button
            className="secondary"
            onClick={() => {
              busy.abort()
              say('Abgebrochen')
            }}
          >
            Abbrechen
          </button>
        )}
        <small>
          {w.graph.semantic} · {w.sources.length} Dateien · {w.skipped ?? 0} übersprungen
        </small>
        <details open>
          <summary>Versionshistorie · {keys.length} Stände</summary>
          {!keys.length && <p>Noch kein gespeicherter Projektstand.</p>}
          {[...byProject].map(([project, keys]) => (
            <div key={project} className="versionlist">
              <b>{project}</b>
              {keys.map((key) => (
                <div className="flexrow" key={key}>
                  <small>{new Date(key.split(' · ').at(-1)!).toLocaleString('de-DE')}</small>
                  {['Öffnen', 'Vergleichen', 'Löschen'].map((action, i) => (
                    <button
                      key={i}
                      className="secondary"
                      onClick={() =>
                        void (async () => {
                          if (!i || i === 1) {
                            const data = await store.read(key)
                            if (data) (i ? compare : select)(data)
                          } else if (confirm('Diesen gespeicherten Stand löschen?')) {
                            await store.remove(key)
                            refresh(await store.list())
                            if (localStorage.getItem('last') === key) localStorage.removeItem('last')
                          }
                        })().catch((e) => say(String(e)))
                      }
                    >
                      {action}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </details>
        <details>
          <summary>Dateien und Ausschlüsse bearbeiten</summary>
          <p>
            Häkchen markieren Dateien zum Entfernen. Beim Ergänzen werden gleichnamige Dateien nur bei
            eindeutiger Zuordnung ersetzt. Ordner behalten ihre relativen Pfade.
          </p>
          <input
            aria-label="Dateiliste filtern"
            value={q}
            placeholder="Pfad filtern"
            onChange={(e) => filter(e.target.value)}
          />
          <Virtual
            className="issuepick"
            items={visible}
            height={42}
            render={(f) => (
              <label className="check">
                <input
                  type="checkbox"
                  checked={remove.has(f.path)}
                  onChange={() => {
                    const s = new Set(remove)
                    if (s.has(f.path)) s.delete(f.path)
                    else s.add(f.path)
                    mark(s)
                  }}
                />
                <span className="truncate">
                  {f.path} · {lang(f.path)} · {coverage[f.coverage ?? 'text']}
                </span>
              </label>
            )}
          />
          <label>
            Zielordner für Einzeldateien
            <input value={prefix} onChange={(e) => dir(e.target.value)} placeholder="Automatisch" />
          </label>
          <label>
            Mehrere Dateien hinzufügen oder aktualisieren
            <input
              type="file"
              multiple
              disabled={!!busy}
              onChange={(e) => {
                if (e.target.files?.length) void merge([...e.target.files])
                e.target.value = ''
              }}
            />
          </label>
          <label>
            Ordner einlesen und zusammenführen
            <input
              type="file"
              multiple
              {...{ webkitdirectory: '' }}
              disabled={!!busy}
              onChange={(e) => {
                if (e.target.files?.length) void merge([...e.target.files], false, true)
                e.target.value = ''
              }}
            />
          </label>
          <label>
            Ausschlüsse für weitere Importe
            <textarea rows={5} value={rules} onChange={(e) => change(e.target.value)} />
          </label>
          {settings.options.mode === 'github' && (
            <button className="secondary" disabled={!!busy} onClick={() => void merge([], true)}>
              GitHub-Stand erneut laden · {settings.options.ref || 'HEAD'}
            </button>
          )}
        </details>
        <details>
          <summary>Importprotokoll · {w.omissions?.length ?? 0} Einträge</summary>
          <Virtual
            className="issuepick"
            items={w.omissions ?? []}
            height={35}
            render={(entry) => (
              <div className="truncate" title={entry.path}>
                {entry.reason} · {entry.path}
              </div>
            )}
          />
        </details>
        <details>
          <summary>Backup und Transfer</summary>
          <p>
            Enthält den Quelltext dieses Stands, die Regeln und das Analyseprofil im Klartext. Beim
            Einlesen wird alles lokal neu analysiert.
          </p>
          <button
            className="secondary"
            onClick={() =>
              download(
                new Blob([backup({ ...w, ...settings })], { type: 'application/json' }),
                'Code-Atlas.backup.json',
              )
            }
          >
            Backup herunterladen
          </button>
          <label>
            Backup öffnen
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (!f) return
                if (f.size > 208 * 1048576) return say('Sicherung zu groß.')
                void f
                  .text()
                  .then(restoreBackup)
                  .then((data) => update(data))
                  .catch((e) => say(String(e)))
              }}
            />
          </label>
        </details>
        <details>
          <summary>Parser- und Suchcache</summary>
          <p>{stats}</p>
          <label>
            Budget in MiB · 8 bis 1024
            <input
              type="number"
              min="8"
              max="1024"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
            />
          </label>
          <button className="secondary" onClick={() => void prune().catch((e) => say(String(e)))}>
            Budget anwenden und bereinigen
          </button>
        </details>
      </div>
    </Modal>
  )
}
