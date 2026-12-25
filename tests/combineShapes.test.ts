// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { combineOutlines, combineShapes, readShape, type CombineKind } from '../src/lib/combineShapes'
import { subpathsBounds, type Subpath } from '../src/lib/svgPath'
import { stubPaperContext } from './paperContext'

stubPaperContext()

const square = (x: number, y: number, size = 10): Subpath => ({
  closed: true,
  points: [
    { x, y },
    { x: x + size, y },
    { x: x + size, y: y + size },
    { x, y: y + size },
  ],
})
const outline = (...subpaths: Subpath[]) => ({ subpaths, evenOdd: false })

/* the shoelace area; a hole runs the other way round and takes its own off */
const area = (subpaths: Subpath[]) =>
  Math.abs(
    subpaths.reduce(
      (sum, { points }) =>
        sum +
        points.reduce(
          (a, p, i) => a + p.x * points[(i + 1) % points.length]!.y - points[(i + 1) % points.length]!.x * p.y,
          0,
        ) /
          2,
      0,
    ),
  )

function element(html: string): HTMLElement | SVGElement {
  const box = document.createElement('div')
  box.innerHTML = html
  return box.firstElementChild as HTMLElement
}
const box = { x: 20, y: 10, width: 40, height: 20 }

describe('combining outlines', () => {
  it.each<[CombineKind, number]>([
    ['union', 175],
    ['subtract', 75],
    ['intersect', 25],
    ['exclude', 150],
  ])('%s of two overlapping squares', async (kind, left) => {
    const made = await combineOutlines([outline(square(0, 0)), outline(square(5, 5))], kind)
    /* exclude leaves two corners that touch, not one with a hole */
    const pieces = kind === 'exclude' ? made.map((piece) => area([piece])) : [area(made)]
    expect(pieces.reduce((a, b) => a + b)).toBeCloseTo(left, 5)
  })

  it('cuts a hole, and leaves nothing where shapes do not touch', async () => {
    const ring = await combineOutlines([outline(square(0, 0, 30)), outline(square(10, 10))], 'subtract')
    expect(ring).toHaveLength(2)
    expect(area(ring)).toBeCloseTo(800, 5)
    expect(await combineOutlines([outline(square(0, 0)), outline(square(50, 50))], 'intersect')).toEqual([])
  })

  it('takes every shape in front out of the backmost', async () => {
    const made = await combineOutlines(
      [square(0, 0, 30), square(0, 0), square(20, 20)].map((s) => outline(s)),
      'subtract',
    )
    expect(area(made)).toBeCloseTo(700, 5)
  })
})

describe('reading a drawn shape', () => {
  it('reads a box with its corners, and a circle by percent', () => {
    const rect = readShape(element('<div style="background-color:#d9d9d9;opacity:0.5"></div>'), box)
    expect(rect).toMatchObject({ paint: { fill: '#d9d9d9', stroke: 'none' }, opacity: '0.5' })
    expect(subpathsBounds(rect!.subpaths)).toEqual(box)
    const round = readShape(element('<div style="background-color:red;border-radius:50%"></div>'), box)!
    expect(subpathsBounds(round.subpaths)).toEqual(box)
    expect(round.subpaths[0]!.points).toHaveLength(4)
  })

  it('draws a border as the stroke', () => {
    const el = element('<div style="background-color:red;border:3px solid blue"></div>')
    expect(readShape(el, box)!.paint).toEqual({ fill: 'red', stroke: 'blue', strokeWidth: 3 })
  })

  it('maps a path from its viewBox to where it shows', () => {
    const svg = (attrs: string) =>
      element(
        `<svg viewBox="0 0 10 10" ${attrs}><path d="M0 0H10V10H0Z" fill="var(--brand)" stroke="#000" stroke-width="2"/></svg>`,
      )
    expect(subpathsBounds(readShape(svg('preserveAspectRatio="none"'), box)!.subpaths)).toEqual(box)
    const fitted = readShape(svg(''), box)!
    expect(subpathsBounds(fitted.subpaths)).toEqual({ x: 30, y: 10, width: 20, height: 20 })
    expect(fitted.paint).toEqual({ fill: 'var(--brand)', stroke: '#000', strokeWidth: 4 })
  })

  it.each([
    ['text', '<p style="background-color:red">Hi</p>'],
    ['a box with something in it', '<div style="background-color:red"><i></i></div>'],
    ['a gradient', '<div style="background-color:red;background-image:linear-gradient(red,blue)"></div>'],
    ['a turned box', '<div style="background-color:red;rotate:20deg"></div>'],
    ['an empty box', '<div></div>'],
    ['a drawing of several shapes', '<svg><path d="M0 0H1V1Z"/><path d="M0 0H1V1Z"/></svg>'],
    ['a fill from the file', '<svg><path d="M0 0H1V1Z" fill="url(#g)"/></svg>'],
  ])('refuses %s', (_name, html) => {
    expect(readShape(element(html), box)).toBeNull()
  })
})

describe('the new shape', () => {
  const read = (color: string, at: Partial<typeof box>) =>
    readShape(element(`<div style="background-color:${color}"></div>`), { ...box, ...at })!

  it('fills its box and wears the front shape’s color, or the back one’s when cut', async () => {
    const shapes = [read('red', {}), read('blue', { x: 50 })]
    const union = (await combineShapes(shapes, 'union', 'Combined'))!
    expect(union.box).toEqual({ x: 20, y: 10, width: 70, height: 20 })
    expect(union.el.getAttribute('viewBox')).toBe('0 0 70 20')
    expect(union.el.querySelector('path')!.getAttribute('fill')).toBe('blue')
    const cut = (await combineShapes(shapes, 'subtract', 'Combined'))!
    expect(cut.box).toEqual({ x: 20, y: 10, width: 30, height: 20 })
    expect(cut.el.querySelector('path')!.getAttribute('fill')).toBe('red')
    expect(await combineShapes([shapes[0]!, read('blue', { x: 200 })], 'intersect', 'Combined')).toBeNull()
  })
})
