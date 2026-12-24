import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { commonValue } from '../lib/cssValues'
import type { ElementInfo, StylePatch } from '../lib/frameBridge'
import { computeSpacingPatch, type PaddingSide, type SpacingProperty } from '../lib/spacingDrag'
import { cn } from '../lib/utils'
import { Pressable } from './ui/pressable'

interface ActiveDrag {
  target: SpacingProperty
  initial: number
  startX: number
  startY: number
  pointerId: number
  altKey: boolean
  element: HTMLElement
}

function isHorizontalTarget(target: SpacingProperty): boolean {
  return target === 'column-gap' || target === 'padding-left' || target === 'padding-right'
}

const HANDLE_LABELS: Record<SpacingProperty, string> = {
  'column-gap': 'Drag column gap',
  'row-gap': 'Drag row gap',
  'padding-top': 'Drag top padding',
  'padding-right': 'Drag right padding',
  'padding-bottom': 'Drag bottom padding',
  'padding-left': 'Drag left padding',
}

const PADDING_SIDES: readonly { side: PaddingSide; index: number; className: string; cursor: string }[] = [
  { side: 'top', index: 0, className: 'top-0 left-1/2 h-2 w-8 -translate-x-1/2', cursor: 'cursor-ns-resize' },
  { side: 'right', index: 1, className: 'top-1/2 right-0 h-6 w-2 -translate-y-1/2', cursor: 'cursor-ew-resize' },
  { side: 'bottom', index: 2, className: 'bottom-0 left-1/2 h-2 w-8 -translate-x-1/2', cursor: 'cursor-ns-resize' },
  { side: 'left', index: 3, className: 'top-1/2 left-0 h-6 w-2 -translate-y-1/2', cursor: 'cursor-ew-resize' },
]

export function SpacingDragHandles({
  selection,
  apply,
}: {
  selection: ElementInfo[]
  apply: (styles: StylePatch) => void
}) {
  const dragRef = useRef<ActiveDrag | null>(null)
  const applyRef = useRef(apply)
  useEffect(() => {
    applyRef.current = apply
  }, [apply])

  const [active, setActive] = useState<{ target: SpacingProperty; value: number } | null>(null)

  const column = commonValue(selection, (el) => el.flexDirection.startsWith('column'))
  const gapTarget: SpacingProperty = column ? 'row-gap' : 'column-gap'
  const gapValue =
    commonValue(selection, (el) => (el.flexDirection.startsWith('column') ? el.rowGap : el.columnGap) ?? 0) ?? 0
  const paddingValues = [0, 1, 2, 3].map((index) => commonValue(selection, (el) => el.padding[index] ?? 0) ?? 0)

  const endDrag = () => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    setActive(null)
    if (drag.element.hasPointerCapture?.(drag.pointerId)) {
      drag.element.releasePointerCapture(drag.pointerId)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const drag = dragRef.current
      if (!drag) return
      event.preventDefault()
      const { patch } = computeSpacingPatch({
        target: drag.target,
        initial: drag.initial,
        delta: 0,
        altKey: drag.altKey,
        cancelled: true,
      })
      applyRef.current(patch)
      endDrag()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      endDrag()
    }
  }, [])

  const startDrag = (target: SpacingProperty, initial: number) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    const element = event.currentTarget
    element.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      target,
      initial,
      startX: event.clientX,
      startY: event.clientY,
      pointerId: event.pointerId,
      altKey: event.altKey,
      element,
    }
    setActive({ target, value: Math.max(0, Math.round(initial)) })
  }

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    drag.altKey = event.altKey
    const delta = isHorizontalTarget(drag.target) ? event.clientX - drag.startX : event.clientY - drag.startY
    const { value, patch } = computeSpacingPatch({
      target: drag.target,
      initial: drag.initial,
      delta,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
    })
    setActive({ target: drag.target, value })
    applyRef.current(patch)
  }

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || event.pointerId !== drag.pointerId) return
    endDrag()
  }

  const gapHorizontal = isHorizontalTarget(gapTarget)

  return (
    <div className="mt-2 rounded-row bg-sub p-1.5" data-spacing-handles>
      <div className="mb-1 flex items-center justify-between text-caption text-ink-faint">
        <span>Drag spacing</span>
        <span data-spacing-readout className="font-mono text-caption text-ink-soft">
          {active ? `${active.value}px` : `${gapValue}px`}
        </span>
      </div>
      <div className="relative flex h-11 items-center justify-center rounded-tag border border-dashed border-line bg-surface">
        {PADDING_SIDES.map(({ side, index, className, cursor }) => {
          const target: SpacingProperty = `padding-${side}`
          const value = paddingValues[index] ?? 0
          const isActive = active?.target === target
          return (
            <Pressable
              key={target}
              type="button"
              role="slider"
              aria-label={HANDLE_LABELS[target]}
              aria-valuemin={0}
              aria-valuenow={isActive ? active.value : value}
              data-spacing-handle={target}
              title="Drag to adjust padding (Shift: 8px, Alt: symmetric, Esc: cancel)"
              className={cn(
                'absolute rounded-full bg-line transition-colors touch-none select-none hover:bg-ink-faint focus-visible:outline-2 focus-visible:outline-brand',
                cursor,
                className,
                isActive && 'bg-brand',
              )}
              onPointerDown={startDrag(target, value)}
              onPointerMove={moveDrag}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
            />
          )
        })}
        <Pressable
          type="button"
          role="slider"
          aria-label={HANDLE_LABELS[gapTarget]}
          aria-valuemin={0}
          aria-valuenow={active?.target === gapTarget ? active.value : gapValue}
          data-spacing-handle={gapTarget}
          title="Drag to adjust gap (Shift: 8px, Esc: cancel)"
          className={cn(
            'rounded-tag border border-line bg-sub px-2 py-0.5 font-mono text-micro text-ink-soft transition-colors touch-none select-none hover:border-ink-faint hover:text-ink focus-visible:outline-2 focus-visible:outline-brand',
            gapHorizontal ? 'cursor-ew-resize' : 'cursor-ns-resize',
            active?.target === gapTarget && 'border-brand bg-paper-deep text-ink',
          )}
          onPointerDown={startDrag(gapTarget, gapValue)}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          {gapHorizontal ? '↔' : '↕'} {active?.target === gapTarget ? `${active.value}px` : `${gapValue}px`}
        </Pressable>
      </div>
    </div>
  )
}
