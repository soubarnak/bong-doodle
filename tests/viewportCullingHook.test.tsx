// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Frame, Presence } from '../shared/types'
import { useCamera } from '../src/lib/camera'
import { useStore } from '../src/lib/store'
import { useParkedFrames } from '../src/hooks/use-parked-frames'

const STAGE_W = 1000
const STAGE_H = 800

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeFrame(id: string, x: number, y: number, width = 400, height = 300): Frame {
  return {
    id,
    canvasId: 'c1',
    name: id,
    html: '<div></div>',
    x,
    y,
    width,
    height,
    createdAt: 0,
    updatedAt: 0,
    updatedBy: 'user-1',
  }
}

function getBox(container: HTMLElement, id: string): HTMLElement {
  const home = container.querySelector<HTMLElement>(`[data-frame-home="${id}"]`)
  const box = home?.closest<HTMLElement>('[data-frame-box]')
  if (!box) throw new Error(`Missing [data-frame-box] for frame ${id}`)
  return box
}

function setStageSize(stage: HTMLElement, width = STAGE_W, height = STAGE_H) {
  Object.defineProperty(stage, 'clientWidth', { configurable: true, value: width })
  Object.defineProperty(stage, 'clientHeight', { configurable: true, value: height })
}

let activeRoot: Root | null = null
let activeHost: HTMLDivElement | null = null

afterEach(() => {
  act(() => activeRoot?.unmount())
  activeHost?.remove()
  activeRoot = null
  activeHost = null
  useCamera.setState({ viewport: { x: 0, y: 0, zoom: 1 }, source: 'reset' })
  useStore.setState({ selectedIds: [], selectedId: null, streams: {}, presences: {} })
  vi.restoreAllMocks()
  vi.resetModules()
})

