import type { Page } from 'puppeteer-core'
import { PREVIEW_READY_ATTRIBUTE, signalsReady } from '../shared/previewTiming.ts'
import { DEFAULT_CAPTURE_DELAY_MS } from './renderLimits.ts'

/** How long a frame with a drawn scene gets when it says nothing about when it is ready. Library,
 *  shaders and a first model are usually on screen by then. */
const SCENE_DELAY_MS = 2000
/** The longest a frame that promised to say when it is ready is waited for. */
const READY_TIMEOUT_MS = 10_000

/** Hold until the page is worth a picture: the delay asked for, the frame's own word that it is
 *  ready, or a wait that suits what it draws. */
export async function waitUntilReady(page: Page, html: string, delayMs?: number): Promise<void> {
  if (delayMs !== undefined) return pause(delayMs)
  const promised = signalsReady(html)
  /* asked of the page and not of its HTML: libraries make their own canvas. An embedded chart or
     a decoration is a canvas too, and pays the same short wait */
  const scene = promised || (await page.evaluate(() => !!document.querySelector('canvas')).catch(() => false))
  if (scene) {
    await page
      .waitForSelector(`html[${PREVIEW_READY_ATTRIBUTE}]`, { timeout: promised ? READY_TIMEOUT_MS : SCENE_DELAY_MS })
      .catch(() => {})
  }
  await pause(DEFAULT_CAPTURE_DELAY_MS)
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
