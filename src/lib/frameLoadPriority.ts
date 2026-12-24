import type { Viewport } from './camera'

export interface FrameRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ViewportSize {
  width: number
  height: number
}

export interface FrameLoadTask {
  id: string
  rect: FrameRect
  getViewport: () => { viewport: Viewport; size: ViewportSize }
  run: () => void | Promise<void>
  immediate?: boolean
}

export interface FrameLoadQueueOptions {
  /** Maximum number of frame loads running concurrently. Defaults to 4. */
  concurrency?: number
}

export interface FrameLoadQueue {
  enqueue(task: FrameLoadTask): () => void
  cancel(id: string): void
  clear(): void
}

const DEFAULT_CONCURRENCY = 4

interface PriorityScore {
  tier: number
  distanceSq: number
}

function scoreTask(task: FrameLoadTask): PriorityScore {
  if (task.immediate) {
    return { tier: 0, distanceSq: 0 }
  }
  const { viewport, size } = task.getViewport()
  const zoom = viewport.zoom > 0 ? viewport.zoom : 1
  const left = -viewport.x / zoom
  const top = -viewport.y / zoom
  const right = left + size.width / zoom
  const bottom = top + size.height / zoom

  const { rect } = task
  const onScreen = rect.x < right && rect.x + rect.width > left && rect.y < bottom && rect.y + rect.height > top

  const centerX = (left + right) / 2
  const centerY = (top + bottom) / 2
  const frameCenterX = rect.x + rect.width / 2
  const frameCenterY = rect.y + rect.height / 2
  const dx = frameCenterX - centerX
  const dy = frameCenterY - centerY

  return {
    tier: onScreen ? 1 : 2,
    distanceSq: dx * dx + dy * dy,
  }
}

interface QueuedEntry {
  task: FrameLoadTask
  seq: number
  cancelled: boolean
}

function pickNextIndex(pending: QueuedEntry[]): number {
  let bestIndex = 0
  let bestScore = scoreTask(pending[0]!.task)
  let bestSeq = pending[0]!.seq

  for (let i = 1; i < pending.length; i++) {
    const entry = pending[i]!
    const score = scoreTask(entry.task)
    if (
      score.tier < bestScore.tier ||
      (score.tier === bestScore.tier &&
        (score.distanceSq < bestScore.distanceSq || (score.distanceSq === bestScore.distanceSq && entry.seq < bestSeq)))
    ) {
      bestIndex = i
      bestScore = score
      bestSeq = entry.seq
    }
  }

  return bestIndex
}

/**
 * Creates a priority-ordered queue for loading frame documents.
 *
 * Dispatch order:
 * 1. `immediate: true` tasks
 * 2. Frames intersecting the current viewport, nearest to viewport center first
 * 3. Off-screen frames, nearest to viewport center first
 *
 * Priorities are evaluated dynamically at dispatch time so camera moves made
 * while tasks wait in the queue are respected.
 */
export function createFrameLoadQueue(options?: FrameLoadQueueOptions): FrameLoadQueue {
  const maxConcurrency = Math.max(1, Math.floor(options?.concurrency ?? DEFAULT_CONCURRENCY))
  const pending: QueuedEntry[] = []
  let active = 0
  let nextSeq = 0

  function finish() {
    active--
    pump()
  }

  function pump() {
    while (active < maxConcurrency && pending.length > 0) {
      const idx = pickNextIndex(pending)
      const [entry] = pending.splice(idx, 1)
      if (!entry || entry.cancelled) continue

      active++
      let result: void | Promise<void>
      try {
        result = entry.task.run()
      } catch {
        finish()
        continue
      }

      if (result && typeof result.then === 'function') {
        result.then(finish, finish)
      } else {
        finish()
      }
    }
  }

  function removeMatching(predicate: (entry: QueuedEntry) => boolean) {
    for (let i = pending.length - 1; i >= 0; i--) {
      if (predicate(pending[i]!)) {
        pending[i]!.cancelled = true
        pending.splice(i, 1)
      }
    }
  }

  return {
    enqueue(task: FrameLoadTask): () => void {
      removeMatching((entry) => entry.task.id === task.id)
      const entry: QueuedEntry = {
        task,
        seq: nextSeq++,
        cancelled: false,
      }
      pending.push(entry)
      pump()

      return () => {
        if (entry.cancelled) return
        entry.cancelled = true
        const idx = pending.indexOf(entry)
        if (idx !== -1) {
          pending.splice(idx, 1)
        }
      }
    },

    cancel(id: string): void {
      removeMatching((entry) => entry.task.id === id)
    },

    clear(): void {
      for (const entry of pending) {
        entry.cancelled = true
      }
      pending.length = 0
    },
  }
}
