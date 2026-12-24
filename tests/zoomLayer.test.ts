// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

interface ZoomLayer {
  start: () => void
  settle: () => void
  cleanup: () => void
}

interface ZoomLayerModule {
  createZoomLayer: (element: HTMLElement) => ZoomLayer
}

const MODULE_PATH = '../src/lib/zoomLayer'

async function loadZoomLayer(): Promise<ZoomLayerModule | null> {
  try {
    return (await import(/* @vite-ignore */ MODULE_PATH)) as ZoomLayerModule
  } catch {
    return null
  }
}

describe('zoomLayer (AC-5)', () => {
  it('promotes the world element on gesture start and clears both on settle', async () => {
    const mod = await loadZoomLayer()
    expect(mod, 'src/lib/zoomLayer.ts must exist and export createZoomLayer').not.toBeNull()
    expect(typeof mod?.createZoomLayer).toBe('function')

    const world = document.createElement('div')
    world.className = 'world'
    const layer = mod!.createZoomLayer(world)

    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)

    layer.start()
    expect(world.style.willChange).toBe('transform')
    expect(world.getAttribute('data-zooming')).toBe('true')

    layer.settle()
    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)
  })

  it('keeps promotion active across repeated start calls and clears both on cleanup', async () => {
    const mod = await loadZoomLayer()
    expect(mod, 'src/lib/zoomLayer.ts must exist and export createZoomLayer').not.toBeNull()

    const world = document.createElement('div')
    world.className = 'world'
    const layer = mod!.createZoomLayer(world)

    layer.start()
    layer.start()
    expect(world.style.willChange).toBe('transform')
    expect(world.getAttribute('data-zooming')).toBe('true')

    layer.cleanup()
    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)
  })

  it('does not promote or leave stray styles when cleanup is called at rest', async () => {
    const mod = await loadZoomLayer()
    expect(mod, 'src/lib/zoomLayer.ts must exist and export createZoomLayer').not.toBeNull()

    const world = document.createElement('div')
    world.className = 'world'
    const layer = mod!.createZoomLayer(world)

    layer.cleanup()
    expect(world.style.willChange).toBe('')
    expect(world.hasAttribute('data-zooming')).toBe(false)
  })
})
