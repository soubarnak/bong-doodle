import type { PathPoint, Point } from './drawing'
import type { Subpath } from './svgPath'

/** What the path editor's Cut, Join and Round do to a path. A point is addressed by its stroke and its place
 *  in it. Each answers null where it does not apply, which is also what hides its button. */

const replaced = <T>(list: T[], at: number, count: number, ...items: T[]): T[] => [
  ...list.slice(0, at),
  ...items,
  ...list.slice(at + count),
]

const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01

/** Open the path at a point: a closed shape becomes one line that starts and ends there, a line becomes two. */
export function cutPath(subpaths: Subpath[], at: number, index: number): Subpath[] | null {
  const stroke = subpaths[at]
  const point = stroke?.points[index]
  if (!stroke || !point) return null
  const { handleIn, ...start } = point
  const { handleOut, ...end } = point
  void handleIn
  void handleOut
  const { points } = stroke
  if (stroke.closed) {
    const opened = [start, ...points.slice(index + 1), ...points.slice(0, index), end]
    return replaced(subpaths, at, 1, { points: opened, closed: false })
  }
  if (index === 0 || index === points.length - 1) return null
  return replaced(
    subpaths,
    at,
    1,
    { points: [...points.slice(0, index), end], closed: false },
    { points: [start, ...points.slice(index + 1)], closed: false },
  )
}

const reversed = (points: PathPoint[]): PathPoint[] =>
  [...points].reverse().map(({ x, y, handle, handleIn, handleOut }) => ({
    x,
    y,
    ...(handle && { handle: { x: -handle.x, y: -handle.y } }),
    ...(handleOut && { handleIn: handleOut }),
    ...(handleIn && { handleOut: handleIn }),
  }))

/** Two ends that already lie on each other become one point. */
function chain(first: PathPoint[], second: PathPoint[]): PathPoint[] {
  const end = first.at(-1)!
  const start = second[0]!
  if (!near(end, start)) return [...first, ...second]
  const joined: PathPoint = { x: end.x, y: end.y }
  if (end.handleIn) joined.handleIn = end.handleIn
  if (start.handleOut) joined.handleOut = start.handleOut
  return [...first.slice(0, -1), joined, ...second.slice(1)]
}

/** Join an open end to the nearest other open end: its own line's far end closes the shape, another line's
 *  makes the two into one. */
export function joinPath(subpaths: Subpath[], at: number, index: number): Subpath[] | null {
  const stroke = subpaths[at]
  if (!stroke || stroke.closed || (index !== 0 && index !== stroke.points.length - 1)) return null
  const from = stroke.points[index]!
  const ends = subpaths.flatMap(({ closed, points }, s) =>
    closed
      ? []
      : [0, points.length - 1].map((i) => ({ s, i, away: Math.hypot(points[i]!.x - from.x, points[i]!.y - from.y) })),
  )
  const target = ends
    /* two points have nothing to close round */
    .filter(({ s, i }) => (s === at ? i !== index && stroke.points.length > 2 : true))
    .sort((a, b) => a.away - b.away)[0]
  if (!target) return null
  if (target.s === at) {
    const points = [...stroke.points]
    if (near(points[0]!, points.at(-1)!)) {
      const last = points.pop()!
      const { handleIn, ...first } = points[0]!
      void handleIn
      points[0] = { ...first, ...(last.handleIn && { handleIn: last.handleIn }) }
    }
    return replaced(subpaths, at, 1, { points, closed: true })
  }
  const other = subpaths[target.s]!
  const mine = index === 0 ? reversed(stroke.points) : stroke.points
  const theirs = target.i === 0 ? other.points : reversed(other.points)
  const joined: Subpath = { points: chain(mine, theirs), closed: false }
  return subpaths.map((subpath, s) => (s === at ? joined : subpath)).filter((_, s) => s !== target.s)
}

/** The sharp corner at a point becomes an arc of `radius`, or of the largest that leaves half of each side. */
export function roundCorner(subpaths: Subpath[], at: number, index: number, radius: number): Subpath[] | null {
  const stroke = subpaths[at]
  if (!stroke || radius <= 0) return null
  const { points, closed } = stroke
  const corner = points[index]
  const before = points[index - 1] ?? (closed ? points.at(-1) : undefined)
  const after = points[index + 1] ?? (closed ? points[0] : undefined)
  if (!corner || !before || !after || points.length < 3 || corner.handle || corner.handleIn || corner.handleOut)
    return null
  const straight = (from: PathPoint, to: PathPoint) => !from.handleOut && !to.handleIn && !from.handle && !to.handle
  /* only between two straight sides is the arc a true one */
  if (!straight(before, corner) || !straight(corner, after)) return null
  const side = (to: Point) => ({ x: to.x - corner.x, y: to.y - corner.y })
  const a = side(before)
  const b = side(after)
  const lengths = [Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)] as const
  if (!lengths[0] || !lengths[1]) return null
  const angle = Math.acos(Math.min(1, Math.max(-1, (a.x * b.x + a.y * b.y) / (lengths[0] * lengths[1]))))
  if (angle < 0.01 || angle > Math.PI - 0.01) return null
  const inset = Math.min(radius / Math.tan(angle / 2), lengths[0] / 2, lengths[1] / 2)
  /* a cubic's handles for an arc turning through 180° − angle, on the radius the inset gives */
  const handle = (4 / 3) * Math.tan((Math.PI - angle) / 4) * inset * Math.tan(angle / 2)
  const ease = ({ x, y }: Point, length: number, back: 'handleIn' | 'handleOut'): PathPoint => ({
    x: corner.x + (x / length) * inset,
    y: corner.y + (y / length) * inset,
    [back]: { x: (-x / length) * handle, y: (-y / length) * handle },
  })
  return replaced(subpaths, at, 1, {
    closed,
    points: replaced(points, index, 1, ease(a, lengths[0], 'handleOut'), ease(b, lengths[1], 'handleIn')),
  })
}
