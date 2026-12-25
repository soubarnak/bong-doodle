import { splitCss } from './fillOpacity'

/** One column or row of a CSS grid. `other` is a size the editor keeps as written (minmax(), %, a token…). */
export type Track = { kind: 'fr' | 'px'; value: number } | { kind: 'auto' } | { kind: 'other'; source: string }

/* a grid of hundreds of rows is a table written by a script, not something to edit row by row */
const MOST_TRACKS = 24

function readTrack(source: string): Track {
  if (source === 'auto') return { kind: 'auto' }
  const size = /^(?:minmax\(0(?:px)?, ([\d.]+)fr\)|([\d.]+)(fr|px))$/.exec(source)
  if (!size) return { kind: 'other', source }
  return size[1] ? { kind: 'fr', value: Number(size[1]) } : { kind: size[3] as 'fr' | 'px', value: Number(size[2]) }
}

/** The tracks of a `grid-template-columns` or `-rows` value; null where it can't be edited track by track
 *  (auto-fit, named lines, subgrid, too many). */
export function readTracks(value: string | null | undefined): Track[] | null {
  const raw = value?.trim() ?? ''
  if (!raw || raw === 'none') return []
  if (/\[|auto-fi[lt]|subgrid|masonry|^var\(/.test(raw)) return null
  const tracks: Track[] = []
  for (const part of splitCss(raw, ' ')) {
    const repeat = /^repeat\(\s*(\d+)\s*,\s*(.+)\)$/.exec(part)
    const sizes = repeat ? splitCss(repeat[2]!, ' ') : [part]
    const times = repeat ? Number(repeat[1]) : 1
    if (tracks.length + sizes.length * times > MOST_TRACKS) return null
    for (let i = 0; i < times; i++) tracks.push(...sizes.map(readTrack))
  }
  return tracks
}

function trackCss(track: Track): string {
  if (track.kind === 'other') return track.source
  if (track.kind === 'auto') return 'auto'
  /* a bare 1fr is never narrower than what is in it, so one long word breaks an even grid */
  return track.kind === 'fr' ? `minmax(0, ${track.value}fr)` : `${track.value}px`
}

export function writeTracks(tracks: readonly Track[]): string {
  if (!tracks.length) return 'none'
  const sizes = tracks.map(trackCss)
  return sizes.length > 1 && sizes.every((size) => size === sizes[0])
    ? `repeat(${sizes.length}, ${sizes[0]})`
    : sizes.join(' ')
}

/** Grow with even tracks, or drop the last ones. */
export function withTrackCount(tracks: readonly Track[], count: number): Track[] {
  const next = tracks.slice(0, count)
  while (next.length < count) next.push(tracks.at(-1) ?? { kind: 'fr', value: 1 })
  return next
}

/** How many tracks an item takes: `span 2`, or the distance between two line numbers. */
export function readSpan(start: string, end: string): number {
  const span = /^span (\d+)$/.exec(end) ?? /^span (\d+)$/.exec(start)
  if (span) return Number(span[1])
  const from = Number(start)
  const to = Number(end)
  return from > 0 && to > from ? to - from : 1
}
