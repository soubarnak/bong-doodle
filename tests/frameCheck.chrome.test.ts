import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { comparePictures, compareTexts, type TextFact } from '../server/designCompare.ts'
import { checkFrame, findBrowserPath } from '../server/screenshot.ts'
import { store } from '../server/store.ts'
import type { Frame } from '../shared/types.ts'

vi.mock('../server/accessReads.ts', () => import('./memoryAccess.ts'))
vi.mock('../server/db/persist.ts', () => ({
  readTasks: async () => ({ tasks: [], feedback: [] }),
  saveCanvas: () => {},
  refreshAssetRefs: () => {},
  saveFrame: () => {},
  saveFrameNow: async () => {},
  saveActivity: () => {},
  saveFrameVersion: () => {},
  saveComponent: () => {},
}))

store.init([{ id: 'check-canvas', name: 'Check', createdAt: 0, updatedAt: 0, frames: [] }])

const frame = (body: string): Frame => ({
  id: 'checked',
  canvasId: 'check-canvas',
  name: 'Screen',
  html: `<!doctype html><html><body style="margin:0;font:16px sans-serif">${body}</body></html>`,
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: 'alice',
})

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='

describe.skipIf(!findBrowserPath())('checkFrame', () => {
  it('measures contrast on plain backgrounds and leaves pictures and gradients alone', async () => {
    const { checks } = await checkFrame(
      frame(`
        <p style="margin:0;color:#999">Too faint</p>
        <p style="margin:0;color:oklch(0.3 0 0)">Fine</p>
        <h1 style="margin:0;font-size:32px;color:#888">Large text needs less</h1>
        <div style="background:#1e3a8a"><span style="color:rgba(255,255,255,.35)">Faint on blue</span></div>
        <div style="background:linear-gradient(#fff,#000)"><span style="color:#999">On a gradient</span></div>`),
    )
    expect(checks.contrast.map((problem) => problem.text)).toEqual(['Too faint', 'Faint on blue'])
    expect(checks.contrast[0]).toMatchObject({ color: '#999999', background: '#ffffff', ratio: 2.85, needs: 4.5 })
  })

  it('names pictures and controls that have no name', async () => {
    const { checks } = await checkFrame(
      frame(`<img src="${PIXEL}" width="40" height="40"><img alt="" src="${PIXEL}" width="40" height="40">
        <button style="width:40px;height:40px"><svg width="10" height="10"></svg></button><button>Save</button>
        <input><label>Name <input></label>`),
    )
    expect(checks.unnamed.map(({ detail }) => detail)).toEqual([
      'picture without alt text',
      'button without a name',
      'field without a label',
    ])
  })

  it('takes a picture behind the content for a background', async () => {
    const { problems } = await checkFrame(
      frame(`<img alt="" src="${PIXEL}" style="position:absolute;inset:0;width:400px;height:300px">
        <h1 style="position:absolute;left:20px;top:40px;margin:0">Over the picture</h1>`),
    )
    expect(problems).toEqual([])
  })

  it('tells a drawn scene from a blank one', async () => {
    const draw = (color: string, triangle: boolean) => `<canvas width="200" height="100"></canvas><script>
      const gl = document.currentScript.previousElementSibling.getContext('webgl', { preserveDrawingBuffer: true })
      gl.clearColor(${color}); gl.clear(gl.COLOR_BUFFER_BIT)
      if (${triangle}) { gl.enable(gl.SCISSOR_TEST); gl.scissor(20, 20, 60, 60); gl.clearColor(1, 1, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT) }
    </script>`
    const { checks } = await checkFrame(frame(draw('0,0,1,1', true) + draw('0,0,1,1', false)))
    expect(checks.scenes.map(({ state }) => state)).toEqual(['ok', 'blank'])
  })
})

describe('comparing a design with its page', () => {
  const fact = (text: string, more: Partial<TextFact> = {}): TextFact => ({
    text,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    color: 'rgb(0, 0, 0)',
    fontSize: '16px',
    fontWeight: '400',
    font: 'Inter',
    ...more,
  })

  it('pairs each text and says what differs', () => {
    expect(
      compareTexts(
        [fact('Buy'), fact('Title', { fontSize: '32px' }), fact('Gone')],
        [fact('BUY', { x: 2 }), fact('Title', { fontSize: '28px', y: 40 }), fact('New')],
      ),
    ).toEqual([
      { text: 'Title', kind: 'changed', changes: { fontSize: '32px → 28px', position: '0,0 → 0,40' } },
      { text: 'Gone', kind: 'missing' },
      { text: 'New', kind: 'extra' },
    ])
  })

  it('finds where two pictures differ, also when one is taller', async () => {
    const plain = (height: number) => sharp({ create: { width: 240, height, channels: 3, background: '#ffffff' } })
    const box = await sharp({ create: { width: 48, height: 24, channels: 3, background: '#000000' } })
      .png()
      .toBuffer()
    const design = await plain(240).png().toBuffer()
    const page = await plain(480)
      .composite([{ input: box, left: 96, top: 120 }])
      .png()
      .toBuffer()
    const { regions, differentPercent, picture } = await comparePictures(design, page, 240)
    expect(regions).toEqual([{ x: 96, y: 120, width: 48, height: 24 }])
    expect(differentPercent).toBe(1)
    expect((await sharp(picture).metadata()).width).toBe(240 * 3 + 32)
  })
})
