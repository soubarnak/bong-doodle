import { describe, expect, it } from 'vitest'
import { renderVideo } from '../server/frameVideo.ts'
import { findBrowserPath, openIsolatedPage } from '../server/screenshot.ts'
import { store } from '../server/store.ts'
import type { Frame } from '../shared/types.ts'

store.init([{ id: 'film-canvas', name: 'Film', createdAt: 0, updatedAt: 0, frames: [] }])

const frame = (html: string, width = 200, height = 100): Frame => ({
  id: 'film',
  canvasId: 'film-canvas',
  name: 'Film',
  html,
  x: 0,
  y: 0,
  width,
  height,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: 'alice',
})

/** What a player shows at each moment: the red of the pixels asked for, and the video's own length and size. */
async function play(body: Buffer, mime: string, moments: number[], points: [number, number][]) {
  const { page, close } = await openIsolatedPage()
  try {
    return await page.evaluate(
      async (url, at, spots) => {
        const video = document.createElement('video')
        const canvas = document.createElement('canvas')
        await new Promise((resolve, reject) => {
          video.addEventListener('loadeddata', resolve)
          video.addEventListener('error', () => reject(new Error(video.error?.message)))
          video.src = url
        })
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const context = canvas.getContext('2d')!
        const reds: number[][] = []
        for (const moment of at) {
          await new Promise((resolve) => {
            video.addEventListener('seeked', resolve, { once: true })
            video.currentTime = moment
          })
          context.drawImage(video, 0, 0)
          reds.push(spots.map(([x, y]) => context.getImageData(x, y, 1, 1).data[0]!))
        }
        return { reds, seconds: video.duration, width: video.videoWidth, height: video.videoHeight }
      },
      `data:${mime};base64,${body.toString('base64')}`,
      moments,
      points,
    )
  } finally {
    await close()
  }
}

/* three red bars on black that each pass x=100 after half a second: one moved by CSS, one by animation frames and
   the clock, one by a timer */
const BARS = `<!doctype html><style>
body{margin:0;background:#000;height:100px;overflow:hidden}
i{position:absolute;left:0;height:20px;background:#f00}
#css{top:0;width:200px;transform-origin:0 0;animation:grow 1s linear both}
#clock{top:30px;width:0}
#timer{top:60px;width:0}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
</style><i id="css"></i><i id="clock"></i><i id="timer"></i><script>
let from
const clock = document.getElementById('clock')
const timer = document.getElementById('timer')
requestAnimationFrame(function draw() {
  if (document.documentElement.dataset.filming) {
    from ??= performance.now()
    clock.style.width = (performance.now() - from) / 5 + 'px'
  }
  requestAnimationFrame(draw)
})
let ticks = 0
setInterval(() => {
  if (document.documentElement.dataset.filming) timer.style.width = ++ticks * 20 + 'px'
}, 100)
document.documentElement.dataset.filming = '1'
</script>`

describe.skipIf(!findBrowserPath())('a video of a frame', () => {
  it.each(['mp4', 'webm'] as const)(
    'films CSS, scripts and timers at the pace they play at, as %s',
    async (format) => {
      const seen: number[] = []
      const video = await renderVideo(frame(BARS), { format, seconds: 1, rate: 24, scale: 1 }, (done) =>
        seen.push(done),
      )
      expect(seen).toHaveLength(24)
      expect(seen.at(-1)).toBe(1)
      const played = await play(
        video.body,
        video.mime,
        [0.1, 0.9],
        [
          [100, 10],
          [100, 40],
          [100, 70],
        ],
      )
      expect(played).toMatchObject({ width: 200, height: 100 })
      expect(played.seconds).toBeCloseTo(1, 1)
      expect(played.reds[0]![0]).toBeLessThan(60)
      for (const red of played.reds[1]!) expect(red).toBeGreaterThan(180)
    },
    90_000,
  )
})
