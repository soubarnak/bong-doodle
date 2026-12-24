/**
 * Single-layer GPU compositing helper for the stage world element.
 * Promotes the layer only during active zoom/pan gestures and clears both
 * `will-change: transform` and `data-zooming` on settle or cleanup so we avoid
 * permanent GPU texture bloat at rest.
 */

export interface ZoomLayer {
  start: () => void
  settle: () => void
  cleanup: () => void
}

export function createZoomLayer(element: HTMLElement): ZoomLayer {
  const clear = () => {
    element.style.willChange = ''
    element.removeAttribute('data-zooming')
  }

  return {
    start() {
      element.style.willChange = 'transform'
      element.setAttribute('data-zooming', 'true')
    },
    settle: clear,
    cleanup: clear,
  }
}
