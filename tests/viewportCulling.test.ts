import { describe, expect, it } from 'vitest'
import type { Viewport } from '../src/lib/camera'

type CullableFrame = {
  id: string
  x: number
  y: number
  width: number
  height: number
  rotation?: number
  bleed?: number
}

type StageSize = {
  width: number
  height: number
}

type PinnedStates = {
  selected?: ReadonlySet<string>
  editing?: ReadonlySet<string>
  streaming?: ReadonlySet<string>
  dragging?: ReadonlySet<string>
}

type ViewportCullingOptions = {
  reach?: number
  bleed?: number
  overscanWorld?: number
  pins?: PinnedStates
}

type ViewportCullingModule = {
  isFrameVisible: (
    frame: CullableFrame,
    viewport: Viewport,
    stage: StageSize,
    options?: ViewportCullingOptions,
  ) => boolean
  classifyVisibleFrames: (
    frames: readonly CullableFrame[],
    viewport: Viewport,
    stage: StageSize,
    options?: ViewportCullingOptions,
  ) => Set<string>
}

async function loadViewportCulling(): Promise<ViewportCullingModule | null> {
  try {
    const modUrl = new URL('../src/lib/viewportCulling.ts', import.meta.url).href
    return (await import(/* @vite-ignore */ modUrl)) as ViewportCullingModule
  } catch {
    return null
  }
}

const stage: StageSize = { width: 1000, height: 800 }
const at = (x: number, y: number, zoom = 1): Viewport => ({ x, y, zoom })
const baseFrame: CullableFrame = { id: 'f1', x: 0, y: 0, width: 400, height: 300 }

