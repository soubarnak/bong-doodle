import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { create } from 'zustand'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { Gradient, Stop } from './gradient'
import { angleAt, centreAt, gradientCentre, positionAt, stopPoint, lineEnd, type Size } from './gradientLine'

export interface GradientOnCanvas {
  frameId: string
  selector: string
  /** the borders' widths: a gradient fills the box inside them */
  inset: readonly (number | null)[]
  gradient: Gradient
  selected: number
  select: (index: number) => void
  change: (patch: Partial<Gradient>) => void
  /** gives the stop that was at `index` when the drag began its new place */
  put: (stop: Stop, index: number) => void
  drag: (event: ReactPointerEvent, move: (event: PointerEvent) => void) => void
}

/** The gradient whose editor is open in the design panel, for the handles over its layer. */
export const useGradientOnCanvas = create<{ open: GradientOnCanvas | null }>(() => ({ open: null }))

/* screen px whatever the zoom */
const SCREEN = 'scale(calc(1 / var(--zoom, 1)))'
const at = ({ x, y }: { x: number; y: number }): CSSProperties => ({
  left: x,
  top: y,
  transform: `translate(-50%, -50%) ${SCREEN}`,
})
const knob = 'pointer-events-auto absolute touch-none rounded-pill border-solid border-white shadow-pop'

/** Over the layer being edited: a gradient's line with its stops, the handle that turns it and the one that
 *  moves its centre. The same edits as the panel's own editor, one undo step a drag. */
export function GradientHandles({ frameId, selector, size: outer }: { frameId: string; selector: string; size: Size }) {
  const t = useT()
  const open = useGradientOnCanvas((s) => (s.open?.frameId === frameId && s.open.selector === selector ? s.open : null))
  const box = useRef<HTMLDivElement>(null)
  if (!open) return null
  const { gradient: g, selected, select, change, put, drag } = open
  const [top, right, bottom, left] = [0, 1, 2, 3].map((side) => open.inset[side] ?? 0) as [
    number,
    number,
    number,
    number,
  ]
  const size = { width: Math.max(1, outer.width - left - right), height: Math.max(1, outer.height - top - bottom) }

  /* three corners tell how the box lies on screen, whatever turned or zoomed it */
  function reader() {
    const [o, x, y] = [...box.current!.querySelectorAll('[data-corner]')].map((el) => el.getBoundingClientRect())
    const ax = { x: x!.left - o!.left, y: x!.top - o!.top }
    const ay = { x: y!.left - o!.left, y: y!.top - o!.top }
    const det = ax.x * ay.y - ax.y * ay.x || 1
    return (event: PointerEvent) => {
      const dx = event.clientX - o!.left
      const dy = event.clientY - o!.top
      return { x: ((dx * ay.y - dy * ay.x) / det) * size.width, y: ((dy * ax.x - dx * ax.y) / det) * size.height }
    }
  }
  const pull = (event: ReactPointerEvent, move: (event: PointerEvent, point: { x: number; y: number }) => void) => {
    event.stopPropagation()
    event.preventDefault()
    const read = reader()
    drag(event, (moved) => move(moved, read(moved)))
  }

  const from = stopPoint(g, size, 0)
  const to = lineEnd(g, size)
  const start = g.type === 'conic' ? gradientCentre(g, size) : from
  const length = Math.hypot(to.x - start.x, to.y - start.y)
  return (
    <div
      ref={box}
      data-gradient-handles=""
      className="absolute z-[5]"
      style={{ left, top, width: size.width, height: size.height }}
    >
      <i data-corner="" className="absolute top-0 left-0" />
      <i data-corner="" className="absolute top-0 left-full" />
      <i data-corner="" className="absolute top-full left-0" />
      <div
        aria-hidden
        className="absolute origin-left bg-white shadow-[0_0_0_calc(0.5px/var(--zoom,1))_rgba(0,0,0,0.45)]"
        style={{
          left: start.x,
          top: start.y,
          width: length,
          height: 'calc(1.5px / var(--zoom, 1))',
          transform: `rotate(${Math.atan2(to.y - start.y, to.x - start.x)}rad)`,
        }}
      />
      {/* the panel's own ramp and fields do the same from the keyboard, so these take no focus from it */}
      {g.type !== 'radial' && (
        <div
          data-gradient-turn=""
          title={t('inspector.dragAngle')}
          className={cn(knob, 'size-3 cursor-grab border-2 bg-brand active:cursor-grabbing')}
          /* clear of the last stop, which sits at the line's end */
          style={{
            left: to.x,
            top: to.y,
            transform: `translate(-50%, -50%) ${SCREEN} rotate(${g.angle}deg) translateY(-20px)`,
          }}
          onPointerDown={(e) => pull(e, (event, point) => change({ angle: angleAt(g, size, point, event.shiftKey) }))}
        />
      )}
      {g.type !== 'linear' && (
        <div
          data-gradient-centre=""
          title={t('inspector.dragCenter')}
          className={cn(knob, 'size-3.5 cursor-move border-[4px] bg-brand')}
          style={at(gradientCentre(g, size))}
          onPointerDown={(e) => pull(e, (_, point) => change(centreAt(size, point)))}
        />
      )}
      {g.stops.map((stop, i) => (
        <div
          key={i}
          data-gradient-stop={i}
          title={t('inspector.stopN', { n: i + 1 })}
          className={cn(knob, 'size-4 cursor-pointer border-[2.5px]', selected === i && 'z-1 ring-2 ring-brand')}
          style={{ ...at(stopPoint(g, size, stop.position)), background: stop.color }}
          onPointerDown={(e) => {
            select(i)
            pull(e, (_, point) => put({ ...stop, position: positionAt(g, size, point, stop.position) }, i))
          }}
        />
      ))}
    </div>
  )
}
