import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Frame } from '../../shared/types'
import { iframeBleed } from '../lib/frameBleed'
import { frameScenes, onSceneChange, restFrameScenes, setFrameSeen } from '../lib/frameBridge'
import { FIRST_LOOK_MS, LIVE_SCENES, LIVE_SCENES_TOUCH, planScenes, scenesWaitForTap } from '../lib/liveScenes'
import { useCamera } from '../lib/camera'
import { FRAME_DOCUMENTS_TAKE_ZOOM_AS_DENSITY, layoutZoomFor, MAX_ZOOM } from '../lib/layoutZoom'
import { useStore } from '../lib/store'
import { isFrameVisible, type PinnedStates } from '../lib/viewportCulling'
import { releaseFrameDensity, setFrameDensity } from '../lib/visibleFrameZoom'

/*
 * Frames off screen are parked: their iframe moves out of the world, which the camera moves, into a holder of
 * its own in the park, which stays still, and moves back when the frame reaches the stage.
 *
 * Every frame is an iframe run outside the editor's process. Each camera step moves every iframe in the world, and
 * the browser tells each one where it now sits, through its own main thread, which also carries the input: on a
 * canvas of hundreds of frames those messages are what makes a pan or a zoom lag. A parked iframe does not move, so
 * it is told nothing. It keeps its document, size and layout (`moveBefore` moves it without reloading it): its
 * scripts run, what the editor measures in it answers as before, and it shows again as it was.
 *
 * A frame's title or handles may still be visible when its document is just outside the stage. Leave the
 * box in the world until it is a stage away, then switch it off to avoid restyling and hit-testing it.
 *
 * Where `moveBefore` is missing, nothing is parked.
 *
 * Keep the park transparent and clipped to one pixel inside the viewport. Putting it off screen lets Chrome
 * discard the contents of the sandboxed iframes. Moving them back while still far outside the viewport does
 * the same thing, so wait until the document itself reaches the stage.
 */

type Camera = { x: number; y: number; zoom: number }
type Size = { width: number; height: number }

const CAN_PARK = typeof Element !== 'undefined' && 'moveBefore' in Element.prototype

type ParkedFrame = { iframe: HTMLIFrameElement; box: HTMLElement | null }
const parked = new WeakMap<HTMLElement, ParkedFrame>()

function parkFrame(home: HTMLElement, iframe: HTMLIFrameElement, into: HTMLElement): ParkedFrame {
  const holder = document.createElement('div')
  holder.className = 'absolute left-0 top-0'
  into.append(holder)
  releaseFrameDensity(iframe, 'parked')
  holder.moveBefore(iframe, null)
  const entry = { iframe, box: home.closest<HTMLElement>('[data-frame-box]') }
  parked.set(home, entry)
  return entry
}

function readPinnedStates(): PinnedStates {
  const { selectedIds, streams, presences } = useStore.getState()
  const selected = selectedIds.length > 0 ? new Set(selectedIds) : undefined
  const streamIds = Object.keys(streams)
  const streaming = streamIds.length > 0 ? new Set(streamIds) : undefined
  let editing: Set<string> | undefined
  for (const presence of Object.values(presences)) {
    if (!presence.activeFrameId) continue
    if (!editing) editing = new Set()
    editing.add(presence.activeFrameId)
  }
  return { selected, streaming, editing }
}

function setBoxCulling(box: HTMLElement | null, frame: Pick<Frame, 'width' | 'height'>, culled: boolean): void {
  if (!box) return
  if (culled) {
    const intrinsic = `${frame.width}px ${frame.height}px`
    if (box.style.getPropertyValue('content-visibility') !== 'auto') {
      box.style.setProperty('content-visibility', 'auto')
    }
    if (box.style.getPropertyValue('contain-intrinsic-size') !== intrinsic) {
      box.style.setProperty('contain-intrinsic-size', intrinsic)
    }
    if (box.getAttribute('data-offscreen') !== 'true') {
      box.setAttribute('data-offscreen', 'true')
    }
  } else {
    if (box.style.getPropertyValue('content-visibility') !== '') {
      box.style.removeProperty('content-visibility')
    }
    if (box.style.getPropertyValue('contain-intrinsic-size') !== '') {
      box.style.removeProperty('contain-intrinsic-size')
    }
    if (box.hasAttribute('data-offscreen')) {
      box.removeAttribute('data-offscreen')
    }
  }
}