function mountHook(
  frames: readonly Frame[],
  hookImpl: typeof useParkedFrames,
  onVisibilityChange: () => void = () => {},
) {
  let framesDrawn: (list: readonly Frame[]) => void = () => {}
  const resizeObservers: Array<() => void> = []
  const OriginalResizeObserver = globalThis.ResizeObserver

  class MockResizeObserver {
    private cb: () => void
    constructor(cb: ResizeObserverCallback) {
      this.cb = () => cb([], this as unknown as ResizeObserver)
      resizeObservers.push(this.cb)
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver

  function Harness() {
    const stageRef = useRef<HTMLDivElement | null>(null)
    const worldRef = useRef<HTMLDivElement | null>(null)
    const parkRef = useRef<HTMLDivElement | null>(null)
    framesDrawn = hookImpl(stageRef, worldRef, parkRef, onVisibilityChange)

    return createElement(
      'div',
      { ref: stageRef, 'data-stage': '' },
      createElement(
        'div',
        { ref: worldRef, 'data-world': '' },
        ...frames.map((frame) =>
          createElement(
            'div',
            { key: frame.id, 'data-frame-box': '' },
            createElement('div', { 'data-frame-home': frame.id }, createElement('iframe', { title: frame.id })),
          ),
        ),
      ),
      createElement('div', { ref: parkRef, 'data-park': '' }),
    )
  }

  activeHost = document.createElement('div')
  document.body.append(activeHost)
  activeRoot = createRoot(activeHost)
  try {
    act(() => {
      activeRoot!.render(createElement(Harness))
    })

    const stage = activeHost.querySelector<HTMLElement>('[data-stage]')!
    setStageSize(stage)
    act(() => {
      for (const cb of resizeObservers) cb()
      framesDrawn(frames)
    })

    return {
      stage,
      world: activeHost.querySelector<HTMLElement>('[data-world]')!,
      park: activeHost.querySelector<HTMLElement>('[data-park]')!,
      framesDrawn: (list: readonly Frame[]) => {
        act(() => {
          framesDrawn(list)
        })
      },
    }
  } finally {
    globalThis.ResizeObserver = OriginalResizeObserver
  }
}

function expectCulled(box: HTMLElement, width: number, height: number) {
  expect(box.style.getPropertyValue('content-visibility')).toBe('auto')
  expect(box.style.getPropertyValue('contain-intrinsic-size')).toBe(`${width}px ${height}px`)
  expect(box.getAttribute('data-offscreen')).toBe('true')
}

function expectEager(box: HTMLElement) {
  expect(box.style.getPropertyValue('content-visibility')).toBe('')
  expect(box.style.getPropertyValue('contain-intrinsic-size')).toBe('')
  expect(box.getAttribute('data-offscreen')).toBeNull()
}

describe('useParkedFrames viewport culling', () => {
  it('applies CSS culling to far off-screen frames and leaves visible frames eager', () => {
    const near = makeFrame('near', 100, 100, 400, 300)
    const far = makeFrame('far', 5000, 4000, 640, 480)
    const { world } = mountHook([near, far], useParkedFrames)

    expectEager(getBox(world, 'near'))
    expectCulled(getBox(world, 'far'), 640, 480)
  })

  it('updates CSS culling attributes when the camera moves', () => {
    const frame = makeFrame('f1', 0, 0, 500, 350)
    const { world } = mountHook([frame], useParkedFrames)
    const box = getBox(world, 'f1')

    expectEager(box)

    act(() => {
      useCamera.setState({ viewport: { x: -5000, y: 0, zoom: 1 }, source: 'local' })
    })
    expectCulled(box, 500, 350)

    act(() => {
      useCamera.setState({ viewport: { x: 0, y: 0, zoom: 1 }, source: 'local' })
    })
    expectEager(box)
  })

  it('keeps far off-screen pinned frames eager (selected, streaming, editing) without framesDrawn or camera move', () => {
    const far = makeFrame('far', 5000, 5000, 400, 300)
    const { world } = mountHook([far], useParkedFrames)
    const box = getBox(world, 'far')

    expectCulled(box, 400, 300)

    act(() => {
      useStore.setState({ selectedIds: ['far'], selectedId: 'far' })
    })
    expectEager(box)

    act(() => {
      useStore.setState({ selectedIds: [], selectedId: null })
    })
    expectCulled(box, 400, 300)

    act(() => {
      useStore.setState({ streams: { far: { name: 'Agent', color: '#3b82f6' } } })
    })
    expectEager(box)

    act(() => {
      useStore.setState({ streams: {} })
    })
    expectCulled(box, 400, 300)

    act(() => {
      useStore.setState({
        presences: {
          peer1: {
            clientId: 'peer1',
            name: 'Peer',
            color: '#10b981',
            kind: 'user',
            activeFrameId: 'far',
          } satisfies Presence,
        },
      })
    })
    expectEager(box)

    act(() => {
      useStore.setState({ presences: {} })
    })
    expectCulled(box, 400, 300)
  })

  it('respects the reach=1 culling boundary on the stage', () => {
    const atBoundary = makeFrame('at-boundary', 2000, 0, 400, 300)
    const pastBoundary = makeFrame('past-boundary', 2001, 0, 400, 300)
    const { world } = mountHook([atBoundary, pastBoundary], useParkedFrames)

    expectEager(getBox(world, 'at-boundary'))
    expectCulled(getBox(world, 'past-boundary'), 400, 300)
  })

  it('coordinates CSS culling with moveBefore parking when supported', async () => {
    const originalMoveBefore = (Element.prototype as { moveBefore?: unknown }).moveBefore
    Object.defineProperty(Element.prototype, 'moveBefore', {
      configurable: true,
      writable: true,
      value(this: Element, node: Node, child: Node | null) {
        return this.insertBefore(node, child)
      },
    })

    try {
      vi.resetModules()
      const [{ useParkedFrames: useParkedWithMoveBefore }, { useCamera: useCam }, { useStore: useSt }] =
        await Promise.all([
          import('../src/hooks/use-parked-frames'),
          import('../src/lib/camera'),
          import('../src/lib/store'),
        ])

      const near = makeFrame('near', 50, 50, 400, 300)
      const far = makeFrame('far', 5000, 0, 720, 480)
      const { world, park } = mountHook([near, far], useParkedWithMoveBefore)

      const nearBox = getBox(world, 'near')
      const farBox = getBox(world, 'far')
      const farHome = world.querySelector<HTMLElement>('[data-frame-home="far"]')!

      expectEager(nearBox)
      expect(nearBox.style.display).toBe('')

      expect(farBox.style.display).toBe('none')
      expectCulled(farBox, 720, 480)
      expect(park.querySelector('iframe[title="far"]')).not.toBeNull()
      expect(farHome.querySelector('iframe')).toBeNull()

      /* pinning a far frame removes CSS culling so layout/measurement queries stay eager */
      act(() => {
        useSt.setState({ selectedIds: ['far'], selectedId: 'far' })
      })
      expectEager(farBox)

      /* unpinning and panning the camera onto the far frame unparks it and clears culling */
      act(() => {
        useSt.setState({ selectedIds: [], selectedId: null })
        useCam.setState({ viewport: { x: -5000, y: 0, zoom: 1 }, source: 'local' })
      })
      expect(farBox.style.display).toBe('')
      expectEager(farBox)
      expect(farHome.querySelector('iframe[title="far"]')).not.toBeNull()
      expect(park.querySelector('iframe[title="far"]')).toBeNull()
    } finally {
      if (originalMoveBefore === undefined) {
        delete (Element.prototype as { moveBefore?: unknown }).moveBefore
      } else {
        Object.defineProperty(Element.prototype, 'moveBefore', {
          configurable: true,
          writable: true,
          value: originalMoveBefore,
        })
      }
    }
  })
})
