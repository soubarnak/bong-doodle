/** Default idle gap before a zoom gesture settles and flushes deferred updates. */
export const DEFAULT_ZOOM_SETTLE_MS = 120

export interface ZoomGestureOptions {
  /** Delay in ms after the last zoom tick before flushing and clearing zooming state. */
  settleMs?: number
  /** Callback invoked once when the zoom gesture settles (e.g. to flush `--zoom`). */
  onSettle?: (zoom: number) => void
}

export interface ZoomGesture {
  /** Record a zoom tick, marking the gesture active and deferring the settle flush. */
  beginZoom: (zoom: number) => void
  /** True while a zoom gesture is active (between `beginZoom` and settle or dispose). */
  isZooming: () => boolean
  /** Cancel any pending settle timer and clear zooming state without flushing. */
  dispose: () => void
}

/** Coalesce rapid zoom ticks into a single deferred flush when the gesture settles. */
export function createZoomGesture(options: ZoomGestureOptions = {}): ZoomGesture {
  const settleMs = options.settleMs ?? DEFAULT_ZOOM_SETTLE_MS
  const { onSettle } = options

  let timer: ReturnType<typeof setTimeout> | null = null
  let zooming = false
  let pendingZoom = 1

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  return {
    beginZoom(zoom) {
      pendingZoom = zoom
      zooming = true
      clearTimer()
      timer = setTimeout(() => {
        timer = null
        zooming = false
        onSettle?.(pendingZoom)
      }, settleMs)
    },

    isZooming() {
      return zooming
    },

    dispose() {
      clearTimer()
      zooming = false
    },
  }
}