/**
 * Put a parked frame's iframe back in its home, and drop its holder. FrameView calls it when it unmounts, before React
 * removes the frame's box: the iframe then goes with the box. A remount that follows at once (React's StrictMode
 * replays every effect in development) finds it at home, alive, and the next pass parks it again.
 */
export function unpark(home: HTMLElement | null): void {
  const entry = home && parked.get(home)
  if (!home || !entry) return
  parked.delete(home)
  const { iframe, box } = entry
  const holder = iframe.parentElement
  box?.style.removeProperty('display')
  if (home.isConnected) home.moveBefore(iframe, null)
  holder?.remove()
}

/** A frame got a new iframe (a fresh document): it takes the old one's place, parked where that one was. */
let onFreshFrame = () => {}
export function frameRemounted(): void {
  onFreshFrame()
}

/**
 * Whether `frame` lies more than `reach` stages away from the stage (0: off it), at camera `vp` on a stage of
 * `stage` px. `bleed`: how far past its box the frame paints, in design px (a standalone shape's strokes).
 */
export function farOffscreen(
  frame: Pick<Frame, 'x' | 'y' | 'width' | 'height' | 'rotation'>,
  vp: Camera,
  stage: Size,
  bleed = 0,
  reach = 1,
): boolean {
  /* a turned frame covers its turned box's bounds, about the same centre */
  const turn = ((frame.rotation ?? 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(turn))
  const sin = Math.abs(Math.sin(turn))
  const width = frame.width + 2 * bleed
  const height = frame.height + 2 * bleed
  const halfW = ((width * cos + height * sin) / 2) * vp.zoom
  const halfH = ((width * sin + height * cos) / 2) * vp.zoom
  const cx = vp.x + (frame.x + frame.width / 2) * vp.zoom
  const cy = vp.y + (frame.y + frame.height / 2) * vp.zoom
  return (
    cx + halfW < -reach * stage.width ||
    cx - halfW > (1 + reach) * stage.width ||
    cy + halfH < -reach * stage.height ||
    cy - halfH > (1 + reach) * stage.height
  )
}

/**
 * Park the iframes of frames off the stage `stageRef` in `parkRef`, and bring them back to their home
 * (FrameView's `data-frame-home`, in the world `worldRef`) when they reach the stage. Runs on every camera step, outside
 * React. Returns what the world's frame list calls with the page's frames whenever it drew them: after React put a
 * new frame's box in, before the browser lays it out, so a far frame is parked before it is ever placed.
 */
export function useParkedFrames(
  stageRef: RefObject<HTMLElement | null>,
  worldRef: RefObject<HTMLElement | null>,
  parkRef: RefObject<HTMLElement | null>,
  onVisibilityChange: () => void,
): (frames: readonly Frame[]) => void {
  const update = useRef(() => {})
  const drawn = useRef<readonly Frame[]>([])
  useLayoutEffect(() => {
    const stage = stageRef.current
    const world = worldRef.current
    const park = parkRef.current
    if (!stage || !world || !park) return
    const placed = new WeakSet<HTMLIFrameElement>()
    /* out of reach of Tab and of screen readers: a parked frame is nowhere to be seen (React 18 does not know the
       attribute) */
    park.inert = true
    let size: Size = { width: stage.clientWidth, height: stage.clientHeight }
    let byId = new Map<string, Frame>()
    let indexed: readonly Frame[] | undefined
    update.current = () => {
      const framesChanged = drawn.current !== indexed
      if (framesChanged) {
        indexed = drawn.current
        byId = new Map(indexed.map((f) => [f.id, f]))
      }
      const vp = useCamera.getState().viewport
      const pins = readPinnedStates()
      for (const home of world.querySelectorAll<HTMLElement>('[data-frame-home]')) {
        const frame = byId.get(home.dataset.frameHome ?? '')
        const away = parked.get(home)
        const iframe = away?.iframe ?? home.querySelector('iframe')
        if (!frame || !iframe) continue
        const first = framesChanged && FRAME_DOCUMENTS_TAKE_ZOOM_AS_DENSITY && !placed.has(iframe)
        if (first) placed.add(iframe)
        const bleed = iframeBleed(iframe)
        const box = away?.box ?? home.closest<HTMLElement>('[data-frame-box]')
        const culled = !isFrameVisible(frame, vp, size, { bleed, pins })
        setBoxCulling(box, frame, culled)
        const offStage = farOffscreen(frame, vp, size, bleed, 0)
        setFrameSeen(iframe.contentWindow, !offStage)
        if (!CAN_PARK && !first) continue
        const far = farOffscreen(frame, vp, size, bleed)
        if (far || offStage) {
          if (!CAN_PARK) continue
          const entry = away ?? parkFrame(home, iframe, park)
          const display = far ? 'none' : ''
          if (entry.box && entry.box.style.display !== display) entry.box.style.display = display
        } else if (first && vp.zoom > 1) {
          // A new document has no previous pixels to preserve. Start it sharp
          // so a delayed stage capture cannot swallow the next drawing press.
          setFrameDensity(iframe, layoutZoomFor(vp.zoom, MAX_ZOOM))
        } else if (away) unpark(home)
        else releaseFrameDensity(iframe, vp.zoom)
      }
    }
    update.current()
    onFreshFrame = () => update.current()
    /* the 3D scenes past what the browser can keep live (liveScenes.ts), once the camera rests */
    const tap = scenesWaitForTap()
    const budget = tap ? LIVE_SCENES_TOUCH : LIVE_SCENES
    /* when each frame's scenes were first in sight */
    const firstSeen = new Map<string, number>()
    let nextLook = 0
    const balanceScenes = () => {
      const { viewport: vp } = useCamera.getState()
      const { selectedIds } = useStore.getState()
      const now = Date.now()
      let waiting = false
      const plan = planScenes(
        frameScenes().flatMap((scene) => {
          const frame = byId.get(scene.frameId)
          if (!frame) return []
          const dx = vp.x + (frame.x + frame.width / 2) * vp.zoom - size.width / 2
          const dy = vp.y + (frame.y + frame.height / 2) * vp.zoom - size.height / 2
          const seen = !farOffscreen(frame, vp, size, 0, 0)
          const since = firstSeen.get(frame.id) ?? now
          if (seen) firstSeen.set(frame.id, since)
          const settled = now - since >= FIRST_LOOK_MS
          if (seen && !settled) waiting = true
          return [{ ...scene, selected: selectedIds.includes(frame.id), settled, seen, distance: Math.hypot(dx, dy) }]
        }),
        budget,
        tap,
      )
      for (const id of plan.rest) restFrameScenes(id, true)
      for (const id of plan.wake) restFrameScenes(id, false)
      window.clearTimeout(nextLook)
      if (tap && waiting) nextLook = window.setTimeout(balanceScenes, FIRST_LOOK_MS)
    }
    let balance = 0
    const balanceSoon = () => {
      window.clearTimeout(balance)
      balance = window.setTimeout(balanceScenes, 300)
    }
    const unsubScenes = onSceneChange(balanceSoon)
    const unsub = useCamera.subscribe(({ viewport }, prev) => {
      update.current()
      balanceSoon()
      if (CAN_PARK) return
      // Older Chromium can still drop the high density on a deep zoom out.
      if (viewport.zoom >= prev.viewport.zoom) return
      for (const frame of world.querySelectorAll<HTMLIFrameElement>('[data-frame-home] > iframe')) {
        releaseFrameDensity(frame, viewport.zoom)
      }
    })
    const unsubStore = useStore.subscribe((state, prev) => {
      if (
        state.selectedIds !== prev.selectedIds ||
        state.streams !== prev.streams ||
        state.presences !== prev.presences
      ) {
        update.current()
      }
      if (state.selectedIds !== prev.selectedIds) balanceSoon()
    })
    const resize = new ResizeObserver(() => {
      size = { width: stage.clientWidth, height: stage.clientHeight }
      update.current()
    })
    resize.observe(stage)
    return () => {
      unsub()
      unsubStore()
      unsubScenes()
      window.clearTimeout(balance)
      window.clearTimeout(nextLook)
      resize.disconnect()
      update.current = () => {}
      onFreshFrame = () => {}
    }
  }, [stageRef, worldRef, parkRef])
  return useCallback(
    (frames: readonly Frame[]) => {
      drawn.current = frames
      update.current()
      // A frame can enter the viewport without a camera move.
      onVisibilityChange()
    },
    [onVisibilityChange],
  )
}
