import type { Viewport } from './camera'

export interface CullableFrame {
  id: string
  x: number
  y: number
  width: number
  height: number
  rotation?: number
  bleed?: number
}

export interface StageSize {
  width: number
  height: number
}

export interface PinnedStates {
  selected?: ReadonlySet<string>
  editing?: ReadonlySet<string>
  streaming?: ReadonlySet<string>
  dragging?: ReadonlySet<string>
}

export interface ViewportCullingOptions {
  reach?: number
  bleed?: number
  overscanWorld?: number
  pins?: PinnedStates
}

function isPinned(id: string, pins?: PinnedStates): boolean {
  if (!pins) return false
  return Boolean(
    pins.selected?.has(id) ||
    pins.editing?.has(id) ||
    pins.streaming?.has(id) ||
    pins.dragging?.has(id),
  )
}

/**
 * Whether `frame` is near the current viewport (within `reach` stages on each side,
 * matching `use-parked-frames.ts`'s `farOffscreen` reach/bleed/rotation bounds, plus an
 * optional axis-aligned `overscanWorld` margin in world coords). Pinned frames are
 * always reported as visible.
 */
export function isFrameVisible(
  frame: CullableFrame,
  viewport: Viewport,
  stage: StageSize,
  options?: ViewportCullingOptions,
): boolean {
  if (isPinned(frame.id, options?.pins)) return true

  const reach = options?.reach ?? 1
  const bleed = frame.bleed ?? options?.bleed ?? 0
  const overscan = (options?.overscanWorld ?? 0) * viewport.zoom

  const turn = ((frame.rotation ?? 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(turn))
  const sin = Math.abs(Math.sin(turn))
  const width = frame.width + 2 * bleed
  const height = frame.height + 2 * bleed
  const halfW = ((width * cos + height * sin) / 2) * viewport.zoom + overscan
  const halfH = ((width * sin + height * cos) / 2) * viewport.zoom + overscan
  const cx = viewport.x + (frame.x + frame.width / 2) * viewport.zoom
  const cy = viewport.y + (frame.y + frame.height / 2) * viewport.zoom

  return !(
    cx + halfW < -reach * stage.width ||
    cx - halfW > (1 + reach) * stage.width ||
    cy + halfH < -reach * stage.height ||
    cy - halfH > (1 + reach) * stage.height
  )
}

/**
 * Returns the set of frame IDs classified as visible for the given viewport and stage.
 */
export function classifyVisibleFrames(
  frames: readonly CullableFrame[],
  viewport: Viewport,
  stage: StageSize,
  options?: ViewportCullingOptions,
): Set<string> {
  const visible = new Set<string>()
  const reach = options?.reach ?? 1
  const defaultBleed = options?.bleed ?? 0
  const overscan = (options?.overscanWorld ?? 0) * viewport.zoom
  const pins = options?.pins
  const minX = -reach * stage.width
  const maxX = (1 + reach) * stage.width
  const minY = -reach * stage.height
  const maxY = (1 + reach) * stage.height

  for (const frame of frames) {
    if (isPinned(frame.id, pins)) {
      visible.add(frame.id)
      continue
    }

    const bleed = frame.bleed ?? defaultBleed
    const rotation = frame.rotation ?? 0
    const width = frame.width + 2 * bleed
    const height = frame.height + 2 * bleed

    let halfW: number
    let halfH: number
    if (rotation === 0) {
      halfW = (width / 2) * viewport.zoom + overscan
      halfH = (height / 2) * viewport.zoom + overscan
    } else {
      const turn = (rotation * Math.PI) / 180
      const cos = Math.abs(Math.cos(turn))
      const sin = Math.abs(Math.sin(turn))
      halfW = ((width * cos + height * sin) / 2) * viewport.zoom + overscan
      halfH = ((width * sin + height * cos) / 2) * viewport.zoom + overscan
    }

    const cx = viewport.x + (frame.x + frame.width / 2) * viewport.zoom
    const cy = viewport.y + (frame.y + frame.height / 2) * viewport.zoom

    if (cx + halfW >= minX && cx - halfW <= maxX && cy + halfH >= minY && cy - halfH <= maxY) {
      visible.add(frame.id)
    }
  }

  return visible
}
