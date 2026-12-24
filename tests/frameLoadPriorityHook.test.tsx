// @vitest-environment happy-dom
import { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Frame } from '../shared/types'
import { useFrameDocument } from '../src/components/frame/useFrameDocument'
import { useCamera } from '../src/lib/camera'
import { useStore } from '../src/lib/store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const mockRequestFrame = vi.fn()
const mockNoteFrameDocument = vi.fn()

vi.mock('../src/lib/frameBridge', () => ({
  requestFrame: (...args: unknown[]) => mockRequestFrame(...args),
  noteFrameDocument: (...args: unknown[]) => mockNoteFrameDocument(...args),
}))

vi.mock('../src/components/frame/useFrameRuntime', () => ({
  useFrameRuntime: () => {
    const homeRef = useRef<HTMLDivElement | null>(null)
    return { homeRef, runtimeReady: true, bleed: 0, syncCursor: vi.fn() }
  },
}))

function makeFrame(id: string, x: number, y: number, width = 200, height = 200): Frame {
  return {
    id,
    canvasId: 'c1',
    name: id,
    x,
    y,
    width,
    height,
    html: `<div id="${id}">${id}</div>`,
    createdAt: 1,
    updatedAt: 1,
    updatedBy: 'user',
  }
}

interface HarnessProps {
  frames: Array<{ frame: Frame; streaming?: boolean; editing?: boolean; suspendPost?: boolean }>
}

function FrameProbe({
  frame,
  streaming = false,
  editing = false,
  suspendPost = false,
}: {
  frame: Frame
  streaming?: boolean
  editing?: boolean
  suspendPost?: boolean
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  useFrameDocument({
    frame,
    layoutZoom: 1,
    iframeRef,
    surfaceRef,
    streaming,
    editing,
    suspendPost,
  })
  return null
}

function Harness({ frames }: HarnessProps) {
  return (
    <>
      {frames.map((entry) => (
        <FrameProbe
          key={entry.frame.id}
          frame={entry.frame}
          streaming={entry.streaming}
          editing={entry.editing}
          suspendPost={entry.suspendPost}
        />
      ))}
    </>
  )
}

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i++) {
    await Promise.resolve()
  }
}

