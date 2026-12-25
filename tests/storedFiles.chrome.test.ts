import fs from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { problemsIn } from '../server/renderProblems.ts'
import { findBrowserPath, inspectFrame, renderFrame } from '../server/screenshot.ts'
import { store } from '../server/store.ts'
import type { Frame } from '../shared/types.ts'
import { stubEnv, unstubAllEnvs } from './envStub.ts'

/* What the server's storage holds. Nothing listens at its public address: a server behind a tunnel
   or a home router often cannot reach its own. */
const FONT = fs.readFileSync(new URL('./fixtures/fonts/nunito-sans-bold-italic.woff2', import.meta.url))
const PICTURE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c00"/></svg>',
)
vi.mock('../server/assets.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/assets.ts')>()),
  getAsset: async (id: string) => {
    if (id === 'picture') return { meta: { id, mime: 'image/svg+xml', ext: 'svg', size: PICTURE.length }, buf: PICTURE }
    if (id === 'font') return { meta: { id, mime: 'font/woff2', ext: 'woff2', size: FONT.length }, buf: FONT }
    return null
  },
}))

store.init([{ id: 'stored-canvas', name: 'Stored', createdAt: 0, updatedAt: 0, frames: [] }])
beforeAll(() => stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:9'))
afterAll(() => unstubAllEnvs())

const frame = (body: string, attributes = ''): Frame => ({
  id: 'stored',
  canvasId: 'stored-canvas',
  name: 'Stored',
  html: `<!doctype html><html${attributes}><head></head><body style="margin:0;background:#fff">${body}</body></html>`,
  x: 0,
  y: 0,
  width: 200,
  height: 80,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: 'alice',
})

const FACE = "<style>@font-face{font-family:Probe;src:url(/a/font.woff2) format('woff2')}</style>"
const text = (family: string) => `<p style="margin:0;font:32px ${family}">Hamburg</p>`

describe.skipIf(!findBrowserPath())('stored files in server renders', () => {
  it('draws an uploaded picture and font with the public address out of reach', async () => {
    const drawn = await renderFrame(frame('<img src="/a/picture.svg">'))
    const same = await renderFrame(frame('<div style="width:40px;height:40px;background:#c00"></div>'))
    expect(drawn.equals(same)).toBe(true)
    expect(problemsIn(drawn)).toEqual([])

    const withFont = await renderFrame(frame(FACE + text('Probe')))
    expect(withFont.equals(await renderFrame(frame(text('sans-serif'))))).toBe(false)
    expect(problemsIn(withFont)).toEqual([])
  }, 60_000)

  it('names what did not load and what threw', async () => {
    const broken = frame('<img src="/a/gone.png?key=secret"><script>missingLibrary.start()</script>')
    const expected = [
      { kind: 'error', detail: expect.stringContaining('missingLibrary is not defined') },
      { kind: 'picture', url: 'http://127.0.0.1:9/a/gone.png', detail: 'did not load' },
    ]
    expect(problemsIn(await renderFrame(broken))).toEqual(expect.arrayContaining(expected))
    expect((await inspectFrame(broken)).loadProblems).toEqual(expect.arrayContaining(expected))
  }, 60_000)

  const scene = (ms: number, after = '') =>
    `<canvas width="200" height="80" style="display:block"></canvas><script>setTimeout(() => {
       const c = document.querySelector('canvas').getContext('2d'); c.fillStyle = '#00c'; c.fillRect(0, 0, 200, 80); ${after}
     }, ${ms})</script>`
  const blue = () => renderFrame(frame('<div style="height:80px;background:#00c"></div>'))

  it('gives a drawn scene time, and takes its word for when it is ready', async () => {
    const expected = await blue()
    expect((await renderFrame(frame(scene(900)))).equals(expected)).toBe(true)
    const late = scene(3000, "document.documentElement.setAttribute('data-preview-ready', '')")
    expect((await renderFrame(frame(late))).equals(expected)).toBe(true)
  }, 60_000)

  it('shows the moment a frame names for its picture', async () => {
    const expected = await blue()
    expect((await renderFrame(frame(scene(2500), ' data-preview-at="3"'))).equals(expected)).toBe(true)
    expect((await renderFrame(frame(scene(2500), ' data-preview-at="0.5"'))).equals(expected)).toBe(false)
  }, 60_000)

  it('draws a WebGL scene', async () => {
    const gl = `<canvas width="200" height="80" style="display:block"></canvas><script>
      const gl = document.querySelector('canvas').getContext('webgl2'); gl.clearColor(0, 0, 0.8, 1); gl.clear(gl.COLOR_BUFFER_BIT)</script>`
    const drawn = await renderFrame(frame(gl))
    expect(problemsIn(drawn)).toEqual([])
    expect(drawn.equals(await blue())).toBe(true)
  }, 60_000)
})
