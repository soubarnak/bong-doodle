import { beforeEach, describe, expect, it } from 'vitest'
import type { Frame, HTTPRequest, Page } from 'puppeteer-core'
import { findBrowserPath } from '../server/screenshot.ts'
import { fixtureUrl, pagePerTest } from './browser.ts'

type Message = { type: string; reqId?: string; kind?: string; detail?: string }
type Fixture = { messages: Message[]; testReady: boolean }

const CDN = 'https://cdn.invalid/'

/* Stands for three.js's global build: one name on window, which draws. */
const THREE_GLOBAL = `window.THREE = { paint(canvas, color) {
  const gl = canvas.getContext('2d'); gl.fillStyle = color; gl.fillRect(0, 0, canvas.width, canvas.height) } }`
const THREE_MODULE = `export function paint(canvas, color) {
  const gl = canvas.getContext('2d'); gl.fillStyle = color; gl.fillRect(0, 0, canvas.width, canvas.height) }`

describe.skipIf(!findBrowserPath())('frame runtime: the order scripts run in', () => {
  const pages = pagePerTest()
  let page: Page
  let frame: Frame
  let seq = 0
  /** what the CDN answers, by path; a held one waits for `release` */
  let files: Record<string, string>
  let held: Map<string, HTTPRequest>
  let hold: Set<string>

  beforeEach(async () => {
    seq = 0
    files = {}
    held = new Map()
    hold = new Set()
    page = await pages.open()
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      if (!request.url().startsWith(CDN)) return void request.continue()
      const name = request.url().slice(CDN.length)
      if (hold.has(name)) held.set(name, request)
      else void answer(request, name)
    })
    await page.goto(fixtureUrl('frameReplay.html'))
    await page.waitForFunction(
      () =>
        (window as unknown as Fixture).testReady &&
        (window as unknown as Fixture).messages.some((m) => m.type === 'doodle:frame-ready'),
      { timeout: 60_000 },
    )
    frame = page.frames().find((f) => f !== page.mainFrame())!
  }, 60_000)

  function answer(request: HTTPRequest, name: string): Promise<void> {
    const body = files[name]
    if (body === undefined) return request.abort()
    return request.respond({
      contentType: 'application/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body,
    })
  }
  async function release(name: string): Promise<void> {
    await expect.poll(() => held.has(name)).toBe(true)
    await answer(held.get(name)!, name)
  }
  async function render(html: string): Promise<void> {
    const reqId = `req-${++seq}`
    await page.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage(message, '*'), {
      type: 'doodle:html',
      html,
      reqId,
    })
    await page.waitForFunction(
      (reqId) =>
        (window as unknown as Fixture).messages.some((m) => m.type === 'doodle:html-result' && m.reqId === reqId),
      {},
      reqId,
    )
  }
  const order = () => frame.evaluate(() => (window as unknown as { order?: string[] }).order ?? [])
  const pixel = () =>
    frame.evaluate(() => {
      const canvas = document.querySelector('canvas')!
      return [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data]
    })
  const problems = () =>
    page.evaluate(() =>
      (window as unknown as Fixture).messages
        .filter((m) => m.type === 'doodle:script-problem')
        .map(({ kind, detail }) => ({ kind, detail })),
    )
  const log = (name: string) => `(window.order ??= []).push('${name}');`

  it('runs an inline script after the global library above it has loaded', async () => {
    files['three.min.js'] = THREE_GLOBAL
    hold.add('three.min.js')
    await render(`<body><canvas width="4" height="4"></canvas><script src="${CDN}three.min.js"></script>
      <script>THREE.paint(document.querySelector('canvas'), 'rgb(1,2,3)')</script></body>`)
    expect(await pixel()).toEqual([0, 0, 0, 0])
    await release('three.min.js')
    await expect.poll(pixel).toEqual([1, 2, 3, 255])
    expect(await problems()).toEqual([])
  })

  it('runs a module that finds its library through an import map', async () => {
    files['three.module.js'] = THREE_MODULE
    await render(`<head><script type="importmap">{"imports":{"three":"${CDN}three.module.js"}}</script></head>
      <body><canvas width="4" height="4"></canvas><script type="module">
      import { paint } from 'three'; paint(document.querySelector('canvas'), 'rgb(4,5,6)')</script></body>`)
    await expect.poll(pixel).toEqual([4, 5, 6, 255])
    expect(await problems()).toEqual([])
  })

  it('keeps the order of classic, deferred and module scripts whichever loads first', async () => {
    for (const name of ['a', 'b', 'defer', 'module']) files[name + '.js'] = log(name)
    hold.add('a.js')
    await render(`<head><script defer src="${CDN}defer.js"></script><script src="${CDN}a.js"></script>
      <script src="${CDN}b.js"></script><script>${log('inline')}</script></head>
      <body><script type="module" src="${CDN}module.js"></script><script type="module">${log('inline module')}</script>
      <script>${log('last inline')}</script></body>`)
    await page.waitForResponse(CDN + 'b.js').catch(() => {})
    expect(await order()).toEqual([])
    await release('a.js')
    await expect.poll(order).toEqual(['a', 'b', 'inline', 'last inline', 'defer', 'module', 'inline module'])
  })

  it('runs an async script when it loads, holding nothing back', async () => {
    files['async.js'] = log('async')
    hold.add('async.js')
    await render(`<script async src="${CDN}async.js"></script><script>${log('inline')}</script>`)
    expect(await order()).toEqual(['inline'])
    await release('async.js')
    await expect.poll(order).toEqual(['inline', 'async'])
  })

  it('goes on past scripts that never run or load', async () => {
    await render(`<script type="application/json">{"a":1}</script><script type="x-shader/x-vertex">void main(){}</script>
      <script nomodule src="${CDN}old.js"></script><script type="text/template" src="${CDN}page.html"></script>
      <script>${log('inline')}</script><script type="module">${log('module')}</script>`)
    await expect.poll(order).toEqual(['inline', 'module'])
  })

  it('says which library did not load, runs the scripts after it, and leaves the design alone', async () => {
    const html = `<canvas></canvas><script src="${CDN}gone.js"></script>
      <script>${log('before')}THREE.paint()</script><script>${log('after')}</script>`
    await render(html)
    await expect.poll(order).toEqual(['before', 'after'])
    await expect.poll(problems).toEqual([
      { kind: 'load', detail: CDN + 'gone.js' },
      { kind: 'error', detail: 'Uncaught ReferenceError: THREE is not defined' },
    ])
    expect(await frame.evaluate(() => document.body.children.length)).toBe(4)
  })

  it('says when a module import did not load', async () => {
    await render(`<script type="module">import '${CDN}gone.js'</script><script type="module">${log('next')}</script>`)
    await expect.poll(order).toEqual(['next'])
    await expect.poll(problems).toEqual([{ kind: 'load', detail: '' }])
  })

  it('sends DOMContentLoaded and load once the scripts have run, to each listener once', async () => {
    files['lib.js'] = log('lib')
    const first = `<script>document.addEventListener('DOMContentLoaded', () => { ${log('ready')} })
      window.addEventListener('DOMContentLoaded', () => { ${log('window ready')} })
      window.addEventListener('load', () => { ${log('load')} }); window.onload = () => { ${log('onload')} }</script>
      <script src="${CDN}lib.js"></script>`
    await render(first)
    await expect.poll(order).toEqual(['lib', 'ready', 'window ready', 'load', 'onload'])
    await render(first + `<script>${log('added')}</script>`)
    await expect.poll(order).toEqual(['lib', 'ready', 'window ready', 'load', 'onload', 'added'])
  })

  it('does not run anything twice when the design changes while a library loads', async () => {
    files['lib.js'] = log('lib')
    hold.add('lib.js')
    const design = (text: string) =>
      `<p>${text}</p><script src="${CDN}lib.js"></script><script>${log('inline')}</script>`
    await render(design('one'))
    await render(design('two'))
    await release('lib.js')
    await expect.poll(order).toEqual(['lib', 'inline'])
    await render(design('three'))
    expect(await order()).toEqual(['lib', 'inline'])
  })
})
