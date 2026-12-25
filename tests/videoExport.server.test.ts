import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { videoSettings, videoSize } from '../shared/videoExport.ts'
import { findBrowserPath } from '../server/screenshot.ts'
import type { Canvas, Frame } from '../shared/types.ts'
import { Client, sharedServer, type Server } from './harness.ts'

describe('what a video is made with', () => {
  it('keeps every setting inside what can be made', () => {
    expect(videoSettings({})).toEqual({ format: 'mp4', seconds: 5, rate: 30, scale: 1 })
    expect(videoSettings({ format: 'exe', seconds: 900, rate: 1000, scale: 'x' })).toEqual({
      format: 'mp4',
      seconds: 15,
      rate: 30,
      scale: 1,
    })
    expect(videoSettings({ format: 'webm', seconds: '3', rate: 60, scale: 2 })).toMatchObject({ seconds: 3, scale: 2 })
  })

  it('gives even sides, and brings a frame too large for a video down to fit', () => {
    expect(videoSize({ width: 375, height: 811 }, 1)).toEqual({ scale: 1, width: 374, height: 810 })
    const long = videoSize({ width: 1440, height: 9000 }, 2)
    expect(long.height).toBeLessThanOrEqual(4096)
    expect(long.width / long.height).toBeCloseTo(1440 / 9000, 2)
  })
})

describe.skipIf(!findBrowserPath())('the video of a frame, over HTTP', () => {
  let server: Server
  let owner: Client
  let frame: Frame
  beforeAll(async () => {
    server = await sharedServer()
    owner = new Client(server)
    await owner.signUp('filmer@example.com', 'Filmer')
    const canvas = (await (await owner.post('/api/canvases', { name: 'Film' })).json()) as Canvas
    frame = (await (
      await owner.post(`/api/canvases/${canvas.id}/frames`, {
        name: 'Loading "bar"',
        html: '<!doctype html><style>@keyframes g{to{width:200px}} i{display:block;width:0;height:40px;background:red;animation:g 1s}</style><i></i>',
        width: 200,
        height: 120,
      })
    ).json()) as Frame
  }, 60_000)
  afterAll(() => server?.stop?.())

  it('is started, asked after and fetched', async () => {
    const started = await owner.post(`/api/frames/${frame.id}/video`, { format: 'webm', seconds: 0.5, rate: 24 })
    expect(started.status).toBe(202)
    let status = (await started.json()) as { id: string; state: string; file?: string; error?: string }
    for (let tries = 0; !status.file && status.state !== 'failed' && tries < 200; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 200))
      status = (await (await owner.get(`/api/videos/${status.id}`)).json()) as typeof status
    }
    expect(status).toMatchObject({ state: 'ready', width: 200, height: 120 })
    const file = await owner.get(status.file!)
    expect(file.headers.get('content-type')).toContain('video/webm')
    expect(file.headers.get('content-disposition')).toBe('attachment; filename="Loading bar.webm"')
    /* the four bytes every WebM starts with */
    expect([...new Uint8Array(await file.arrayBuffer()).slice(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3])
  }, 90_000)

  it('is refused for a frame out of reach, and a video nobody made is not there', async () => {
    const stranger = new Client(server)
    await stranger.signUp('stranger@example.com', 'Stranger')
    expect((await stranger.post(`/api/frames/${frame.id}/video`, {})).status).toBeGreaterThanOrEqual(403)
    expect((await owner.get('/api/videos/nothing')).status).toBe(404)
    expect((await owner.get('/api/videos/nothing/file')).status).toBe(404)
  })
})
