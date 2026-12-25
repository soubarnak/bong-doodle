import { describe, expect, it } from 'vitest'
import type { Gradient } from '../src/components/fill/gradient'
import { angleAt, centreAt, lineEnd, positionAt, stopPoint } from '../src/components/fill/gradientLine'

const size = { width: 200, height: 100 }
const gradient = (patch: Partial<Gradient>): Gradient => ({
  type: 'linear',
  angle: 90,
  x: 50,
  y: 50,
  circle: true,
  stops: [],
  ...patch,
})
const near = (point: { x: number; y: number }, x: number, y: number) => {
  expect(point.x).toBeCloseTo(x)
  expect(point.y).toBeCloseTo(y)
}

describe('a gradient’s line on its layer', () => {
  it('runs across the box at the gradient’s angle, as long as CSS draws it', () => {
    near(stopPoint(gradient({}), size, 0), 0, 50)
    near(stopPoint(gradient({}), size, 25), 50, 50)
    near(stopPoint(gradient({ angle: 180 }), size, 100), 100, 100)
    // 45deg on a 200 × 100 box: the line is |200·sin45| + |100·cos45| long
    near(lineEnd(gradient({ angle: 45 }), size), 175, -25)
  })

  it('runs from a radial gradient’s centre to its farthest corner', () => {
    near(stopPoint(gradient({ type: 'radial', x: 25, y: 75 }), size, 0), 50, 75)
    near(lineEnd(gradient({ type: 'radial', x: 25, y: 75 }), size), 200, 0)
  })

  it('reads a dragged stop back as the position it is drawn at', () => {
    for (const g of [
      gradient({ angle: 30 }),
      gradient({ type: 'radial', x: 10, y: 80 }),
      gradient({ type: 'conic', angle: 300 }),
    ])
      for (const position of [0, 13, 50, 88, 100])
        expect(positionAt(g, size, stopPoint(g, size, position), position)).toBe(position)
    expect(positionAt(gradient({}), size, { x: 900, y: 0 })).toBe(100)
    expect(positionAt(gradient({}), size, { x: -900, y: 0 })).toBe(0)
  })

  it('turns towards the pointer, in steps of 15 with Shift, and keeps the centre on the layer', () => {
    expect(angleAt(gradient({}), size, { x: 100, y: 0 }, false)).toBe(0)
    expect(angleAt(gradient({}), size, { x: 150, y: 100 }, false)).toBe(135)
    expect(angleAt(gradient({}), size, { x: 0, y: 40 }, true)).toBe(270)
    expect(centreAt(size, { x: 50, y: 300 })).toEqual({ x: 25, y: 100 })
  })
})
