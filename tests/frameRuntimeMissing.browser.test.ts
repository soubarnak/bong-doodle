import { beforeEach, describe, expect, it } from 'vitest'
import type { Page } from 'puppeteer-core'
import { findBrowserPath } from '../server/screenshot.ts'
import { fixtureUrl, pagePerTest } from './browser.ts'

type Missing = { kind: string; detail: string; selector: string }
type Fixture = { messages: { type: string; reqId?: string; missing?: Missing[] }[]; testReady: boolean }

const GONE = 'https://pictures.invalid/gone.png'
const DOT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

describe.skipIf(!findBrowserPath())('frame runtime: pictures and fonts that never came', () => {
  const pages = pagePerTest()
  let page: Page

  beforeEach(async () => {
    page = await pages.open()
    await page.goto(fixtureUrl('frameReplay.html'))
    await page.waitForFunction(
      () =>
        (window as unknown as Fixture).testReady &&
        (window as unknown as Fixture).messages.some((m) => m.type === 'doodle:frame-ready'),
      { timeout: 60_000 },
    )
  }, 60_000)

  const render = (html: string) =>
    page.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage(message, '*'), {
      type: 'doodle:html',
      html,
      reqId: 'one',
    })
  const said = () =>
    page.evaluate(() =>
      (window as unknown as Fixture).messages.flatMap((m) => (m.type === 'doodle:missing' ? [m.missing!] : [])),
    )

  it('names a picture that did not load, and takes it back once another is in its place', async () => {
    await render(`<body><img id="photo" src="${GONE}"></body>`)
    await expect.poll(said, { timeout: 8000 }).toEqual([[{ kind: 'picture', detail: GONE, selector: '#photo' }]])
    await render(`<body><img id="photo" src="${DOT}"></body>`)
    await expect.poll(async () => (await said()).at(-1), { timeout: 8000 }).toEqual([])
  })

  it('names a font nothing answers, and leaves a stack with another choice alone', async () => {
    await render(`<body>
      <p id="a" style="font-family: 'No Such Face', sans-serif">One</p>
      <p style="font-family: 'No Such Face', system-ui, sans-serif">Two</p>
      <p style="font-family: serif">Three</p></body>`)
    await expect.poll(said, { timeout: 8000 }).toEqual([[{ kind: 'font', detail: 'No Such Face', selector: '#a' }]])
  })
})
