import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Page } from 'puppeteer-core'
import type { Frame } from '../shared/types.ts'
import { videoSize, type VideoFormat, type VideoSettings } from '../shared/videoExport.ts'
import { clockAt, holdClock, installClock } from './frameClock.ts'
import { filmFrame } from './screenshot.ts'

/* a page needs a secure address to be given an encoder; nothing listens there, the page is answered from here */
const STUDIO = 'http://localhost/doodle-video'

let encoderSource: Promise<string> | undefined
const encoder = () =>
  (encoderSource ??= readFile(
    path.join(path.dirname(createRequire(import.meta.url).resolve('mediabunny')), 'mediabunny.min.cjs'),
    'utf8',
  ))

export interface FrameVideo {
  body: Buffer
  mime: string
  width: number
  height: number
  /** the codec inside: an MP4 is H.264 where this server's browser can make it, else VP9 */
  codec: string
}

/** A film of a frame: its page loaded once, then put at each picture's moment and photographed. */
export function renderVideo(
  frame: Frame,
  settings: VideoSettings,
  progress: (done: number) => void = () => {},
): Promise<FrameVideo> {
  const size = videoSize(frame, settings.scale)
  const pictures = Math.max(1, Math.round(settings.seconds * settings.rate))
  return filmFrame(frame, size.scale, pictures, installClock, async (page, shoot) => {
    const studio = await openStudio(page)
    try {
      const codec = await studio.evaluate(startEncoding, settings.format, size.width, size.height, settings.rate)
      if (!codec) throw new Error('This server’s browser cannot make videos.')
      /* a page behind another is not drawn */
      await page.bringToFront()
      await page.evaluate(holdClock)
      for (let index = 0; index < pictures; index++) {
        await page.evaluate(clockAt, (index * 1000) / settings.rate)
        const picture = await shoot({ width: size.width / size.scale, height: size.height / size.scale })
        await studio.evaluate(addPicture, picture, index / settings.rate, 1 / settings.rate)
        progress((index + 1) / pictures)
      }
      const body = Buffer.from(await studio.evaluate(finishEncoding), 'base64')
      return { body, mime: MIME[settings.format], width: size.width, height: size.height, codec }
    } finally {
      await studio.close().catch(() => {})
    }
  })
}

const MIME: Record<VideoFormat, string> = { mp4: 'video/mp4', webm: 'video/webm' }

/** A second page beside the frame's, out of reach of whatever the frame runs, where the pictures become a video. */
async function openStudio(beside: Page): Promise<Page> {
  const script = await encoder()
  const page = await beside.browserContext().newPage()
  await page.setRequestInterception(true)
  page.on('request', (request) => {
    const answer =
      request.url() === STUDIO
        ? request.respond({ contentType: 'text/html', body: '<!doctype html><canvas></canvas>' })
        : request.abort()
    void answer.catch(() => {})
  })
  await page.goto(STUDIO)
  await page.addScriptTag({ content: script })
  return page
}

/* ---- in the studio page ---- */

type Bunny = typeof import('mediabunny')
interface Studio {
  source: InstanceType<Bunny['CanvasSource']>
  output: InstanceType<Bunny['Output']>
  target: InstanceType<Bunny['BufferTarget']>
}
type StudioWindow = Window & typeof globalThis & { Mediabunny: Bunny; studio?: Studio }

async function startEncoding(format: string, width: number, height: number, rate: number): Promise<string | null> {
  const page = window as unknown as StudioWindow
  const bunny = page.Mediabunny
  const canvas = document.querySelector('canvas')!
  canvas.width = width
  canvas.height = height
  const quality = new bunny.Quality('very-high')
  for (const codec of format === 'mp4' ? (['avc', 'vp9'] as const) : (['vp9', 'vp8'] as const)) {
    if (!(await bunny.canEncodeVideo(codec, { width, height, frameRate: rate, quality }))) continue
    const target = new bunny.BufferTarget()
    const output = new bunny.Output({
      format: format === 'mp4' ? new bunny.Mp4OutputFormat({ fastStart: 'in-memory' }) : new bunny.WebMOutputFormat(),
      target,
    })
    const source = new bunny.CanvasSource(canvas, { codec, quality })
    output.addVideoTrack(source, { frameRate: rate })
    await output.start()
    page.studio = { source, output, target }
    return codec
  }
  return null
}

async function addPicture(base64: string, at: number, duration: number): Promise<void> {
  const { source } = (window as unknown as StudioWindow).studio!
  const canvas = document.querySelector('canvas')!
  const picture = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${base64}`)).blob())
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  await source.add(at, duration)
}

async function finishEncoding(): Promise<string> {
  const { output, target } = (window as unknown as StudioWindow).studio!
  await output.finalize()
  const reader = new FileReader()
  await new Promise((resolve, reject) => {
    reader.addEventListener('load', resolve, { once: true })
    reader.addEventListener('error', reject, { once: true })
    reader.readAsDataURL(new Blob([target.buffer!]))
  })
  return (reader.result as string).slice((reader.result as string).indexOf(',') + 1)
}
