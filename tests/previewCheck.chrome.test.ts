import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { db } from '../server/db/index.ts'
import * as t from '../server/db/schema.ts'
import { previewShowsUploads } from '../server/previewCheck.ts'
import { findBrowserPath } from '../server/screenshot.ts'
import { stubEnv, unstubAllEnvs } from './envStub.ts'

const objects = vi.hoisted(() => new Map<string, Buffer>())
vi.mock('../server/db/index.ts', async () => {
  const { migratedPglite } = await import('./support/pgliteSnapshot.ts')
  const { drizzle } = await import('drizzle-orm/pglite')
  const schema = await import('../server/db/schema.ts')
  return { db: drizzle(await migratedPglite(), { schema }) }
})
vi.mock('../server/storage.ts', () => ({
  storageMode: 'disk',
  putObject: async (key: string, buf: Buffer) => void objects.set(key, buf),
  getObject: async (key: string) => objects.get(key) ?? null,
}))

beforeAll(() => stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:9'))
afterAll(() => unstubAllEnvs())

const upload = (id: string, createdAt: number, size: number) =>
  db.insert(t.assets).values({ id, mime: 'image/png', ext: 'png', size, createdAt, uploadedBy: 'alice' })

describe.skipIf(!findBrowserPath())('the check of previews after a start', () => {
  it('tells whether the newest uploaded picture shows, and nothing before the first upload', async () => {
    expect(await previewShowsUploads()).toBeNull()
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#c00' } })
      .png()
      .toBuffer()
    objects.set('kept.png', png)
    await upload('kept', 1, png.length)
    expect(await previewShowsUploads()).toBe(true)
    await upload('lost', 2, 10)
    expect(await previewShowsUploads()).toBe(false)
  }, 60_000)
})
