import { beforeEach, describe, expect, it } from 'vitest'
import type { Frame, Page } from 'puppeteer-core'
import { findBrowserPath } from '../server/screenshot.ts'
import { fixtureUrl, pagePerTest } from './browser.ts'

type Message = { type: string; reqId?: string; stale?: boolean; html?: string }
type Fixture = { messages: Message[]; testReady: boolean }

/* What three.js does to the canvas it is given: the drawing buffer's size, an inline style and a mark. */
const ENGINE = `const c = document.querySelector('canvas'); c.width = 40; c.height = 20
  c.style.width = '80px'; c.style.display = 'block'; c.dataset.engine = 'three.js r180'
  const g = c.getContext('2d'); g.fillStyle = 'rgb(1,2,3)'; g.fillRect(0, 0, 40, 20)`
/* And what it does when it is given none: it makes one. */
const APPENDS = `const c = document.createElement('canvas'); c.width = 4; c.height = 4
  const g = c.getContext('2d'); g.fillStyle = 'rgb(7,8,9)'; g.fillRect(0, 0, 4, 4); document.body.appendChild(c)`

describe.skipIf(!findBrowserPath())('frame runtime: scenes scripts draw', () => {
  const pages = pagePerTest()
  let page: Page
  let frame: Frame
  let seq = 0

  beforeEach(async () => {
    seq = 0
    page = await pages.open()
    await page.goto(fixtureUrl('frameReplay.html'))
    await page.waitForFunction(
      () =>
        (window as unknown as Fixture).testReady &&
        (window as unknown as Fixture).messages.some((m) => m.type === 'doodle:frame-ready'),
      { timeout: 60_000 },
    )
    frame = page.frames().find((f) => f !== page.mainFrame())!
  }, 60_000)

  /** post `message` and give back its reply */
  async function ask(message: Record<string, unknown> & { type: string }): Promise<Message> {
    const reqId = `req-${++seq}`
    await page.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage(message, '*'), {
      ...message,
      reqId,
    })
    const reply = await page.waitForFunction(
      (reqId) =>
        (window as unknown as Fixture).messages.find((m) => m.type.endsWith('-result') && String(m.reqId) === reqId),
      {},
      reqId,
    )
    return (await reply.jsonValue())!
  }
  const render = (html: string) => ask({ type: 'doodle:html', html })
  const styled = (selector: string, styles: Record<string, string>) =>
    ask({ type: 'doodle:design-selection', phase: 'apply', targets: [{ selector, styles }] })
  const canvas = (index = 0) =>
    frame.evaluate((index) => {
      const c = document.querySelectorAll('canvas')[index]!
      return {
        size: [c.width, c.height],
        style: c.getAttribute('style'),
        engine: c.dataset.engine,
        pixel: [...c.getContext('2d')!.getImageData(0, 0, 1, 1).data],
      }
    }, index)
  const count = (selector: string) => frame.evaluate((s) => document.querySelectorAll(s).length, selector)
  const saved = async () => {
    const found = await page.waitForFunction(() =>
      (window as unknown as Fixture).messages.filter((m) => m.type === 'doodle:edited').at(-1),
    )
    return (await found.jsonValue())!.html!
  }
  const drawn = {
    size: [40, 20],
    style: 'width: 80px; display: block;',
    engine: 'three.js r180',
    pixel: [1, 2, 3, 255],
  }
  const scene = (text: string, attributes = 'id="c"') =>
    `<body><h1>${text}</h1><canvas ${attributes}></canvas><script>${ENGINE}</script></body>`

  it('keeps the size, style and picture an engine gave its canvas when other text changes', async () => {
    await render(scene('one'))
    expect(await canvas()).toEqual(drawn)
    expect(await render(scene('two'))).not.toHaveProperty('stale')
    expect(await canvas()).toEqual(drawn)
    expect(await frame.evaluate(() => document.querySelector('h1')!.textContent)).toBe('two')
  })

  it('gives the canvas an attribute the design changed, and only that one', async () => {
    await render(scene('one', 'id="c" class="a"'))
    await render(scene('one', 'id="c" class="b" title="Scene"'))
    expect(await frame.evaluate(() => document.querySelector('canvas')!.className)).toBe('b')
    expect(await canvas()).toEqual(drawn)
  })

  it('keeps a canvas in place when a layer is added or removed above it', async () => {
    await render(scene('one'))
    await frame.evaluate(() => ((window as unknown as { first: Element }).first = document.querySelector('canvas')!))
    const same = () =>
      frame.evaluate(() => (window as unknown as { first: Element }).first === document.querySelector('canvas'))
    const added = scene('one').replace('<h1>', '<p>new</p><h1>')
    expect(await render(added)).not.toHaveProperty('stale')
    expect([await same(), await canvas(), await count('p')]).toEqual([true, drawn, 1])
    expect(await render(scene('one'))).not.toHaveProperty('stale')
    expect([await same(), await canvas(), await count('p')]).toEqual([true, drawn, 0])
  })

  it('keeps a canvas a script made, once, and leaves it out of what is saved', async () => {
    const design = (text: string) => `<body><h1>${text}</h1><script>${APPENDS}</script></body>`
    await render(design('one'))
    await render(design('two'))
    expect([await count('canvas'), (await canvas()).pixel]).toEqual([1, [7, 8, 9, 255]])
    await styled('body > h1', { color: 'red' })
    const html = await saved()
    expect(html).not.toContain('<canvas')
    expect(html).toContain('color: red')
  })

  it('saves the canvas as the design wrote it, with the style the person gave it', async () => {
    await render(scene('one', 'id="c" style="opacity: 0.5"'))
    await styled('#c', { 'border-radius': '8px' })
    const html = await saved()
    const tag = /<canvas[^>]*>/.exec(html)![0]
    expect(tag).toContain('opacity: 0.5')
    expect(tag).toContain('border-radius: 8px')
    expect(tag).not.toMatch(/width|height|engine|display/)
    expect(await render(html)).not.toHaveProperty('stale')
    const after = await canvas()
    expect([after.size, after.engine, after.pixel]).toEqual([drawn.size, drawn.engine, drawn.pixel])
  })

  it('leaves a loading screen hidden that the design’s script hid', async () => {
    const design = (text: string) =>
      `<body><div id="loading">Loading</div><h1>${text}</h1><canvas></canvas>
       <script>${ENGINE}; document.getElementById('loading').style.display = 'none'</script></body>`
    await render(design('one'))
    await render(design('two'))
    expect(await frame.evaluate(() => document.getElementById('loading')!.style.display)).toBe('none')
  })

  it('asks for a fresh document when a script that ran changes, and leaves this one as it was', async () => {
    await render(scene('one'))
    expect(await render(scene('two').replace('rgb(1,2,3)', 'rgb(9,9,9)'))).toMatchObject({ stale: true })
    expect(await canvas()).toEqual(drawn)
    expect(await frame.evaluate(() => document.querySelector('h1')!.textContent)).toBe('one')
    expect(await render(scene('three'))).toMatchObject({ stale: true })
  })

  it('asks for a fresh document when a script is taken out, or its data changes', async () => {
    const data = (n: number) =>
      `<script type="application/json" id="d">${n}</script><script>document.title = d.textContent</script>`
    await render(data(1))
    expect(await render(data(2))).toMatchObject({ stale: true })
  })

  it('adds a script to a design whose scripts have run without starting again', async () => {
    await render(scene('one'))
    const added = scene('one').replace('</body>', '<script>document.title = "added"</script></body>')
    expect(await render(added)).not.toHaveProperty('stale')
    expect(await frame.evaluate(() => document.title)).toBe('added')
  })

  it('waits for the end of a script that is still being written', async () => {
    const whole = `<h1>one</h1><script>window.runs = (window.runs ?? 0) + 1</script>`
    for (let end = whole.indexOf('window'); end < whole.length; end += 7)
      expect(await render(whole.slice(0, end))).not.toHaveProperty('stale')
    expect(await render(whole)).not.toHaveProperty('stale')
    expect(await frame.evaluate(() => (window as unknown as { runs: number }).runs)).toBe(1)
  })
})
