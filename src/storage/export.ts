import {
  indexGraph,
  relNames,
  certNames,
  lang,
  dir,
  lookup,
  type Edge,
  type Item,
  type Graph,
} from '../analysis/model'
import type { Visual } from '../graph/project'
import type { Workspace } from './db'
const xml = (s: string) =>
  s
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const md = (s: string) => s.replace(/[\r\n]/g, ' ').replace(/([\\`|*_~[\]<>])/g, '\\$1')
const label = (s: string) => s.replace(/[^\p{L}\d _./-]/gu, ' ').slice(0, 100)
function cell(s: string | number) {
  const val = String(s).replaceAll('"', '""')
  return '"' + (/^[\s]*[=@+\-]/.test(val) ? "'" : '') + val + '"'
}
export function csv(g: Graph) {
  return (
    '\ufeff' +
    [
      ['Quelle', 'Ziel', 'Typ', 'Sicherheit', 'Datei', 'Zeile', 'Detail'],
      ...g.edges.map((e) => [e.from, e.to, e.type, e.confidence, e.path, e.line, e.label ?? '']),
    ]
      .map((row) => row.map(cell).join(','))
      .join('\r\n')
  )
}
export function graphml(g: Graph) {
  const ids = new Map(g.items.map((n, i) => [n.id, 'v' + i]))
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">',
    ...['key', 'name', 'kind', 'path', 'line', 'relation', 'confidence', 'parent'].map(
      (k) => `<key id="k_${k}" for="all" attr.name="${k}" attr.type="string"/>`,
    ),
    '<graph id="architecture" edgedefault="directed">',
    ...g.items.map(
      (n) =>
        `<node id="${ids.get(n.id)}"><data key="k_key">${xml(n.id)}</data><data key="k_name">${xml(n.name)}</data><data key="k_kind">${n.kind}</data><data key="k_path">${xml(n.path)}</data><data key="k_line">${n.line}</data><data key="k_parent">${xml(n.parent ?? '')}</data></node>`,
    ),
    ...g.edges.map(
      (e, i) =>
        `<edge id="e${i}" source="${ids.get(e.from)}" target="${ids.get(e.to)}"><data key="k_relation">${e.type}</data><data key="k_confidence">${e.confidence}</data><data key="k_path">${xml(e.path)}</data><data key="k_line">${e.line}</data></edge>`,
    ),
    '</graph></graphml>',
  ].join('\n')
}
export function mermaid(nodes: Item[], edges: Edge[]) {
  const ids = new Map(nodes.map((n, i) => [n.id, 'v' + i]))
  return [
    'flowchart TD',
    ...nodes.map((n) => `  ${ids.get(n.id)}["${label(n.name)}"]`),
    ...edges
      .filter((e) => ids.has(e.from) && ids.has(e.to))
      .map(
        (e) =>
          `  ${ids.get(e.from)} ${e.confidence === 'exact' ? '-->' : '-.->'}|${relNames[e.type]} · ${certNames[e.confidence]}| ${ids.get(e.to)}`,
      ),
  ].join('\n')
}
export function markdown(w: Workspace, v: Visual) {
  const g = w.graph,
    idx = indexGraph(g)
  const files = g.items.filter((n) => n.kind === 'file'),
    modules = lookup(files, (n) => dir(n.path) || '.')
  const parts = [
    '# ' + md(w.name),
    '',
    new Date(w.date).toLocaleString('de-DE') + ' · lokale statische Analyse',
    '',
    files.length +
      ' Dateien, ' +
      files.reduce((s, n) => s + n.end, 0) +
      ' physische Zeilen, ' +
      g.edges.length +
      ' Referenzen.',
    '',
    '## Projektprofil',
    '',
    ...Object.entries({
      Sprachen: g.info.languages,
      Frameworks: g.info.frameworks,
      Build: g.info.tools,
      Paketmanager: g.info.managers,
      Einstiege: g.info.entries,
      Konfiguration: g.info.configs,
    }).map(([k, arr]) => '- ' + k + ' | ' + (arr.map(md).join(', ') || 'Kein Treffer')),
    '',
    '## Aktuelle Kartenansicht',
    '',
    '```mermaid',
    mermaid(v.nodes, v.edges),
    '```',
    '',
    'Durchgezogene Pfeile bezeichnen statisch aufgelöste Ziele. Gepunktete Pfeile kennzeichnen Unsicherheit. Die Karte kann gefiltert sein.',
    '',
    '## Module und Schnittstellen',
    '',
  ]
  for (const [name, children] of modules) {
    const imported = new Set<string>()
    for (const n of children)
      for (const e of idx.outgoing.get(n.id) ?? []) if (e.type === 'imports') imported.add(e.to)
    parts.push(
      '### ' + md(name),
      '',
      children.length + ' Dateien mit ' + children.reduce((s, n) => s + n.end, 0) + ' Zeilen.',
      '',
      'Importziele | ' + ([...imported].map(md).join(', ') || 'Keine erkannt'),
      '',
      '| Datei | Sprache | Zeilen | Komplexität | Exporte |',
      '| --- | --- | ---: | ---: | --- |',
    )
    for (const n of children) {
      const symbols = idx.children.get(n.id) || []
      parts.push(
        '| ' +
          [
            md(n.name),
            lang(n.path),
            n.end,
            n.cost,
            symbols
              .filter((s) => s.exported)
              .map((s) => md(s.name))
              .join(', '),
          ].join(' | ') +
          ' |',
      )
    }
    parts.push('')
    for (const n of children)
      for (const child of idx.children.get(n.id) ?? [])
        if (child.doc)
          parts.push(
            '- ' + md(n.path) + ' L' + child.line + ' · ' + md(child.name) + ' · ' + md(child.doc),
          )
    parts.push('')
  }
  parts.push(
    '## Abhängigkeiten',
    '',
    ...g.edges
      .filter((e) => ['imports', 'declares', 'requests', 'handles', 'query', 'foreign'].includes(e.type))
      .map(
        (e) =>
          '- ' +
          md(e.path) +
          ' L' +
          e.line +
          ' · ' +
          relNames[e.type] +
          ' → ' +
          md(e.to) +
          ' (' +
          certNames[e.confidence] +
          ')',
      ),
    '',
    '## Prüfpunkte',
    '',
    ...g.findings.map(
      (f) =>
        '- ' +
        md(idx.nodes.get(f.id)?.path || '') +
        ' L' +
        f.line +
        ' · ' +
        md(f.title) +
        ' · ' +
        md(f.detail),
    ),
    '',
    'Die Komplexität ist eine syntaktische Näherung. Dynamische Aufrufe, unbekannte Laufzeitkonfigurationen und nicht importierte Dateien können fehlen.',
  )
  return parts.join('\n')
}
export function svgText() {
  const svg = document.querySelector<SVGSVGElement>('svg.map')?.cloneNode(true) as
    SVGSVGElement | undefined
  if (!svg) throw Error('Bitte zuerst die Karte öffnen.')
  const extent = svg.dataset.extent!
  const [, , width, height] = extent.split(' ').map(Number)
  svg.setAttribute('viewBox', extent)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.querySelectorAll('[data-layer] [display="none"]').forEach((n) => n.removeAttribute('display'))
  svg.querySelector('[data-layer]')?.removeAttribute('transform')
  const rect = document.createElementNS(svg.namespaceURI, 'rect')
  ;['x', 'y', 'width', 'height'].forEach((a, i) => rect.setAttribute(a, extent.split(' ')[i]))
  rect.setAttribute('fill', svg.dataset.bg!)
  svg.prepend(rect)
  return { text: new XMLSerializer().serializeToString(svg), width, height }
}
async function raster(svg: Blob, w: number, h: number) {
  const url = URL.createObjectURL(svg)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas'),
      scale = Math.min(2, 4096 / Math.max(w, h))
    canvas.width = Math.ceil(w * scale)
    canvas.height = Math.ceil(h * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG nicht möglich.'))), 'image/png'),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}
export const formats = {
  svg: 'SVG',
  png: 'PNG',
  pdf: 'PDF',
  mmd: 'Mermaid',
  md: 'Markdown',
  graphml: 'GraphML',
  json: 'JSON',
  csv: 'CSV',
}
export type Format = keyof typeof formats
export async function make(format: Format, w: Workspace, v: Visual) {
  if (['svg', 'png', 'pdf'].includes(format)) {
    const { text, width, height } = svgText()
    const svg = new Blob([text], { type: 'image/svg+xml;charset=utf-8' })
    if (format === 'svg') return svg
    const png = await raster(svg, width, height)
    if (format === 'png') return png
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.create()
    const img = await pdf.embedPng(await png.arrayBuffer())
    const page = pdf.addPage(width >= height ? [841.89, 595.28] : [595.28, 841.89])
    const dim = img.scaleToFit(page.getWidth() - 40, page.getHeight() - 40)
    page.drawImage(img, {
      ...dim,
      x: (page.getWidth() - dim.width) / 2,
      y: (page.getHeight() - dim.height) / 2,
    })
    return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' })
  }
  const g = w.graph
  const text =
    format === 'md'
      ? markdown(w, v)
      : format === 'csv'
        ? csv(g)
        : format === 'mmd'
          ? mermaid(v.nodes, v.edges)
          : format === 'graphml'
            ? graphml(g)
            : JSON.stringify({ name: w.name, ...g }, null, 2)
  return new Blob([text], {
    type:
      (
        {
          md: 'text/markdown',
          mmd: 'text/plain',
          graphml: 'application/xml',
          json: 'application/json',
          csv: 'text/csv',
        } as Record<string, string>
      )[format] + ';charset=utf-8',
  })
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[\\/:?*"<>|]+/g, '-')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
