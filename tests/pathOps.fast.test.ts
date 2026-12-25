import { describe, expect, it } from 'vitest'
import { cutPath, joinPath, roundCorner } from '../src/lib/pathOps'
import { parsePathData, subpathsData, type Subpath } from '../src/lib/svgPath'

const path = (data: string) => parsePathData(data)!
const data = (subpaths: Subpath[] | null) => subpaths && subpathsData(subpaths)

describe('cutting a path', () => {
  it('opens a closed shape at the point, keeping its outline', () => {
    expect(data(cutPath(path('M 0 0 L 10 0 L 10 10 Z'), 0, 1))).toBe('M 10 0 L 10 10 L 0 0 L 10 0')
  })
  it('makes one line into two, curves kept', () => {
    expect(data(cutPath(path('M 0 0 C 1 2 3 4 5 6 C 7 8 9 10 11 12'), 0, 1))).toBe(
      'M 0 0 C 1 2 3 4 5 6 M 5 6 C 7 8 9 10 11 12',
    )
  })
  it('has nothing to cut at a line’s end', () => {
    expect(cutPath(path('M 0 0 L 10 0 L 20 0'), 0, 0)).toBeNull()
    expect(cutPath(path('M 0 0 L 10 0 L 20 0'), 0, 2)).toBeNull()
  })
})

describe('joining ends', () => {
  it('closes a line whose own far end is the nearest', () => {
    expect(data(joinPath(path('M 0 0 L 10 0 L 10 10'), 0, 2))).toBe('M 0 0 L 10 0 L 10 10 Z')
    // Ends that already meet become one point, so cutting and joining gives the shape back.
    const cut = cutPath(path('M 0 0 C 0 5 5 5 10 0 L 10 10 Z'), 0, 1)!
    expect(joinPath(cut, 0, 0)![0]!.points).toHaveLength(3)
    expect(data(joinPath(cut, 0, 0))).toBe('M 10 0 L 10 10 L 0 0 C 0 5 5 5 10 0 Z')
  })
  it('makes two lines into one, whichever way each runs', () => {
    expect(data(joinPath(path('M 0 0 L 10 0 M 30 0 L 12 0'), 0, 1))).toBe('M 0 0 L 10 0 L 12 0 L 30 0')
    expect(data(joinPath(path('M 10 0 C 8 1 2 1 0 0 M 10 0 L 30 0'), 0, 0))).toBe('M 0 0 C 2 1 8 1 10 0 L 30 0')
    // The later stroke's end joins into its own place.
    expect(data(joinPath(path('M 0 0 L 10 0 M 12 0 L 30 0'), 1, 0))).toBe('M 30 0 L 12 0 L 10 0 L 0 0')
  })
  it('leaves closed shapes, middle points and lone two-point lines alone', () => {
    expect(joinPath(path('M 0 0 L 10 0 L 10 10 Z'), 0, 0)).toBeNull()
    expect(joinPath(path('M 0 0 L 10 0 L 10 10'), 0, 1)).toBeNull()
    expect(joinPath(path('M 0 0 L 10 0'), 0, 0)).toBeNull()
  })
})

describe('rounding a corner', () => {
  it('puts an arc of the radius between the two sides', () => {
    expect(data(roundCorner(path('M 0 0 L 100 0 L 100 100 L 0 100 Z'), 0, 1, 20))).toBe(
      'M 0 0 L 80 0 C 91.05 0 100 8.95 100 20 L 100 100 L 0 100 Z',
    )
  })
  it('stops at half of the shorter side', () => {
    expect(data(roundCorner(path('M 0 0 L 100 0 L 100 40'), 0, 1, 500))).toMatch(/^M 0 0 L 80 0 C .* 100 20 L 100 40$/)
  })
  it('does nothing at a line’s end, on a straight run or beside a curve', () => {
    expect(roundCorner(path('M 0 0 L 100 0 L 100 40'), 0, 0, 5)).toBeNull()
    expect(roundCorner(path('M 0 0 L 50 0 L 100 0'), 0, 1, 5)).toBeNull()
    expect(roundCorner(path('M 0 0 C 0 9 40 9 50 0 L 50 100'), 0, 1, 5)).toBeNull()
  })
})
