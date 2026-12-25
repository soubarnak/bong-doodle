import { beforeEach, describe, expect, it } from 'vitest'
import type { Frame as FrameDocument, Page } from 'puppeteer-core'
import { findBrowserPath } from '../server/screenshot'
import { fixtureUrl, pagePerTest } from './browser'
import type { Frame } from '../shared/types'

/* A frame that draws 3D: a loop that clears its canvas to red once it has the first picture, counting as it goes. */
const SCENE = `<html><body style="margin:0"><canvas width="40" height="20" style="display:block;width:400px;height:200px"></canvas><input id="field" style="position:absolute;top:220px;left:10px"><div id="pad" style="position:absolute;inset:260px 0 0;background:#eee"></div><script>
  const gl = document.querySelector('canvas').getContext('webgl')
  window.drawn = 0
  function draw() { gl.clearColor(1, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); window.drawn++; requestAnimationFrame(draw) }
  requestAnimationFrame(draw)
  window.wheels = 0; window.keys = ''; window.clicks = 0
  addEventListener('wheel', (e) => { window.wheels++; e.preventDefault() }, { passive: false })
  addEventListener('keydown', (e) => { window.keys += e.key })
  document.getElementById('pad').addEventListener('click', () => { window.clicks++ })
</script></body></html>`

const frame = (id: string, x: number, html = SCENE): Frame => ({
  id,
  canvasId: 'c',
  pageId: 'p',
  name: id,
  x,
  y: 0,
  width: 600,
  height: 400,
  html,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: 'Tester',
})

type Scene = { drawn: number; wheels: number; keys: string; clicks: number }

