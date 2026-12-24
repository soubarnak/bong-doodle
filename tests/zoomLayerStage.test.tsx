// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Stage } from '../src/components/Stage'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { useStore } from '../src/lib/store'
import { useCamera } from '../src/lib/camera'
import { DEFAULT_ZOOM_SETTLE_MS } from '../src/lib/zoomGesture'

vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root | null = null
let rafQueue: FrameRequestCallback[] = []

function mountStage() {
  useStore.getState().setCanvas({ id: 'c-zoom-layer', name: 'Zoom Layer Test', frames: [], createdAt: 1, updatedAt: 1 })
  useCamera.setState({ viewport: { x: 0, y: 0, zoom: 1 }, source: 'reset' })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root!.render(
      <TooltipProvider>
        <Stage onAddFrame={() => {}} hideTools />
      </TooltipProvider>,
    )
  })
  const stage = host.querySelector('.stage') as HTMLElement
  const world = host.querySelector('.world') as HTMLElement
  return { stage, world }
}

function flushRaf() {
  const callbacks = rafQueue.splice(0)
  for (const cb of callbacks) cb(performance.now())
}

function dispatchPinchWheel(stage: HTMLElement, deltaY: number, clientX = 200, clientY = 150) {
  act(() => {
    const event = new WheelEvent('wheel', {
      deltaY,
      clientX,
      clientY,
      bubbles: true,
      cancelable: true,
    })
    // happy-dom's WheelEvent constructor ignores ctrlKey in the init dict.
    if (!event.ctrlKey) Object.defineProperty(event, 'ctrlKey', { value: true })
    stage.dispatchEvent(event)
    flushRaf()
  })
}

function dispatchPanWheel(stage: HTMLElement, deltaX: number, deltaY: number) {
  act(() => {
    const event = new WheelEvent('wheel', {
      deltaX,
      deltaY,
      bubbles: true,
      cancelable: true,
    })
    stage.dispatchEvent(event)
    flushRaf()
  })
}

describe('Stage zoomLayer wiring (AC-6)', () => {
  beforeEach(() => {
    rafQueue = []
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    if (root) {
      act(() => root!.unmount())
      root = null
    }
    host?.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('promotes the world layer during active wheel zoom and clears it after settle', () => {
    const { stage, world } = mountStage()

    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)

    dispatchPinchWheel(stage, -20)
    expect(world.style.willChange).toBe('transform')
    expect(world.getAttribute('data-zooming')).toBe('true')

    // Keep the gesture active across multiple ticks.
    act(() => {
      vi.advanceTimersByTime(DEFAULT_ZOOM_SETTLE_MS / 2)
    })
    dispatchPinchWheel(stage, -20)
    expect(world.style.willChange).toBe('transform')
    expect(world.getAttribute('data-zooming')).toBe('true')

    // Settle after the idle window elapses.
    act(() => {
      vi.advanceTimersByTime(DEFAULT_ZOOM_SETTLE_MS)
    })
    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)
  })

  it('promotes the world layer during active wheel pan and clears it after settle', () => {
    const { stage, world } = mountStage()

    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)

    dispatchPanWheel(stage, 32, 24)
    expect(world.style.willChange).toBe('transform')
    expect(world.getAttribute('data-zooming')).toBe('true')

    act(() => {
      vi.advanceTimersByTime(DEFAULT_ZOOM_SETTLE_MS)
    })
    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)
  })

  it('clears world layer promotion when unmounted during an active zoom gesture', () => {
    const { stage, world } = mountStage()

    dispatchPinchWheel(stage, -20)
    expect(world.style.willChange).toBe('transform')
    expect(world.getAttribute('data-zooming')).toBe('true')

    act(() => {
      root!.unmount()
      root = null
    })
    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)
  })
})
