// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { DoodleMark } from '../src/components/Logo'

/* a CSS transform replaces the attribute on the same element, which drew the home page's mark ten times too large */
it('hops on a group that does not also place the glyph', () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(<DoodleMark animated size="fill" />)
  const hopping = host.querySelector('[class*="disc-hop"]')!
  expect(hopping.hasAttribute('transform')).toBe(false)
  expect(host.querySelector('path')!.parentElement!.getAttribute('transform')).toContain('scale(0.1')
})