describe.skipIf(!findBrowserPath())('frames whose scripts draw', { timeout: 60_000 }, () => {
  const pages = pagePerTest()
  let page: Page

  beforeEach(async () => {
    page = await pages.open()
    page.setDefaultTimeout(15_000)
    await page.setViewport({ width: 1200, height: 800 })
    await page.goto(fixtureUrl('rulers.html'))
    await page.waitForFunction(() => !!window.rulersHarness)
  }, 60_000)

  const seed = (frames: Frame[]) =>
    page.evaluate((frames) => {
      const pages = [{ id: 'p', name: 'Main' }]
      window.rulersHarness.seed({ id: 'c', name: 'Drawn', frames, pages, createdAt: 0, updatedAt: 0 })
      window.rulersHarness.viewport({ x: 60, y: 60, zoom: 1 })
    }, frames)
  const look = (x: number) => page.evaluate((x) => window.rulersHarness.viewport({ x, y: 60, zoom: 1 }), x)
  const documentOf = async (id: string): Promise<FrameDocument> => {
    const element = await page.waitForSelector(`iframe[title="${id}"]`)
    return (await element!.contentFrame())!
  }
  const read = <K extends keyof Scene>(doc: FrameDocument, key: K) =>
    doc.evaluate((key) => (window as unknown as Scene)[key], key)
  const drawing = async (id: string) => {
    const doc = await documentOf(id)
    await doc.waitForFunction(() => (window as unknown as Scene).drawn > 35)
    return doc
  }
  /** how many frames the scene drew in this many milliseconds */
  const pace = async (doc: FrameDocument, ms: number) => {
    const before = await read(doc, 'drawn')
    await new Promise((resolve) => setTimeout(resolve, ms))
    return (await read(doc, 'drawn')) - before
  }

  it('gives an image of the frame the picture the scene drew', async () => {
    await seed([frame('scene', 0)])
    await drawing('scene')
    const html = await page.evaluate(() => window.rulersHarness.snapshot('scene'))
    const picture = /data:image\/png;base64,[A-Za-z0-9+/=]+/.exec(html ?? '')?.[0]
    expect(picture).toBeTruthy()
    const pixel = await page.evaluate(async (src) => {
      const image = new Image()
      image.src = src!
      await image.decode()
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return [...context.getImageData(5, 5, 1, 1).data]
    }, picture)
    expect(pixel).toEqual([255, 0, 0, 255])
  })

  it('slows the loop to a crawl out of sight, and takes it up again in sight', async () => {
    await seed([frame('scene', 0)])
    const doc = await drawing('scene')
    await look(-1200)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(await pace(doc, 2200)).toBeLessThanOrEqual(4)
    await look(60)
    await doc.waitForFunction(
      (from) => (window as unknown as Scene).drawn > from + 20,
      { timeout: 5000 },
      await read(doc, 'drawn'),
    )
  })

  it('hands the design the pointer, wheel and keys, and takes them back on Escape', async () => {
    await seed([frame('scene', 0)])
    const doc = await drawing('scene')
    /* the canvas fits its frames as it opens */
    await look(60)
    await page.mouse.click(300, 420)
    expect(await read(doc, 'clicks')).toBe(0)
    await page.evaluate(() => window.rulersHarness.interact('scene'))
    await page.waitForSelector('[data-interact-bar]')
    const at = await page.$eval('iframe[title="scene"]', (iframe) => iframe.getBoundingClientRect().toJSON())
    await page.mouse.click(at.x + 300, at.y + 330)
    await doc.waitForFunction(() => (window as unknown as Scene).clicks === 1)
    const camera = () => page.evaluate(() => window.rulersHarness.state().viewport)
    expect(await camera()).toEqual({ x: 60, y: 60, zoom: 1 })
    await page.mouse.wheel({ deltaY: 120 })
    await doc.waitForFunction(() => (window as unknown as Scene).wheels > 0)
    expect(await camera()).toEqual({ x: 60, y: 60, zoom: 1 })
    /* R and T are canvas tools */
    await page.keyboard.type('rt')
    expect(await read(doc, 'keys')).toBe('rt')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('[data-interact-bar]'))
    await page.mouse.click(at.x + 300, at.y + 330)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(await read(doc, 'clicks')).toBe(1)
  })

  it('shows the scenes past the browser’s limit as stills, and starts one again when it is selected', async () => {
    const frames = Array.from({ length: 14 }, (_, index) => frame(`scene${index}`, index * 640))
    await seed(frames)
    await page.evaluate(() => window.rulersHarness.viewport({ x: 20, y: 60, zoom: 0.12 }))
    const lost = () =>
      page.evaluate(() =>
        window.rulersHarness
          .scenes()
          .filter((scene) => scene.rested)
          .map((scene) => scene.frameId),
      )
    await expect.poll(async () => (await lost()).length, { timeout: 30_000 }).toBe(2)
    const [still] = await lost()
    const doc = await documentOf(still!)
    expect(
      await doc.$eval('canvas', (canvas) => ({
        lost: canvas.getContext('webgl')!.isContextLost(),
        picture: getComputedStyle(canvas).backgroundImage.startsWith('url("data:image/png'),
      })),
    ).toEqual({ lost: true, picture: true })
    await page.evaluate((id) => window.rulersHarness.select([id]), still!)
    await expect.poll(async () => (await lost()).includes(still!), { timeout: 10_000 }).toBe(false)
    const again = await drawing(still!)
    expect(await again.$eval('canvas', (canvas) => canvas.getContext('webgl')!.isContextLost())).toBe(false)
  })

  it('holds a scene still on a phone after its first look, and plays it once its frame is tapped', async () => {
    await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true })
    await page.reload()
    await page.waitForFunction(() => !!window.rulersHarness)
    await seed([frame('scene', 0)])
    const rested = () => page.evaluate(() => window.rulersHarness.scenes().map((scene) => scene.rested))
    await drawing('scene')
    expect(await rested()).toEqual([false])
    await expect.poll(rested, { timeout: 15_000 }).toEqual([true])
    const badge = await page.$eval('[data-frame-problem="rested"]', (element) => element.textContent)
    expect(badge).toContain('Tap the frame')
    await page.evaluate(() => window.rulersHarness.select(['scene']))
    await expect.poll(rested, { timeout: 10_000 }).toEqual([false])
    await drawing('scene')
  })
})
