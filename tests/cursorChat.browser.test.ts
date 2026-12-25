import { beforeEach, describe, expect, it } from 'vitest'
import type { Page } from 'puppeteer-core'
import { findBrowserPath } from '../server/screenshot'
import { fixtureUrl, pagePerTest } from './browser'

const FIELD = 'input[aria-label="Chat beside your cursor"]'

describe.skipIf(!findBrowserPath())('chat beside the cursor', { timeout: 60_000 }, () => {
  const pages = pagePerTest()
  let page: Page

  beforeEach(async () => {
    page = await pages.open()
    page.setDefaultTimeout(15_000)
    await page.setViewport({ width: 1200, height: 800 })
    await page.goto(fixtureUrl('rulers.html'))
    await page.waitForFunction(() => !!window.rulersHarness)
    await page.evaluate(() => {
      const pages = [{ id: 'p', name: 'Main' }]
      window.rulersHarness.seed({ id: 'c', name: 'Talk', frames: [], pages, createdAt: 0, updatedAt: 0 })
      window.rulersHarness.viewport({ x: 0, y: 0, zoom: 1 })
    })
  }, 60_000)

  it('opens where the pointer is, follows it, and closes on Escape', async () => {
    await page.mouse.move(500, 400)
    await page.keyboard.down('Alt')
    await page.keyboard.press('c')
    await page.keyboard.up('Alt')
    await page.waitForSelector(FIELD)
    await page.keyboard.type('this one / that one')
    expect(await page.$eval(FIELD, (field) => (field as HTMLInputElement).value)).toBe('this one / that one')
    const left = () => page.$eval(FIELD, (field) => Math.round(field.getBoundingClientRect().left))
    expect(await left()).toBe(514)
    await page.mouse.move(600, 420)
    expect(await left()).toBe(614)
    /* Enter starts over, for the next line */
    await page.keyboard.press('Enter')
    expect(await page.$eval(FIELD, (field) => (field as HTMLInputElement).value)).toBe('')
    await page.keyboard.press('Escape')
    await page.waitForSelector(FIELD, { hidden: true })
  })

  it('shows what another person says, and lets it go after a while', async () => {
    await page.evaluate(() => window.rulersHarness.peer('Rina', 'look here'))
    const shown = () => page.evaluate(() => document.body.textContent.includes('look here'))
    expect(await shown()).toBe(true)
    await expect.poll(shown, { timeout: 10_000 }).toBe(false)
  })
})
