/* The design's animations held still while the canvas zooms (doodle:hold). A
   frame whose animations run draws itself again on every step of a zoom, at
   the canvas's pixel density; held, it is drawn once per step like a still
   page, and it goes on from where it stopped once the zoom rests.

   Held: every animation the browser runs for the document (CSS animations
   and transitions, and the design's own Web Animations) at speed 0, and the
   clock of every SVG's own animations (<animate>) paused. Speed rather than
   pause(): once a script pauses or plays a CSS animation, the browser stops
   following the design's animation-play-state for it, so a ticker that
   pauses on hover would stop pausing. The design's scripts run on: a loop
   held back would jump ahead by the time it missed, as most draw from the
   clock. An animation that starts while held runs.

   Only a frame that animates is told to hold: a message wakes a frame, and
   on a canvas of hundreds the messages alone made a zoom lag. So the runtime
   says once that its document animates (doodle:animates), on the browser's own
   event when a CSS animation or an SVG <animate> starts. A frame whose only
   animations are a script's Web Animations goes unheld.

   A video or a sound counts too, though only while its frame is out of sight: one plays on evenly under a zoom, and
   stopping it there would be seen. */

import { postToEditor } from './channel'
import { setSlow } from './drawing'

interface Held {
  animations: { animation: Animation; rate: number }[]
  svgs: SVGSVGElement[]
}

let held: Held | null = null
let told = false
/* why the animations are held: either is enough */
let zooming = false
let unseen = false
/* the videos and sounds stopped while the frame is out of sight. One the design starts again meanwhile plays on. */
const silenced = new Set<HTMLMediaElement>()

function tellAnimates(): void {
  if (told) return
  told = true
  postToEditor({ type: 'doodle:animates' })
}

export function installHold(): void {
  window.addEventListener('animationstart', tellAnimates, true)
  /* an SVG <animate>'s start, which does not bubble */
  window.addEventListener('beginEvent', tellAnimates, true)
  /* nor does a video's or a sound's */
  window.addEventListener('play', started, true)
}

function started(event: Event): void {
  tellAnimates()
  if (unseen && event.target instanceof HTMLMediaElement) silence(event.target)
}

function silence(media: HTMLMediaElement): void {
  if (media.paused || media.ended || silenced.has(media)) return
  silenced.add(media)
  media.pause()
}

/** the canvas zooms */
export function setHeld(on: boolean): void {
  if (on === zooming) return
  zooming = on
  hold()
}

/** The frame went out of sight, or came back: its loops stop and its scripts draw slowly (drawing.ts). An
 *  animation that ends is left to end, or a picture of the frame would show it half way. */
export function setUnseen(on: boolean): void {
  if (on === unseen) return
  unseen = on
  setSlow(on)
  hold()
  if (on) {
    for (const media of document.querySelectorAll<HTMLMediaElement>('video, audio')) silence(media)
    return
  }
  /* one taken out of the page meanwhile stays quiet; a browser that refuses the start has its own reason */
  for (const media of silenced) if (media.isConnected) media.play().catch(() => undefined)
  silenced.clear()
}

function hold(): void {
  release()
  if (zooming || unseen) {
    const animations = document
      .getAnimations()
      .filter((animation) => animation.playState === 'running' && animation.playbackRate !== 0)
      .filter((animation) => zooming || animation.effect?.getComputedTiming().endTime === Infinity)
      .map((animation) => ({ animation, rate: animation.playbackRate }))
    for (const { animation } of animations) animation.playbackRate = 0
    /* an SVG's animations run on its outermost <svg>'s clock */
    const svgs = [...document.querySelectorAll('svg')].filter(
      (svg) => !svg.parentElement?.closest('svg') && !svg.animationsPaused(),
    )
    for (const svg of svgs) svg.pauseAnimations()
    held = { animations, svgs }
  }
}

function release(): void {
  if (!held) return
  const { animations, svgs } = held
  held = null
  /* a speed the design set meanwhile is its own */
  for (const { animation, rate } of animations) if (animation.playbackRate === 0) animation.playbackRate = rate
  for (const svg of svgs) svg.unpauseAnimations()
}
