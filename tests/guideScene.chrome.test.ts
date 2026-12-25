import fs from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { SCENE_STARTER } from '../server/guideScene.ts'
import { problemsIn } from '../server/renderProblems.ts'
import { findBrowserPath, renderFrame } from '../server/screenshot.ts'
import { store } from '../server/store.ts'

/* the starter's own addresses, answered from the installed package: the test needs no network */
const CDN = 'https://cdn.jsdelivr.net/npm/three@'
const { version } = JSON.parse(fs.readFileSync('node_modules/three/package.json', 'utf8')) as { version: string }
vi.mock('../server/storedFiles.ts', () => ({
  storedFile: (url: URL) => {
    const at = `${CDN}${version}/`
    if (!url.href.startsWith(at)) return undefined
    return Promise.resolve({
      body: fs.readFileSync(`node_modules/three/${url.href.slice(at.length)}`),
      mime: 'text/javascript',
    })
  },
}))

store.init([{ id: 'scene-canvas', name: 'Scene', createdAt: 0, updatedAt: 0, frames: [] }])

describe.skipIf(!findBrowserPath())("the 3D guide's starter scene", () => {
  it('draws as it is written', async () => {
    const picture = await renderFrame({
      id: 'scene',
      canvasId: 'scene-canvas',
      name: 'Scene',
      html: SCENE_STARTER,
      x: 0,
      y: 0,
      width: 480,
      height: 320,
      createdAt: 0,
      updatedAt: 0,
      updatedBy: 'alice',
    })
    expect(problemsIn(picture)).toEqual([])
    const { channels } = await sharp(picture).stats()
    /* a lit blue knot on a near-black ground, not an even rectangle */
    expect(channels[2]!.max).toBeGreaterThan(150)
    expect(channels[2]!.stdev).toBeGreaterThan(20)
    expect(channels[2]!.mean).toBeGreaterThan(channels[0]!.mean)
  }, 60_000)
})
