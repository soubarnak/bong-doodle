import { describe, expect, it } from 'vitest'
import { readSpan, readTracks, withTrackCount, writeTracks } from '../src/lib/gridTracks'
import { readTags, writeTag } from '../src/lib/typeDetails'

describe('grid tracks', () => {
  it('reads what a design writes and writes the same grid back', () => {
    for (const css of ['repeat(3, minmax(0, 1fr))', '200px minmax(0, 1fr) auto', 'minmax(100px, 20%) 80px'])
      expect(writeTracks(readTracks(css)!)).toBe(css)
    expect(writeTracks(readTracks('1fr 1fr')!)).toBe('repeat(2, minmax(0, 1fr))')
    /* as the browser spells it */
    expect(writeTracks(readTracks('repeat(2, minmax(0px, 1fr))')!)).toBe('repeat(2, minmax(0, 1fr))')
    expect(readTracks('none')).toEqual([])
    expect(writeTracks([])).toBe('none')
  })

  it('leaves alone what cannot be edited one by one', () => {
    for (const css of [
      'repeat(auto-fit, minmax(200px, 1fr))',
      '[full] 1fr [end]',
      'subgrid',
      'var(--cols)',
      'repeat(90, 1fr)',
    ])
      expect(readTracks(css), css).toBeNull()
  })

  it('grows with the last size and reads how much an item takes', () => {
    expect(writeTracks(withTrackCount(readTracks('100px')!, 3))).toBe('repeat(3, 100px)')
    expect(withTrackCount(readTracks('100px 1fr')!, 1)).toEqual([{ kind: 'px', value: 100 }])
    expect([
      readSpan('auto', 'span 2'),
      readSpan('span 3', 'auto'),
      readSpan('2', '5'),
      readSpan('auto', 'auto'),
    ]).toEqual([2, 3, 3, 1])
  })
})

describe('font settings', () => {
  it('changes one tag and keeps the others', () => {
    expect([...readTags('"wdth" 110, "slnt" -8')]).toEqual([
      ['wdth', 110],
      ['slnt', -8],
    ])
    expect(writeTag('"wdth" 110, "slnt" -8', 'wdth', 90)).toBe('"wdth" 90, "slnt" -8')
    expect(writeTag('normal', 'tnum', 1)).toBe('"tnum" 1')
    expect(writeTag('"tnum"', 'tnum', null)).toBe('normal')
    expect([...readTags("'liga' off, 'smcp' on")]).toEqual([
      ['liga', 0],
      ['smcp', 1],
    ])
  })
})
