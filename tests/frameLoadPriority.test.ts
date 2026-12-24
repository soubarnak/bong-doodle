import { describe, expect, it } from 'vitest'

interface FrameRect {
  x: number
  y: number
  width: number
  height: number
}

interface Viewport {
  x: number
  y: number
  zoom: number
}

interface ViewportSize {
  width: number
  height: number
}

interface FrameLoadTask {
  id: string
  rect: FrameRect
  getViewport: () => { viewport: Viewport; size: ViewportSize }
  run: () => void | Promise<void>
  immediate?: boolean
}

interface FrameLoadQueue {
  enqueue(task: FrameLoadTask): () => void
  cancel(id: string): void
  clear(): void
}

interface FrameLoadPriorityModule {
  createFrameLoadQueue(options?: { concurrency?: number }): FrameLoadQueue
}

async function loadFrameLoadPriority(): Promise<FrameLoadPriorityModule | null> {
  const specifier = '../src/lib/frameLoadPriority'
  try {
    return (await import(/* @vite-ignore */ specifier)) as FrameLoadPriorityModule
  } catch {
    return null
  }
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i++) {
    await Promise.resolve()
  }
}

describe('frameLoadPriority', () => {
  it('schedules intersecting viewport frames ahead of off-screen frames ordered by distance to viewport center', async () => {
    const mod = await loadFrameLoadPriority()
    expect(mod).not.toBeNull()

    const queue = mod!.createFrameLoadQueue({ concurrency: 1 })
    const viewport: Viewport = { x: 0, y: 0, zoom: 1 }
    const size: ViewportSize = { width: 1000, height: 800 }
    const getViewport = () => ({ viewport, size })

    const blocker = deferred()
    const order: string[] = []

    queue.enqueue({
      id: 'blocker',
      rect: { x: 400, y: 300, width: 200, height: 200 },
      getViewport,
      run: () => blocker.promise,
    })

    // Viewport center is (500, 400)
    queue.enqueue({
      id: 'offscreen-far',
      rect: { x: 4000, y: 4000, width: 200, height: 200 },
      getViewport,
      run: () => {
        order.push('offscreen-far')
      },
    })
    queue.enqueue({
      id: 'onscreen-edge',
      rect: { x: 0, y: 0, width: 150, height: 150 },
      getViewport,
      run: () => {
        order.push('onscreen-edge')
      },
    })
    queue.enqueue({
      id: 'offscreen-near',
      rect: { x: 1100, y: 300, width: 200, height: 200 },
      getViewport,
      run: () => {
        order.push('offscreen-near')
      },
    })
    queue.enqueue({
      id: 'onscreen-center',
      rect: { x: 450, y: 350, width: 100, height: 100 },
      getViewport,
      run: () => {
        order.push('onscreen-center')
      },
    })

    blocker.resolve()
    await flushMicrotasks()

    expect(order).toEqual(['onscreen-center', 'onscreen-edge', 'offscreen-near', 'offscreen-far'])
  })

  it('accounts for pan and zoom when prioritizing frames', async () => {
    const mod = await loadFrameLoadPriority()
    expect(mod).not.toBeNull()

    const queue = mod!.createFrameLoadQueue({ concurrency: 1 })
    // Visible world rect: x in [2000, 4000], y in [1000, 2600], center (3000, 1800)
    const viewport: Viewport = { x: -1000, y: -500, zoom: 0.5 }
    const size: ViewportSize = { width: 1000, height: 800 }
    const getViewport = () => ({ viewport, size })

    const blocker = deferred()
    const order: string[] = []

    queue.enqueue({
      id: 'blocker',
      rect: { x: 2900, y: 1700, width: 200, height: 200 },
      getViewport,
      run: () => blocker.promise,
    })

    queue.enqueue({
      id: 'world-origin',
      rect: { x: 0, y: 0, width: 200, height: 200 },
      getViewport,
      run: () => {
        order.push('world-origin')
      },
    })
    queue.enqueue({
      id: 'panned-visible',
      rect: { x: 2800, y: 1600, width: 400, height: 400 },
      getViewport,
      run: () => {
        order.push('panned-visible')
      },
    })

    blocker.resolve()
    await flushMicrotasks()

    expect(order).toEqual(['panned-visible', 'world-origin'])
  })

  it('enforces the configured concurrency limit', async () => {
    const mod = await loadFrameLoadPriority()
    expect(mod).not.toBeNull()

    const queue = mod!.createFrameLoadQueue({ concurrency: 2 })
    const getViewport = () => ({ viewport: { x: 0, y: 0, zoom: 1 }, size: { width: 1000, height: 800 } })

    const gates = Array.from({ length: 5 }, () => deferred())
    let inFlight = 0
    let maxInFlight = 0
    const completed: string[] = []

    for (let i = 0; i < 5; i++) {
      queue.enqueue({
        id: `frame-${i}`,
        rect: { x: i * 100, y: 0, width: 80, height: 80 },
        getViewport,
        run: async () => {
          inFlight++
          maxInFlight = Math.max(maxInFlight, inFlight)
          await gates[i]!.promise
          inFlight--
          completed.push(`frame-${i}`)
        },
      })
    }

    await flushMicrotasks()
    expect(inFlight).toBe(2)
    expect(maxInFlight).toBe(2)

    for (const gate of gates) {
      gate.resolve()
      await flushMicrotasks()
    }

    expect(maxInFlight).toBe(2)
    expect(completed).toHaveLength(5)
  })

  it('cancels queued tasks cleanly on unmount via returned cancel callback or cancel(id)', async () => {
    const mod = await loadFrameLoadPriority()
    expect(mod).not.toBeNull()

    const queue = mod!.createFrameLoadQueue({ concurrency: 1 })
    const getViewport = () => ({ viewport: { x: 0, y: 0, zoom: 1 }, size: { width: 1000, height: 800 } })

    const blocker = deferred()
    const ran: string[] = []

    queue.enqueue({
      id: 'blocker',
      rect: { x: 0, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => blocker.promise,
    })

    const cancelA = queue.enqueue({
      id: 'frame-a',
      rect: { x: 100, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => {
        ran.push('frame-a')
      },
    })
    queue.enqueue({
      id: 'frame-b',
      rect: { x: 200, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => {
        ran.push('frame-b')
      },
    })
    queue.enqueue({
      id: 'frame-c',
      rect: { x: 300, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => {
        ran.push('frame-c')
      },
    })

    cancelA()
    queue.cancel('frame-c')
    // Canceling an unknown id must be a safe no-op
    expect(() => queue.cancel('does-not-exist')).not.toThrow()

    blocker.resolve()
    await flushMicrotasks()

    expect(ran).toEqual(['frame-b'])
  })

  it('cancels all pending tasks cleanly on clear (canvas switch)', async () => {
    const mod = await loadFrameLoadPriority()
    expect(mod).not.toBeNull()

    const queue = mod!.createFrameLoadQueue({ concurrency: 1 })
    const getViewport = () => ({ viewport: { x: 0, y: 0, zoom: 1 }, size: { width: 1000, height: 800 } })

    const blocker = deferred()
    const ran: string[] = []

    queue.enqueue({
      id: 'blocker',
      rect: { x: 0, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => blocker.promise,
    })
    queue.enqueue({
      id: 'pending-1',
      rect: { x: 100, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => {
        ran.push('pending-1')
      },
    })
    queue.enqueue({
      id: 'pending-2',
      rect: { x: 200, y: 0, width: 100, height: 100 },
      getViewport,
      run: () => {
        ran.push('pending-2')
      },
    })

    queue.clear()
    blocker.resolve()
    await flushMicrotasks()

    expect(ran).toEqual([])
  })

  it('runs immediate tasks ahead of queued off-screen frames', async () => {
    const mod = await loadFrameLoadPriority()
    expect(mod).not.toBeNull()

    const queue = mod!.createFrameLoadQueue({ concurrency: 1 })
    const getViewport = () => ({ viewport: { x: 0, y: 0, zoom: 1 }, size: { width: 1000, height: 800 } })

    const blocker = deferred()
    const order: string[] = []

    queue.enqueue({
      id: 'blocker',
      rect: { x: 400, y: 300, width: 100, height: 100 },
      getViewport,
      run: () => blocker.promise,
    })
    queue.enqueue({
      id: 'offscreen',
      rect: { x: 5000, y: 5000, width: 100, height: 100 },
      getViewport,
      run: () => {
        order.push('offscreen')
      },
    })
    queue.enqueue({
      id: 'pinned-immediate',
      rect: { x: 9000, y: 9000, width: 100, height: 100 },
      getViewport,
      immediate: true,
      run: () => {
        order.push('pinned-immediate')
      },
    })

    blocker.resolve()
    await flushMicrotasks()

    expect(order[0]).toBe('pinned-immediate')
  })
})
