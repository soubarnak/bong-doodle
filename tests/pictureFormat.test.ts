import express from 'express'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { afterEach, expect, it, vi } from 'vitest'
import { toSmallFormat } from '../server/pictureFormat.ts'
import { getImage } from '../server/previews.ts'
import { mountFrameImageRoutes } from '../server/routes/assets.ts'
import { store } from '../server/store.ts'
import type { Frame } from '../shared/types.ts'

vi.mock('../server/previews.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/previews.ts')>()),
  getImage: vi.fn(),
}))

afterEach(() => {
  vi.restoreAllMocks()
})

const render = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#0a7' } })
    .png()
    .toBuffer()

it.each([
  ['webp', 'webp'],
  ['avif', 'heif'],
] as const)('serves a frame as %s, made from the PNG render', async (ext, decoded) => {
  const frame: Frame = {
    id: 'poster',
    canvasId: 'canvas',
    pageId: 'page',
    name: 'Poster',
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    html: '<p>Poster</p>',
    createdAt: 1,
    updatedAt: 1,
    updatedBy: 'Ada',
  }
  vi.spyOn(store, 'getFrame').mockReturnValue(frame)
  vi.mocked(getImage).mockResolvedValue({ status: 'ok', buf: await render(400, 200) })
  const app = express()
  mountFrameImageRoutes(app)
  const server = app.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    const res = await fetch(`http://127.0.0.1:${port}/i/${frame.id}.${ext}?scale=2&download`)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe(`image/${ext}`)
    expect(res.headers.get('Content-Disposition')).toBe(`attachment; filename="Poster@2x.${ext}"`)
    const picture = await sharp(Buffer.from(await res.arrayBuffer())).metadata()
    expect(picture).toMatchObject({ format: decoded, width: 400, height: 200 })
    expect(vi.mocked(getImage).mock.lastCall?.[1]).toMatchObject({ ext: 'png', scale: 2 })
    expect((await fetch(`http://127.0.0.1:${port}/i/${frame.id}.tiff`)).status).toBe(404)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

it('makes one render into a format once, and again for another quality', async () => {
  const png = await render(20, 20)
  const first = await toSmallFormat(png, 'webp', 90)
  expect(await toSmallFormat(png, 'webp', 90)).toBe(first)
  expect(await toSmallFormat(png, 'webp', 10)).not.toBe(first)
})

it('fits a page taller than WebP can hold', async () => {
  const tall = await sharp(await toSmallFormat(await render(40, 20_000), 'webp', 80)).metadata()
  expect(tall.height).toBe(16_383)
})
