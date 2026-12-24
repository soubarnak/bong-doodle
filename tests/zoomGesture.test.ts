import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface ZoomGestureOptions {
  settleMs?: number
  onSettle?: (zoom: number) => void
}

interface ZoomGesture {
  beginZoom: (zoom: number) => void
  isZooming: () => boolean
  dispose: () => void
}

interface ZoomGestureModule {
  createZoomGesture: (options?: ZoomGestureOptions) => ZoomGesture
}

const modules = import.meta.glob<ZoomGestureModule>('../src/lib/zoomGesture.ts')

async function loadCreateZoomGesture(): Promise<ZoomGestureModule['createZoomGesture']> {
  const loader = modules['../src/lib/zoomGesture.ts']
  expect(loader, 'expected src/lib/zoomGesture.ts to exist').toBeTypeOf('function')
  const mod = await loader!()
  expect(mod.createZoomGesture, 'expected createZoomGesture export').toBeTypeOf('function')
  return mod.createZoomGesture
}

describe('zoomGesture', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts idle and marks active on beginZoom until settle elapses', async () => {
    const createZoomGesture = await loadCreateZoomGesture()
    const onSettle = vi.fn<(zoom: number) => void>()
    const gesture = createZoomGesture({ settleMs: 120, onSettle })

    expect(gesture.isZooming()).toBe(false)

    gesture.beginZoom(1.25)
    expect(gesture.isZooming()).toBe(true)
    expect(onSettle).not.toHaveBeenCalled()

    vi.advanceTimersByTime(119)
    expect(gesture.isZooming()).toBe(true)
    expect(onSettle).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(gesture.isZooming()).toBe(false)
    expect(onSettle).toHaveBeenCalledTimes(1)
    expect(onSettle).toHaveBeenCalledWith(1.25)
  })

  it('coalesces rapid zoom ticks so the deferred flush runs once with the latest zoom', async () => {
    const createZoomGesture = await loadCreateZoomGesture()
    const onSettle = vi.fn<(zoom: number) => void>()
    const gesture = createZoomGesture({ settleMs: 100, onSettle })

    gesture.beginZoom(1.1)
    vi.advanceTimersByTime(60)
    gesture.beginZoom(1.3)
    vi.advanceTimersByTime(60)
    gesture.beginZoom(1.6)
    vi.advanceTimersByTime(60)
    gesture.beginZoom(2)

    expect(gesture.isZooming()).toBe(true)
    expect(onSettle).not.toHaveBeenCalled()

    vi.advanceTimersByTime(99)
    expect(gesture.isZooming()).toBe(true)
    expect(onSettle).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(gesture.isZooming()).toBe(false)
    expect(onSettle).toHaveBeenCalledTimes(1)
    expect(onSettle).toHaveBeenCalledWith(2)
  })

  it('starts a new burst after settling', async () => {
    const createZoomGesture = await loadCreateZoomGesture()
    const onSettle = vi.fn<(zoom: number) => void>()
    const gesture = createZoomGesture({ settleMs: 100, onSettle })

    gesture.beginZoom(1.5)
    vi.advanceTimersByTime(100)
    expect(onSettle).toHaveBeenCalledTimes(1)
    expect(onSettle).toHaveBeenLastCalledWith(1.5)
    expect(gesture.isZooming()).toBe(false)

    gesture.beginZoom(0.75)
    expect(gesture.isZooming()).toBe(true)
    vi.advanceTimersByTime(100)
    expect(onSettle).toHaveBeenCalledTimes(2)
    expect(onSettle).toHaveBeenLastCalledWith(0.75)
    expect(gesture.isZooming()).toBe(false)
  })

  it('cancels pending settle timer cleanly on dispose without flushing', async () => {
    const createZoomGesture = await loadCreateZoomGesture()
    const onSettle = vi.fn<(zoom: number) => void>()
    const gesture = createZoomGesture({ settleMs: 100, onSettle })

    gesture.beginZoom(2.5)
    expect(gesture.isZooming()).toBe(true)

    gesture.dispose()
    expect(gesture.isZooming()).toBe(false)

    vi.advanceTimersByTime(500)
    expect(onSettle).not.toHaveBeenCalled()

    // Calling dispose again when idle is safe.
    gesture.dispose()
    expect(gesture.isZooming()).toBe(false)
    expect(onSettle).not.toHaveBeenCalled()
  })
})
