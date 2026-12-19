import {
  useState,
  useRef,
  useLayoutEffect,
  type ReactNode,
  type ButtonHTMLAttributes,
  type CSSProperties,
} from 'react'
import {
  Network,
  Waypoints,
  Workflow,
  ArrowLeftRight,
  Component,
  MousePointerClick,
  Globe2,
  Database,
  Palette,
  PanelsTopLeft,
  ScanSearch,
  Box,
  FileCode2,
  Folder,
  Braces,
  Variable,
  SquareFunction,
  Boxes,
  FileJson,
  Code2,
  FileText,
  Atom,
  Server,
  Layers3,
  Table2,
  Diamond,
  FileType2,
  X,
  Tags,
  Hash,
  Package,
  BoxSelect,
  CircleHelp,
  Settings2,
  type LucideIcon,
} from 'lucide-react'
import { lang, type Item, type Kind } from '../analysis/model'
import type { View } from '../graph/project'
export const icons: Record<View, LucideIcon> = {
  architecture: Network,
  dependencies: Boxes,
  calls: Workflow,
  flow: ArrowLeftRight,
  components: Component,
  events: MousePointerClick,
  api: Globe2,
  database: Database,
  css: Palette,
  treemap: PanelsTopLeft,
  impact: ScanSearch,
}
export const kindIcons: Record<Kind, LucideIcon> = {
  file: FileCode2,
  folder: Folder,
  class: Box,
  interface: Braces,
  component: Atom,
  function: SquareFunction,
  parameter: Hash,
  variable: Variable,
  method: Code2,
  event: MousePointerClick,
  api: Globe2,
  selector: Tags,
  media: BoxSelect,
  property: Palette,
  table: Table2,
  element: Diamond,
  config: Settings2,
  package: Package,
  unknown: CircleHelp,
}
export const palette = {
  ui: ['#61c4fb', '#0073ad', 'Komponenten', Atom],
  store: ['#ae93ff', '#6942c7', 'Zustand', Layers3],
  api: ['#47d5ae', '#067b62', 'Dienste', Waypoints],
  util: ['#efb766', '#945b00', 'Hilfsfunktionen', Braces],
  types: ['#f394b9', '#b23272', 'Typen', FileType2],
  file: ['#8da7ff', '#345aca', 'Code', FileCode2],
  db: ['#5acdd9', '#0d7188', 'Daten', Database],
  style: ['#ec90de', '#913383', 'Styles', Palette],
  config: ['#a4aabc', '#495777', 'Konfiguration', FileJson],
  server: ['#efb766', '#945b00', 'Backend', Server],
  default: ['#a4abba', '#4c5766', 'Sonstige', FileText],
} as const
export function category(n: Item): keyof typeof palette {
  const l = lang(n.path),
    path = '/' + n.path.toLowerCase()
  if (n.kind === 'component') return 'ui'
  if (n.kind === 'api') return 'api'
  if (n.kind === 'table') return 'db'
  if (n.kind === 'package') return 'config'
  if (n.kind === 'unknown') return 'default'
  if (n.kind === 'interface') return 'types'
  if (['selector', 'property', 'media'].includes(n.kind)) return 'style'
  if (/\/(store|stores|state|context|redux)\//.test(path)) return 'store'
  if (/\/(api|service|services|network)\//.test(path)) return 'api'
  if (/\/(utils?|helpers?|shared|lib)\//.test(path)) return 'util'
  if (/\/(types?|models?|interfaces)\//.test(path)) return 'types'
  if (['TSX', 'JSX', 'Vue', 'Svelte'].includes(l) || path.includes('/components/')) return 'ui'
  if (['CSS', 'SCSS'].includes(l)) return 'style'
  if (['YAML', 'JSON', 'TOML'].includes(l)) return 'config'
  if (l === 'SQL') return 'db'
  if (l === 'Python') return 'server'
  return 'file'
}
export function Glyph({ n, size = 16 }: { n: Item; size?: number }) {
  const cat = palette[category(n)],
    C = n.kind === 'file' ? cat[3] : kindIcons[n.kind]
  return <C size={size} style={{ '--fg': cat[0], '--day': cat[1] } as CSSProperties} className="glyph" />
}
export function IconButton({
  title,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button type="button" className="iconbtn" aria-label={title} title={title} {...rest}>
      {children}
    </button>
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'modal wide' : 'modal'}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalin">
        <div className="modalbar">
          <h2>{title}</h2>
          <IconButton title="Schließen" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Virtual<T>({
  items,
  render,
  height = 32,
  className = '',
}: {
  items: T[]
  render: (v: T, i: number) => ReactNode
  height?: number
  className?: string
}) {
  const container = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0),
    [size, setSize] = useState(500)
  useLayoutEffect(() => {
    const el = container.current!
    const ro = new ResizeObserver(() => setSize(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const start = Math.max(0, Math.min(items.length - 1, Math.floor(top / height) - 5))
  return (
    <div
      ref={container}
      className={'virtual ' + className}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: items.length * height, position: 'relative' }}>
        {items.slice(start, start + Math.ceil(size / height) + 12).map((v, i) => (
          <div
            key={i + start}
            style={{ position: 'absolute', top: (i + start) * height, width: '100%', height }}
          >
            {render(v, i + start)}
          </div>
        ))}
      </div>
    </div>
  )
}
export type LinkAction = (n: Item, line?: number) => void
export type Nav = {
  pick: LinkAction
  code: LinkAction
  impact: (n: Item) => void
  context: (n: Item, x: number, y: number) => void
}
