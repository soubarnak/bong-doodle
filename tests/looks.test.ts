// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { ElementInfo } from '../src/lib/frameBridge'
import { lookPatch, readLook, readStrength, type Look } from '../src/lib/looks'

const box = (styles: Partial<ElementInfo> = {}) =>
  ({ backgroundColor: 'rgb(30, 90, 200)', inline: {}, image: null, backdropFilter: 'none', ...styles }) as ElementInfo

/* what the browser would report after the patch */
function after(el: ElementInfo, patch: Record<string, string | null>): ElementInfo {
  const image = patch['background-image'] ?? el.backgroundImage
  return {
    ...el,
    backgroundColor: patch['background-color'] ?? el.backgroundColor,
    backgroundImage: image === 'none' ? undefined : (image ?? undefined),
    backdropFilter: patch['backdrop-filter'] ?? el.backdropFilter,
  }
}

describe('looks', () => {
  it.each(['grain', 'halftone', 'glass'] as Look[])('puts %s on and takes it off again', (look) => {
    const el = box({ backgroundColor: 'rgba(255, 255, 255, 0.4)' })
    const on = after(el, lookPatch(el, look))
    expect(readLook(on)).toBe(look)
    const off = after(on, lookPatch(on, 'none'))
    expect(readLook(off)).toBe('none')
    expect(off.backgroundImage).toBeUndefined()
  })

  it('changes the strength of a texture without stacking a second one', () => {
    const on = after(box(), lookPatch(box(), 'grain'))
    const patch = lookPatch(on, 'grain', 60)
    expect(readStrength(after(on, patch))).toBe(60)
    expect(patch['background-image']!.match(/look-grain/g)).toHaveLength(1)
    expect(patch['background-image']).not.toContain('base64')
  })

  it('makes a mesh from the colour the box has, as fills one can edit', () => {
    const on = after(box(), lookPatch(box(), 'mesh'))
    expect(on.backgroundImage!.match(/radial-gradient/g)).toHaveLength(4)
    expect(on.backgroundColor).toBe('rgb(30, 90, 200)')
  })

  it('lets what is behind show through glass', () => {
    expect(lookPatch(box(), 'glass')['background-color']).toMatch(/0?\.35|35%/)
  })
})