describe('useFrameDocument priority scheduling', () => {
  let container: HTMLDivElement
  let root: Root
  let dispatched: string[]
  let gates: Map<string, Deferred<{ outdated?: boolean }>>

  beforeEach(() => {
    dispatched = []
    gates = new Map()
    mockRequestFrame.mockReset()
    mockNoteFrameDocument.mockReset()

    mockRequestFrame.mockImplementation((frameId: string, type: string) => {
      if (type === 'doop:html') {
        dispatched.push(frameId)
        let gate = gates.get(frameId)
        if (!gate) {
          gate = deferred<{ outdated?: boolean }>()
          gates.set(frameId, gate)
        }
        return gate.promise
      }
      return Promise.resolve(null)
    })

    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    useCamera.setState({ viewport: { x: 0, y: 0, zoom: 1 }, source: 'reset' })

    useStore.getState().setCanvas({
      id: 'c1',
      name: 'Priority test',
      frames: [],
      createdAt: 1,
      updatedAt: 1,
    })
    useStore.setState({ selectedIds: [] })

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    // Drain any still-pending deferreds so nothing leaks into later tests.
    for (const gate of gates.values()) {
      gate.resolve({ outdated: false })
    }
    await flushMicrotasks()
  })

  it('queues far off-screen frames behind visible frames when concurrency slots are full', async () => {
    const blockers = [
      makeFrame('b1', 0, 0),
      makeFrame('b2', 200, 0),
      makeFrame('b3', 400, 0),
      makeFrame('b4', 600, 0),
    ]
    const offscreenFar = makeFrame('offscreen-far', 5000, 5000)
    const onscreenCenter = makeFrame('onscreen-center', 400, 300)

    useStore.getState().setCanvas({
      id: 'c1',
      name: 'Priority test',
      frames: [...blockers, offscreenFar, onscreenCenter],
      createdAt: 1,
      updatedAt: 1,
    })

    // First saturate the default concurrency pool with visible frames.
    await act(async () => {
      root.render(<Harness frames={blockers.map((frame) => ({ frame }))} />)
    })
    await flushMicrotasks()
    expect(dispatched).toHaveLength(4)

    // Now mount a far off-screen frame before an on-screen frame.
    await act(async () => {
      root.render(
        <Harness
          frames={[
            ...blockers.map((frame) => ({ frame })),
            { frame: offscreenFar },
            { frame: onscreenCenter },
          ]}
        />,
      )
    })
    await flushMicrotasks()

    expect(dispatched).not.toContain('offscreen-far')

    // Release blockers one by one; on-screen frame must dispatch before far off-screen.
    for (const b of blockers) {
      await act(async () => {
        gates.get(b.id)?.resolve({ outdated: false })
        await flushMicrotasks()
      })
    }
    for (const id of ['onscreen-center', 'offscreen-far']) {
      await act(async () => {
        gates.get(id)?.resolve({ outdated: false })
        await flushMicrotasks()
      })
    }

    expect(dispatched).toContain('onscreen-center')
    expect(dispatched).toContain('offscreen-far')
    expect(dispatched.indexOf('onscreen-center')).toBeLessThan(dispatched.indexOf('offscreen-far'))
  })

  it('prioritizes selected and streaming off-screen frames ahead of normal off-screen frames', async () => {
    const blockers = [
      makeFrame('b1', 0, 0),
      makeFrame('b2', 200, 0),
      makeFrame('b3', 400, 0),
      makeFrame('b4', 600, 0),
    ]
    const offscreenFar = makeFrame('offscreen-far', 5000, 5000)
    const selectedOffscreen = makeFrame('selected-offscreen', 9000, 9000)
    const streamingOffscreen = makeFrame('streaming-offscreen', 8000, 8000)

    useStore.getState().setCanvas({
      id: 'c1',
      name: 'Priority test',
      frames: [...blockers, offscreenFar, selectedOffscreen, streamingOffscreen],
      createdAt: 1,
      updatedAt: 1,
    })
    useStore.setState({ selectedIds: ['selected-offscreen'] })

    await act(async () => {
      root.render(<Harness frames={blockers.map((frame) => ({ frame }))} />)
    })
    await flushMicrotasks()

    await act(async () => {
      root.render(
        <Harness
          frames={[
            ...blockers.map((frame) => ({ frame })),
            { frame: offscreenFar },
            { frame: selectedOffscreen },
            { frame: streamingOffscreen, streaming: true },
          ]}
        />,
      )
    })
    await flushMicrotasks()

    for (const b of blockers) {
      await act(async () => {
        gates.get(b.id)?.resolve({ outdated: false })
        await flushMicrotasks()
      })
    }
    for (const id of ['selected-offscreen', 'streaming-offscreen', 'offscreen-far']) {
      await act(async () => {
        gates.get(id)?.resolve({ outdated: false })
        await flushMicrotasks()
      })
    }

    expect(dispatched.indexOf('selected-offscreen')).toBeLessThan(dispatched.indexOf('offscreen-far'))
    expect(dispatched.indexOf('streaming-offscreen')).toBeLessThan(dispatched.indexOf('offscreen-far'))
  })

  it('cancels a queued off-screen frame load when it unmounts before dispatch', async () => {
    const blockers = [
      makeFrame('b1', 0, 0),
      makeFrame('b2', 200, 0),
      makeFrame('b3', 400, 0),
      makeFrame('b4', 600, 0),
    ]
    const offscreenFar = makeFrame('offscreen-far', 5000, 5000)

    useStore.getState().setCanvas({
      id: 'c1',
      name: 'Priority test',
      frames: [...blockers, offscreenFar],
      createdAt: 1,
      updatedAt: 1,
    })

    await act(async () => {
      root.render(<Harness frames={blockers.map((frame) => ({ frame }))} />)
    })
    await flushMicrotasks()

    await act(async () => {
      root.render(<Harness frames={[...blockers.map((frame) => ({ frame })), { frame: offscreenFar }]} />)
    })
    await flushMicrotasks()
    expect(dispatched).not.toContain('offscreen-far')

    // Unmount offscreen-far before any blocker resolves.
    await act(async () => {
      root.render(<Harness frames={blockers.map((frame) => ({ frame }))} />)
    })

    for (const b of blockers) {
      await act(async () => {
        gates.get(b.id)?.resolve({ outdated: false })
        await flushMicrotasks()
      })
    }

    expect(dispatched).not.toContain('offscreen-far')
  })
})
