import { store } from '../storage/db'
import { compare as changesBetween } from '../analysis/inspect'
import { Report } from './Report'
import { Projects } from './Projects'
import { Explore, Rules, Handoff } from './Explore'
import {
  ImportDialog,
  Workspaces,
  Filters,
  Find,
  ExportDialog,
  Assistant,
  type Dialog,
  type Action,
} from './Dialogs'
const Control = lazy(() => import('./Control'))
import type { useNavigation } from './useNavigation'
import type { useTabs } from './useTabs'
import type { usePanels } from './usePanels'
import type { useProject } from './useProject'
import type { Index, Finding } from '../analysis/model'
import type { Visual } from '../graph/project'
import { lazy, Suspense } from 'react'
import { Modal } from './common'
import { demo } from '../demo'
import { first } from './useTabs'
export interface Session {
  idx: Index | null
  visual: Visual | null
  issues: Finding[]
  navigation: ReturnType<typeof useNavigation>
  tabs: ReturnType<typeof useTabs>
  panel: ReturnType<typeof usePanels>
  project: ReturnType<typeof useProject>
  dark: boolean
  open: (dialog: Dialog | null) => void
}
export function DialogHost({
  dialog,
  open,
  project,
  panel,
  tabs,
  idx,
  visual,
  commands,
  navigation,
  issues,
  dark,
}: Session & { dialog: Dialog; commands: Action[] }) {
  const {
    w,
    old,
    rules,
    setRules,
    say,
    replacePath,
    load,
    initialize,
    save,
    autoSave,
    saveAuto,
    setOld,
  } = project
  const { setOptions, setTabs, setOpt, activate, active, ids, mode, opt, serialize } = tabs
  const { B } = panel
  const { show, nav, subset } = navigation
  const close = () => open(null)
  const selected = ids.at(-1) ?? ''
  const node = idx?.nodes.get(selected) ?? visual?.nodes.find((n) => n.id === selected)
  const context = w && idx ? { w, idx, ids, close, nav, subset } : null
  const short = (v: string) => v.replaceAll('Ctrl', 'Strg')
  return (
    <>
      {' '}
      {(dialog === 'import' || dialog === 'compare') && (
        <ImportDialog
          close={close}
          compare={dialog === 'compare'}
          load={(o) => void load(o, dialog === 'compare')}
          openSaved={(p) => {
            if (dialog === 'compare') {
              show('architecture')
              setOptions({ detail: 'files', folder: '', expanded: [] })
              setOld(p)
              B('compare')
              setTabs((ts) => ts.filter((t) => !t.old))
              if (active.old) activate(first.id)
            } else {
              initialize(p)
              localStorage.setItem('last', p.key)
            }
            close()
          }}
        />
      )}
      {w && idx && visual && (
        <>
          {context && dialog === 'control' && (
            <Suspense fallback={<div className="toast">Kontrollfluss lädt…</div>}>
              <Control {...context} />
            </Suspense>
          )}
          {context && (dialog === 'paths' || dialog === 'query') && (
            <Explore {...context} graphQuery={dialog === 'query'} />
          )}
          {context && dialog === 'handoff' && <Handoff {...context} issues={issues} />}
          {context && dialog === 'rules' && (
            <Rules
              {...context}
              rules={rules}
              apply={(next) => {
                setRules(next)
                close()
                say('Regeln aktiv · Mit dem Projektstand speichern')
              }}
            />
          )}
          {dialog === 'projects' && (
            <Projects
              w={{ ...w, rules }}
              close={close}
              update={(d, p) => {
                replacePath.current = d.sources[0].path
                void load(d, false, p)
              }}
              select={(p) => {
                initialize(p)
                localStorage.setItem('last', p.key)
              }}
              save={async (p) => {
                await store.save({
                  ...p,
                  preferences: { selected, mode, opt: JSON.stringify(opt), tabs: serialize() },
                })
              }}
              compare={(p) => {
                setOld(p)
                open('report')
              }}
              auto={autoSave}
              toggle={() => {
                localStorage.setItem('autoSnapshot', String(!autoSave))
                saveAuto(!autoSave)
              }}
            />
          )}
          {dialog === 'report' && old && (
            <Report
              w={{ ...w, rules }}
              old={old}
              close={close}
              dark={dark}
              choose={() => open('compare')}
            />
          )}
          {dialog === 'workspaces' && (
            <Workspaces
              close={close}
              w={w}
              open={(p) => {
                initialize(p)
                localStorage.setItem('last', p.key)
              }}
              save={save}
              demo={() => load(demo)}
            />
          )}
          {(dialog === 'search' || dialog === 'commands') && (
            <Find
              close={close}
              w={w}
              idx={idx}
              nav={nav}
              actions={commands}
              commands={dialog === 'commands'}
            />
          )}
          {dialog === 'filters' && <Filters close={close} opt={opt} apply={setOpt} />}
          {dialog === 'export' && <ExportDialog close={close} w={w} v={visual} />}
          {dialog === 'assistant' && (
            <Assistant
              close={close}
              w={w}
              idx={idx}
              n={node}
              extra={{
                rules,
                violations: issues.slice(0, 20),
                path: opt.trace?.slice(0, 40),
                changes: old
                  ? changesBetween(old, w)
                      .slice(0, 25)
                      .map((c) => ({
                        status: c.status,
                        label: c.label,
                        path: (c.after ?? c.before)?.path,
                        line: (c.after ?? c.before)?.line,
                      }))
                  : undefined,
              }}
            />
          )}
          {dialog === 'help' && (
            <Modal close={close} title="Code Atlas 1.1.0 · Bedienung">
              <div className="dialogbody help">
                <p>
                  Ziehe die Karte oder einzelne Knoten. Zoome mit Mausrad oder zwei Fingern. Ein
                  Doppelklick öffnet Dateien in der Karte oder Symbole im Quellcode. Rechtsklick oder
                  langes Drücken öffnet das Kontextmenü.
                </p>
                <p>
                  Mit Strg oder Umschalt lassen sich mehrere Knoten auswählen. Mit dem Auswahlwerkzeug
                  kannst du ein Rechteck ziehen. Auf kleinen Bildschirmen öffnet der Schalter rechts oben
                  den Inspektor zur Auswahl.
                </p>
                <p>
                  Die Standardkarte zeigt verknüpfte Dateien. Unter „Filter“ lassen sich isolierte
                  Elemente einblenden. Eine durchgezogene Linie steht für einen statischen Beleg, Striche
                  für eine wahrscheinliche Zuordnung und Punkte für offene Ziele.
                </p>
                {commands
                  .filter((a) => a.key)
                  .map((a) => (
                    <div className="shortcut" key={a.label}>
                      {a.label}
                      <kbd>{short(a.key!)}</kbd>
                    </div>
                  ))}
                <div className="shortcut">
                  Projektleiste / Analysepanel<kbd>Strg+B / Strg+J</kbd>
                </div>
              </div>
            </Modal>
          )}
        </>
      )}
    </>
  )
}
