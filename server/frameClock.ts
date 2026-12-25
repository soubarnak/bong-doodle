/**
 * The page's own time, for filming a frame one picture at a time. A picture takes longer to take than it is shown, so
 * the page is told the time of the picture being taken: its clocks, timers and animation frames follow it, and its
 * CSS animations, SVG animations and videos are put at that moment. Both functions run inside the page.
 */

interface FrameClock {
  /** stop following the real time; from here only `at` moves it */
  hold(): void
  at(ms: number): Promise<void>
}

type ClockWindow = Window & typeof globalThis & { __frameClock?: FrameClock }

export function installClock(): void {
  const page = window as ClockWindow
  if (page.__frameClock) return
  const RealDate = Date
  const realNow = performance.now.bind(performance)
  const realFrame = requestAnimationFrame.bind(page)
  const epoch = RealDate.now() - realNow()
  let now = realNow()
  let base = now
  let held = false
  let nextId = 1
  const timers = new Map<number, { due: number; every: number | null; run: () => void }>()
  let frames = new Map<number, FrameRequestCallback>()

  const guarded = (run: () => void) => {
    try {
      run()
    } catch (error) {
      reportError(error)
    }
  }
  const advance = (to: number) => {
    /* in the order they are due; a timer may set another that is due in the same step */
    for (let turns = 0; turns < 10_000; turns++) {
      let next: [number, { due: number; every: number | null; run: () => void }] | null = null
      for (const entry of timers) if (entry[1].due <= to && (!next || entry[1].due < next[1].due)) next = entry
      if (!next) break
      const [id, timer] = next
      now = Math.max(now, timer.due)
      if (timer.every === null) timers.delete(id)
      else timer.due += Math.max(1, timer.every)
      guarded(timer.run)
    }
    now = Math.max(now, to)
    const due = frames
    frames = new Map()
    for (const callback of due.values()) guarded(() => callback(now))
  }

  performance.now = () => now
  const Clock = function (this: unknown, ...args: unknown[]) {
    const values = args.length ? args : [epoch + now]
    return new.target ? Reflect.construct(RealDate, values, new.target) : new RealDate(epoch + now).toString()
  } as unknown as DateConstructor
  Object.setPrototypeOf(Clock, RealDate)
  Object.defineProperty(Clock, 'prototype', { value: RealDate.prototype })
  Clock.now = () => Math.floor(epoch + now)
  page.Date = Clock

  page.requestAnimationFrame = (callback) => {
    frames.set(nextId, callback)
    return nextId++
  }
  page.cancelAnimationFrame = (id) => void frames.delete(id)
  const later =
    (repeat: boolean) =>
    (handler: TimerHandler, delay?: number, ...args: unknown[]) => {
      const wait = Math.max(0, Number(delay) || 0)
      const run = typeof handler === 'function' ? () => void handler(...args) : () => {}
      timers.set(nextId, { due: now + wait, every: repeat ? wait : null, run })
      return nextId++
    }
  page.setTimeout = later(false) as typeof setTimeout
  page.setInterval = later(true) as typeof setInterval
  page.clearTimeout = page.clearInterval = (id) => void timers.delete(Number(id))

  /* while the page loads, its time is the real one */
  realFrame(function follow() {
    if (held) return
    advance(realNow())
    realFrame(follow)
  })

  const born = new Map<Animation, number>()
  page.__frameClock = {
    hold() {
      held = true
      base = now
    },
    async at(ms) {
      advance(base + ms)
      for (const animation of document.getAnimations()) {
        /* one a person's scrolling drives has no time of its own */
        if (animation.timeline !== document.timeline && animation.timeline !== null) continue
        if (!born.has(animation)) {
          born.set(animation, ms)
          animation.pause()
        }
        animation.currentTime = (ms - born.get(animation)!) * Math.abs(animation.playbackRate || 1)
      }
      for (const svg of document.querySelectorAll('svg')) {
        svg.pauseAnimations?.()
        svg.setCurrentTime?.(ms / 1000)
      }
      await Promise.all(
        [...document.querySelectorAll('video')].map(async (video) => {
          video.pause()
          if (!video.duration || !Number.isFinite(video.duration)) return
          const to = video.loop ? (ms / 1000) % video.duration : Math.min(ms / 1000, video.duration)
          const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
          video.currentTime = to
          /* a file that cannot be sought keeps the picture it has */
          await Promise.race([seeked, new Promise((resolve) => realFrame(() => realFrame(resolve)))])
        }),
      )
      /* what the page drew is on its way to the screen */
      await new Promise((resolve) => realFrame(resolve))
    },
  }
}

export function holdClock(): void {
  ;(window as ClockWindow).__frameClock?.hold()
}

export async function clockAt(ms: number): Promise<void> {
  await (window as ClockWindow).__frameClock?.at(ms)
}
