import { create } from 'zustand'

/** The frames whose 3D scenes show their last picture, because more are in sight than the browser can keep live
 *  (liveScenes.ts). Written by `restFrameScenes`, read by the frame's badge. */
export const useRestedFrames = create<{ ids: ReadonlySet<string> }>(() => ({ ids: new Set() }))

export function noteRested(frameId: string, rested: boolean): void {
  const { ids } = useRestedFrames.getState()
  if (ids.has(frameId) === rested) return
  const next = new Set(ids)
  if (rested) next.add(frameId)
  else next.delete(frameId)
  useRestedFrames.setState({ ids: next })
}
