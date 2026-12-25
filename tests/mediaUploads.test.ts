import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

/* A GIF's bytes stand for "a picture"; the media below hold what their formats open with. */
const objects = vi.hoisted(() => new Map<string, Buffer>())
vi.mock('../server/db/index.ts', async () => {
  const { migratedPglite } = await import('./support/pgliteSnapshot.ts')
  const { drizzle } = await import('drizzle-orm/pglite')
  const schema = await import('../server/db/schema.ts')
  return { db: drizzle(await migratedPglite(), { schema }) }
})
vi.mock('../server/storage.ts', () => ({
  storageMode: 'disk',
  signedGetUrl: async () => null,
  putObject: async (key: string, buf: Buffer) => void objects.set(key, buf),
  getObject: async (key: string) => objects.get(key) ?? null,
  getObjectRange: async (key: string, start: number, end: number) => objects.get(key)?.subarray(start, end + 1) ?? null,
}))

const { createAsset, createUpload, createUploadTicket, uploadUsage } = await import('../server/assets.ts')
const { uploadCap, uploadLimits } = await import('../server/entitlements.ts')
const { mountPublicAssetRoutes } = await import('../server/routes/assets.ts')
const { stubEnv, unstubAllEnvs } = await import('./envStub.ts')

const bytes = (hex: string) => Buffer.from(hex.replaceAll(' ', ''), 'hex')
const box = (brand: string, ...compatible: string[]) => {
  const body = Buffer.from(`ftyp${brand}\0\0\0\0${compatible.join('')}`, 'latin1')
  const size = Buffer.alloc(4)
  size.writeUInt32BE(body.length + 4)
  return Buffer.concat([size, body, Buffer.alloc(64)])
}
const gltf = (asset: string) => Buffer.from(`{"scenes":[],"asset":${asset}}`)
const MEDIA: [string, string, Buffer][] = [
  ['glb', 'model/gltf-binary', Buffer.from('glTF\x02\0\0\0', 'latin1')],
  ['gltf', 'model/gltf+json', gltf('{"version":"2.0"}')],
  ['hdr', 'image/vnd.radiance', Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n')],
  ['exr', 'image/x-exr', bytes('76 2f 31 01 02 00 00 00')],
  ['json', 'application/json', Buffer.from('{"v":"5.9.0","fr":30,"ip":0,"op":60,"w":100,"h":80,"layers":[]}')],
  ['riv', 'application/vnd.rive', Buffer.from('RIVE\x07\0', 'latin1')],
  ['ktx2', 'image/ktx2', bytes('ab 4b 54 58 20 32 30 bb 0d 0a 1a 0a')],
  ['mp4', 'video/mp4', box('isom', 'iso2', 'avc1', 'mp41')],
  ['webm', 'video/webm', Buffer.concat([bytes('1a 45 df a3 9f 42 82 84'), Buffer.from('webm')])],
]
/* 64 by 48, its left half red and its right half green, as an iPhone writes a photo */
const PHOTO = Buffer.from(
  'AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAX1tZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAA' +
    'AAAERAAAEAAQAAAAABoQABAAAAAAAAAD8AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA/WlwcnAA' +
    'AADdaXBjbwAAAHZodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQAqQgEBA3AAAAMAkA' +
    'AAAwAAAwAeoCCBBZbq5Ka5uAhoMCAAAAMDIAAAAwAhYgABAAZEAcFzwIkAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAAAAAAQAAAAEAA' +
    'AAAoY2xhcAAAAEAAAAABAAAAMAAAAAEAAAAAAAAAAv////AAAAACAAAAEHBpeGkAAAAAAwgICAAAABhpcG1hAAAAAAAAAAEAAQWBAgMFhAAAAE' +
    'dtZGF0AAAAOygBrxOA9SeBP/+q1H/8ymeH4i/zEq20NaPviN/+3P+6iaHm+Zo98oKDQTJ3Ucgpftiz6pjt7Y17HxOc',
  'base64',
)
const meta = { canvasId: 'c1', uploadedBy: 'Alice' }

let server: Server
let origin: string
beforeAll(async () => {
  const app = express()
  mountPublicAssetRoutes(app)
  server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => {
  unstubAllEnvs()
  server.close()
})

describe('3D files and video', () => {
  it.each(MEDIA)('takes %s and says how a design loads it', async (ext, mime, buf) => {
    const asset = await createUpload(buf, meta, uploadCap({}))
    expect(asset).toMatchObject({ ext, mime })
    expect(uploadUsage(asset.mime, 'U')).toContain('U')
    expect(uploadUsage(asset.mime, 'U')).not.toContain('<img')
    const served = await fetch(`${origin}/a/${asset.id}.${ext}`)
    expect(served.headers.get('content-type')).toContain(mime)
    expect(served.headers.get('access-control-allow-origin')).toBe('*')
    expect(Buffer.from(await served.arrayBuffer()).equals(buf)).toBe(true)
  })

  it.each([
    ['a Matroska film', Buffer.concat([bytes('1a 45 df a3'), Buffer.from('matroska')])],
    ['a QuickTime film', box('qt  ', 'qt  ')],
    ['any other JSON', gltf('"none"')],
    ['a script', Buffer.from('<script>alert(1)</script>')],
  ])('refuses %s and names what it takes', async (_name, buf) => {
    await expect(createUpload(buf, meta, uploadCap({}))).rejects.toThrow(/unsupported file type.*glb/)
  })

  it('keeps imports and generated pictures to pictures', async () => {
    await expect(createAsset(MEDIA[0]![2], meta)).rejects.toThrow(/unsupported file type/)
  })

  it('comes in through the one-time upload address', async () => {
    const { token } = createUploadTicket({ canvasId: 'c1', uploadedBy: 'Agent' })
    const answer = await fetch(`${origin}/u/${token}`, { method: 'PUT', body: new Uint8Array(MEDIA[0]![2]) })
    expect(await answer.json()).toMatchObject({
      ok: true,
      mime: 'model/gltf-binary',
      usage: expect.stringContaining('GLTFLoader'),
    })
  })
})

describe('a photo from an iPhone', () => {
  it('is kept as a WebP every browser shows', async () => {
    const asset = await createUpload(PHOTO, meta, uploadCap({}))
    expect(asset).toMatchObject({ ext: 'webp', mime: 'image/webp' })
    const picture = sharp(objects.get(`${asset.id}.webp`)!)
    expect(await picture.metadata()).toMatchObject({ format: 'webp', width: 64, height: 48 })
    const { data, info } = await picture.raw().toBuffer({ resolveWithObject: true })
    const at = (x: number) => [...data.subarray((20 * info.width + x) * info.channels).subarray(0, 3)]
    const [red, green] = [at(10), at(54)]
    expect(red[0]).toBeGreaterThan(red[1]! + 100)
    expect(green[1]).toBeGreaterThan(green[0]! + 100)
  })

  it('says so when it is cut short, and still reads the next one', async () => {
    const cut = createUpload(PHOTO.subarray(0, 200), meta, uploadCap({}))
    const whole = createUpload(PHOTO, meta, uploadCap({}))
    await expect(cut).rejects.toThrow('could not be read')
    expect((await whole).ext).toBe('webp')
  })
})

describe('the size limit', () => {
  it('is the one the server is set to', async () => {
    stubEnv('UPLOAD_MAX_MB', '1')
    expect(uploadLimits()).toBe('max 1 MB')
    const big = Buffer.concat([MEDIA[0]![2], Buffer.alloc(1024 * 1024)])
    await expect(createUpload(big, meta, uploadCap({}))).rejects.toThrow('the limit is 1 MB')
    unstubAllEnvs()
    expect((await createUpload(big, meta, uploadCap({}))).size).toBe(big.length)
  })
})

describe('a file asked for in pieces', () => {
  const film = Buffer.concat([box('isom', 'mp42'), Buffer.from('0123456789')])
  const ask = async (range: string) => {
    const { id } = await createUpload(film, meta, uploadCap({}))
    return fetch(`${origin}/a/${id}.mp4`, { headers: { range } })
  }

  it('answers with the piece', async () => {
    const piece = await ask(`bytes=${film.length - 10}-${film.length - 7}`)
    expect(piece.status).toBe(206)
    expect(piece.headers.get('content-range')).toBe(`bytes ${film.length - 10}-${film.length - 7}/${film.length}`)
    expect(piece.headers.get('content-type')).toContain('video/mp4')
    expect(await piece.text()).toBe('0123')
    expect(await (await ask('bytes=-3')).text()).toBe('789')
    expect((await ask('bytes=0-')).headers.get('content-length')).toBe(String(film.length))
  })

  it('refuses a piece past the end, and sends the whole for one it does not read', async () => {
    const past = await ask(`bytes=${film.length}-`)
    expect(past.status).toBe(416)
    expect(past.headers.get('content-range')).toBe(`bytes */${film.length}`)
    expect((await ask('bytes=0-1,4-5')).status).toBe(200)
  })
})

it('lets a design read a library background, as a texture needs', async () => {
  objects.set('bg/dawn.webp', Buffer.from('RIFF'))
  const answer = await fetch(`${origin}/bg/dawn.webp`)
  expect(answer.status).toBe(200)
  expect(answer.headers.get('access-control-allow-origin')).toBe('*')
})
