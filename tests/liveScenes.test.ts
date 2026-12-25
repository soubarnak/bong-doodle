import { describe, expect, it } from 'vitest'
import { planScenes } from '../src/lib/liveScenes'

const scene = (frameId: string, over: Partial<Parameters<typeof planScenes>[0][number]> = {}) => ({
  frameId,
  scenes: 1,
  rested: false,
  selected: false,
  settled: true,
  seen: true,
  distance: 0,
  ...over,
})

describe('planScenes', () => {
  it('leaves everything live within the budget', () => {
    expect(planScenes([scene('a'), scene('b', { seen: false })], 2)).toEqual({ rest: [], wake: [] })
  })

  it('rests the frames nobody can see first, the farthest before the nearer', () => {
    const frames = [
      scene('far', { seen: false, distance: 900 }),
      scene('near', { seen: false, distance: 500 }),
      scene('here', { distance: 10 }),
    ]
    expect(planScenes(frames, 2)).toEqual({ rest: ['far'], wake: [] })
    expect(planScenes(frames, 1).rest).toEqual(expect.arrayContaining(['far', 'near']))
  })

  it('wakes a rested frame that is selected and rests another for it', () => {
    const plan = planScenes([scene('live', { distance: 5 }), scene('still', { rested: true, selected: true })], 1)
    expect(plan).toEqual({ rest: ['live'], wake: ['still'] })
  })

  it('does not trade one frame in sight for another as the camera moves', () => {
    const frames = [scene('live', { distance: 300 }), scene('still', { rested: true, distance: 1 })]
    expect(planScenes(frames, 1)).toEqual({ rest: [], wake: [] })
  })

  it('leaves a rested frame out of sight at rest though there is room', () => {
    expect(planScenes([scene('still', { rested: true, seen: false })], 4)).toEqual({ rest: [], wake: [] })
  })

  it('plays only the tapped frame on a touch device, once each has had its first look', () => {
    const frames = [
      scene('loading', { settled: false }),
      scene('settled'),
      scene('still', { rested: true }),
      scene('tapped', { rested: true, selected: true }),
    ]
    expect(planScenes(frames, 5, true)).toEqual({ rest: ['settled'], wake: ['tapped'] })
    expect(planScenes(frames, 5)).toEqual({ rest: [], wake: ['tapped', 'still'] })
  })

  it('counts every scene of a frame', () => {
    expect(planScenes([scene('one'), scene('three', { scenes: 3, distance: 10 })], 3).rest).toEqual(['three'])
  })
})
