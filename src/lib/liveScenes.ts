/**
 * Which 3D scenes stay live. A browser keeps about sixteen WebGL contexts for a page and drops the oldest
 * for the next one, which left scenes blank on a canvas with many. The scenes past the budget show their
 * last picture instead, and start again when they are wanted.
 */

/* below the browsers' own limits (sixteen, eight on phones), so one a design makes and forgets fits too */
export const LIVE_SCENES = 12
export const LIVE_SCENES_TOUCH = 5

export interface SceneFrame {
  frameId: string
  /** the WebGL contexts it holds, or would hold again */
  scenes: number
  rested: boolean
  selected: boolean
  seen: boolean
  /** from the middle of the stage, in screen px */
  distance: number
}

/** The frames to rest and to wake so that at most `budget` scenes are live: the selected ones first, then the
 *  live ones in sight, nearest the middle first, then the rested ones there. One out of sight is never woken. */
export function planScenes(frames: readonly SceneFrame[], budget: number): { rest: string[]; wake: string[] } {
  const rank = (f: SceneFrame) => (f.selected ? 0 : !f.seen ? 3 : f.rested ? 2 : 1)
  const wanted = [...frames].sort((a, b) => rank(a) - rank(b) || a.distance - b.distance)
  const rest: string[] = []
  const wake: string[] = []
  let live = 0
  for (const frame of wanted) {
    if (frame.rested && !frame.seen) continue
    /* a frame with more scenes than the budget still shows when it is the only one */
    const fits = live === 0 || live + frame.scenes <= budget
    if (fits) live += frame.scenes
    if (fits && frame.rested) wake.push(frame.frameId)
    else if (!fits && !frame.rested) rest.push(frame.frameId)
  }
  return { rest, wake }
}
