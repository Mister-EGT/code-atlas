import { useEffect, useState, type PointerEvent as Ptr } from 'react'
import type { Panel } from './Inspector'
const sizeFromStorage = (key: string, value: number) =>
  Number(localStorage.getItem('size-' + key)) || value
export function usePanels() {
  const [quick, setQuick] = useState(false)
  const [small, setSmall] = useState(innerWidth <= 1050)
  const [left, L] = useState(innerWidth > 1050),
    [right, R] = useState(innerWidth > 1050)
  const [full, F] = useState(false),
    [tab, B] = useState<Panel | null>(null)
  const [widths, width] = useState({
    left: sizeFromStorage('left', 226),
    right: sizeFromStorage('right', 296),
    bottom: sizeFromStorage('bottom', 220),
  })
  useEffect(() => {
    function resize() {
      const s = innerWidth <= 1050
      if (s !== small) {
        setSmall(s)
        L(!s)
        R(!s)
      }
    }
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [small])
  function drag(which: keyof typeof widths, e: Ptr<HTMLDivElement>) {
    e.preventDefault()
    const min = which === 'bottom' ? 125 : which === 'left' ? 180 : 252
    const max =
      which === 'bottom'
        ? innerHeight * 0.63
        : which === 'left'
          ? Math.min(390, innerWidth * 0.3)
          : Math.min(510, innerWidth * 0.39)
    const change = (p: PointerEvent) => {
      const delta =
        which === 'bottom'
          ? e.clientY - p.clientY
          : (p.clientX - e.clientX) * (which === 'left' ? 1 : -1)
      const v = Math.max(min, Math.min(max, widths[which] + delta))
      width({ ...widths, [which]: v })
      localStorage.setItem('size-' + which, String(v))
    }
    const end = () => {
      removeEventListener('pointermove', change)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
    addEventListener('pointermove', change)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
  }
  return { quick, setQuick, small, left, L, right, R, full, F, tab, B, widths, drag }
}
