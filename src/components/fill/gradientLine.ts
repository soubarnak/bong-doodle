import type { Gradient } from './gradient'

/** Where a gradient runs on the box it fills, in the box's own px: what the handles on the canvas are drawn
 *  from, and how a drag on one is read back into the gradient's angle, centre and stops. */
export interface Size {
  width: number
  height: number
}
interface Point {
  x: number
  y: number
}

const DEG = Math.PI / 180
/* 0deg points up and turns clockwise, as CSS counts */
const towards = (angle: number): Point => ({ x: Math.sin(angle * DEG), y: -Math.cos(angle * DEG) })
const bearing = (dx: number, dy: number) => Math.atan2(dx, -dy) / DEG

export function gradientCentre(g: Gradient, { width, height }: Size): Point {
  return g.type === 'linear' ? { x: width / 2, y: height / 2 } : { x: (g.x / 100) * width, y: (g.y / 100) * height }
}

/** The line a linear or radial gradient's stops lie on, from 0% to 100%. A radial one reaches the farthest
 *  corner at 100%, so its line runs there. */
function line(g: Gradient, size: Size): { from: Point; to: Point } {
  const centre = gradientCentre(g, size)
  if (g.type === 'radial') return { from: centre, to: { x: g.x > 50 ? 0 : size.width, y: g.y > 50 ? 0 : size.height } }
  const way = towards(g.angle)
  const half = (Math.abs(size.width * way.x) + Math.abs(size.height * way.y)) / 2
  return {
    from: { x: centre.x - way.x * half, y: centre.y - way.y * half },
    to: { x: centre.x + way.x * half, y: centre.y + way.y * half },
  }
}

const ringRadius = ({ width, height }: Size) => Math.min(width, height) * 0.3

/** Where the stop at `position`% is drawn. A conic gradient's stops go round its centre. */
export function stopPoint(g: Gradient, size: Size, position: number): Point {
  if (g.type === 'conic') {
    const centre = gradientCentre(g, size)
    const way = towards(g.angle + position * 3.6)
    const radius = ringRadius(size)
    return { x: centre.x + way.x * radius, y: centre.y + way.y * radius }
  }
  const { from, to } = line(g, size)
  return { x: from.x + ((to.x - from.x) * position) / 100, y: from.y + ((to.y - from.y) * position) / 100 }
}

/** The position a stop dragged to `point` takes, 0 to 100. Round a conic gradient 0 and 100 are one place, and
 *  a stop that `was` in the second half means 100. */
export function positionAt(g: Gradient, size: Size, point: Point, was = 0): number {
  if (g.type === 'conic') {
    const centre = gradientCentre(g, size)
    const turn = bearing(point.x - centre.x, point.y - centre.y) - g.angle
    const position = Math.round((((turn % 360) + 360) % 360) / 3.6)
    return position % 100 ? position : was > 50 ? 100 : 0
  }
  const { from, to } = line(g, size)
  const dx = to.x - from.x
  const dy = to.y - from.y
  const along = ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)
  return Math.min(100, Math.max(0, Math.round(along * 100)))
}

/** The end of the line drawn on the canvas: 100%, or for a conic gradient the edge of its ring where it starts. */
export function lineEnd(g: Gradient, size: Size): Point {
  return stopPoint(g, size, g.type === 'conic' ? 0 : 100)
}

/** The angle a turning handle dragged to `point` gives, in whole degrees or steps of 15. */
export function angleAt(g: Gradient, size: Size, point: Point, coarse: boolean): number {
  const centre = gradientCentre(g, size)
  const step = coarse ? 15 : 1
  return (Math.round(bearing(point.x - centre.x, point.y - centre.y) / step) * step + 360) % 360
}

export function centreAt({ width, height }: Size, point: Point): { x: number; y: number } {
  const percent = (value: number, of: number) => Math.min(100, Math.max(0, Math.round((100 * value) / (of || 1))))
  return { x: percent(point.x, width), y: percent(point.y, height) }
}