describe('viewportCulling', () => {
  it('keeps frames on stage and within the default reach of 1 stage, culling frames strictly beyond on any side', async () => {
    const mod = await loadViewportCulling()
    expect(mod, 'src/lib/viewportCulling.ts is missing').not.toBeNull()
    const { isFrameVisible } = mod!

    expect(isFrameVisible(baseFrame, at(0, 0), stage)).toBe(true)
    expect(isFrameVisible(baseFrame, at(-1399, 0), stage)).toBe(true)
    expect(isFrameVisible(baseFrame, at(2000, 0), stage)).toBe(true)
    expect(isFrameVisible(baseFrame, at(0, 1600), stage)).toBe(true)

    expect(isFrameVisible(baseFrame, at(-1401, 0), stage)).toBe(false)
    expect(isFrameVisible(baseFrame, at(2001, 0), stage)).toBe(false)
    expect(isFrameVisible(baseFrame, at(0, -1101), stage)).toBe(false)
    expect(isFrameVisible(baseFrame, at(0, 1601), stage)).toBe(false)
  })

  it('respects configurable reach and zoom matching use-parked-frames farOffscreen semantics', async () => {
    const mod = await loadViewportCulling()
    expect(mod, 'src/lib/viewportCulling.ts is missing').not.toBeNull()
    const { isFrameVisible } = mod!

    /* right edge 1px left of stage: culled at reach 0, visible at default reach 1 */
    expect(isFrameVisible(baseFrame, at(-401, 0), stage, { reach: 0 })).toBe(false)
    expect(isFrameVisible(baseFrame, at(-399, 0), stage, { reach: 0 })).toBe(true)
    expect(isFrameVisible(baseFrame, at(-401, 0), stage)).toBe(true)

    /* at 25% zoom, x=5000 starts at 1250px, within one 1000px stage of the right edge */
    const far: CullableFrame = { ...baseFrame, id: 'far', x: 5000 }
    expect(isFrameVisible(far, at(0, 0, 1), stage)).toBe(false)
    expect(isFrameVisible(far, at(0, 0, 0.25), stage)).toBe(true)
  })

  it('accounts for rotation bounds and rotates bleed with the frame', async () => {
    const mod = await loadViewportCulling()
    expect(mod, 'src/lib/viewportCulling.ts is missing').not.toBeNull()
    const { isFrameVisible } = mod!

    const tall: CullableFrame = { id: 'tall', x: -3000, y: -1600, width: 100, height: 4000 }
    expect(isFrameVisible(tall, at(0, 0), stage)).toBe(false)
    expect(isFrameVisible({ ...tall, rotation: 90 }, at(0, 0), stage)).toBe(true)

    /* Matches use-parked-frames.ts: centred 2400px left at 16x, needs > 87.5 design px reach.
       Rotated 45 deg with 14px bleed reaches (100 + 28) / 2 * sqrt(2) = 90.5 design px -> visible.
       If bleed were applied after rotation it would be 50 * sqrt(2) + 14 = 84.7 -> wrongly culled. */
    const shape: CullableFrame = { id: 'shape', x: -200, y: 0, width: 100, height: 100, rotation: 45 }
    expect(isFrameVisible(shape, at(0, 0, 16), stage, { bleed: 14 })).toBe(true)
    expect(isFrameVisible(shape, at(0, 0, 16), stage, { bleed: 10 })).toBe(false)
    expect(isFrameVisible({ ...shape, rotation: 0 }, at(0, 0, 16), stage, { bleed: 14 })).toBe(false)
    expect(isFrameVisible({ ...shape, bleed: 14 }, at(0, 0, 16), stage)).toBe(true)
  })

  it('applies overscanWorld margin in world coordinates', async () => {
    const mod = await loadViewportCulling()
    expect(mod, 'src/lib/viewportCulling.ts is missing').not.toBeNull()
    const { isFrameVisible } = mod!

    /* Frame at x=1050 is 50 world px right of stage at reach 0, zoom 1 */
    const justOutside: CullableFrame = { id: 'edge', x: 1050, y: 0, width: 200, height: 200 }
    expect(isFrameVisible(justOutside, at(0, 0), stage, { reach: 0, overscanWorld: 0 })).toBe(false)
    expect(isFrameVisible(justOutside, at(0, 0), stage, { reach: 0, overscanWorld: 49 })).toBe(false)
    expect(isFrameVisible(justOutside, at(0, 0), stage, { reach: 0, overscanWorld: 51 })).toBe(true)

    /* At 2x zoom, 50 world px = 100 screen px; frame right edge at x=0, screen x=-100 */
    const leftEdge: CullableFrame = { id: 'left', x: -200, y: 0, width: 100, height: 100 }
    expect(isFrameVisible(leftEdge, at(0, 0, 2), stage, { reach: 0, overscanWorld: 99 })).toBe(false)
    expect(isFrameVisible(leftEdge, at(0, 0, 2), stage, { reach: 0, overscanWorld: 101 })).toBe(true)
  })

  it('always marks pinned frames visible regardless of distance', async () => {
    const mod = await loadViewportCulling()
    expect(mod, 'src/lib/viewportCulling.ts is missing').not.toBeNull()
    const { isFrameVisible } = mod!

    const far: CullableFrame = { id: 'pinned', x: 50000, y: 50000, width: 200, height: 200 }
    const vp = at(0, 0, 1)

    expect(isFrameVisible(far, vp, stage)).toBe(false)
    expect(isFrameVisible(far, vp, stage, { pins: { selected: new Set(['pinned']) } })).toBe(true)
    expect(isFrameVisible(far, vp, stage, { pins: { editing: new Set(['pinned']) } })).toBe(true)
    expect(isFrameVisible(far, vp, stage, { pins: { streaming: new Set(['pinned']) } })).toBe(true)
    expect(isFrameVisible(far, vp, stage, { pins: { dragging: new Set(['pinned']) } })).toBe(true)
  })

  it('accurately classifies visible and pinned frames on a 400-frame canvas in under 10ms', async () => {
    const mod = await loadViewportCulling()
    expect(mod, 'src/lib/viewportCulling.ts is missing').not.toBeNull()
    const { classifyVisibleFrames } = mod!

    const frames: CullableFrame[] = Array.from({ length: 400 }, (_, i) => {
      const col = i % 20
      const row = Math.floor(i / 20)
      return {
        id: `frame-${i}`,
        x: col * 1000,
        y: row * 1000,
        width: 400,
        height: 300,
        rotation: i % 5 === 0 ? 30 : 0,
      }
    })

    const pins: PinnedStates = {
      selected: new Set(['frame-396']),
      editing: new Set(['frame-397']),
      streaming: new Set(['frame-398']),
      dragging: new Set(['frame-399']),
    }

    const start = performance.now()
    const visible = classifyVisibleFrames(frames, at(0, 0, 1), stage, { pins })
    const elapsed = performance.now() - start

    expect(elapsed).toBeLessThan(10)

    /* At vp=(0,0,1), stage=(1000,800), reach=1: visible screen box is [-1000..2000] x [-800..1600].
       With col*1000 and width=400, cols 0,1,2 are inside (col 2 starts at 2000).
       With row*1000 and height=300, rows 0,1 are inside (row 2 starts at 2000 > 1600).
       Plus the 4 far-offscreen pinned frames (396..399). */
    const expectedIds = new Set([
      'frame-0',
      'frame-1',
      'frame-2',
      'frame-20',
      'frame-21',
      'frame-22',
      'frame-396',
      'frame-397',
      'frame-398',
      'frame-399',
    ])

    expect(visible).toEqual(expectedIds)
  })
})
