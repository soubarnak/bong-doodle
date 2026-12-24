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
let root: Root
let rafQueue: FrameRequestCallback[] = []

function mountStage() {
  useStore.getState().setCanvas({ id: 'c-zoom', name: 'Zoom Test', frames: [], createdAt: 1, updatedAt: 1 })
  useCamera.setState({ viewport: { x: 0, y: 0, zoom: 1 }, source: 'reset' })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(
      <TooltipProvider>
        <Stage onAddFrame={() => {}} hideTools />
      </TooltipProvider>,
    )
  })
  const stage = host.querySelector('.stage') as HTMLElement
  const world = host.querySelector('.world') as HTMLElement
  const labelLayer = world.nextElementSibling as HTMLElement
  return { stage, world, labelLayer }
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

describe('Stage zoomGesture wiring', () => {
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
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('applies --zoom promptly on mount and on discrete setViewport calls', () => {
    const { stage } = mountStage()

    expect(stage.style.getPropertyValue('--zoom')).toBe('1')

    act(() => {
      useStore.getState().setViewport({ x: 40, y: -20, zoom: 2 })
    })

    expect(stage.style.getPropertyValue('--zoom')).toBe('2')
  })

  it('defers stage --zoom updates during a continuous wheel zoom burst while updating world transform and label layer immediately', () => {
    const { stage, world, labelLayer } = mountStage()
    // Sanity check that we grabbed the FrameLabelLayer overlay element.
    expect(labelLayer.style.getPropertyValue('--vx')).toMatch(/px$/)

    const originalSetProperty = stage.style.setProperty.bind(stage.style)
    const stageZoomWrites: string[] = []
    vi.spyOn(stage.style, 'setProperty').mockImplementation((prop, value, priority) => {
      if (prop === '--zoom') stageZoomWrites.push(String(value))
      return originalSetProperty(prop, value, priority)
    })

    // Fire a burst of continuous pinch/ctrl+wheel ticks closer together than the settle window.
    dispatchPinchWheel(stage, -20)
    const zoom1 = useCamera.getState().viewport.zoom
    expect(zoom1).toBeGreaterThan(1)
    expect(world.style.transform).toContain(`scale(${zoom1})`)
    expect(labelLayer.style.getPropertyValue('--zoom')).toBe(String(zoom1))
    expect(stage.style.getPropertyValue('--zoom')).toBe('1')
    expect(stageZoomWrites).toHaveLength(0)

    dispatchPinchWheel(stage, -20)
    const zoom2 = useCamera.getState().viewport.zoom
    expect(zoom2).toBeGreaterThan(zoom1)
    expect(world.style.transform).toContain(`scale(${zoom2})`)
    expect(labelLayer.style.getPropertyValue('--zoom')).toBe(String(zoom2))
    expect(stage.style.getPropertyValue('--zoom')).toBe('1')
    expect(stageZoomWrites).toHaveLength(0)

    dispatchPinchWheel(stage, -20)
    const finalZoom = useCamera.getState().viewport.zoom
    expect(finalZoom).toBeGreaterThan(zoom2)
    expect(world.style.transform).toContain(`scale(${finalZoom})`)
    expect(labelLayer.style.getPropertyValue('--zoom')).toBe(String(finalZoom))
    expect(stage.style.getPropertyValue('--zoom')).toBe('1')
    expect(stageZoomWrites).toHaveLength(0)

    // Advance past the settle delay: stage --zoom flushes once with the exact final zoom.
    act(() => {
      vi.advanceTimersByTime(DEFAULT_ZOOM_SETTLE_MS)
    })

    expect(stage.style.getPropertyValue('--zoom')).toBe(String(finalZoom))
    expect(stageZoomWrites).toEqual([String(finalZoom)])
  })
})
