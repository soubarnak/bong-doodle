import { describe, expect, it } from 'vitest'
import type { ComponentDef } from '../shared/components.ts'
import { codeName, frameCode } from '../shared/frameCode.ts'

const component = (over: Partial<ComponentDef>): ComponentDef => ({
  id: 'c1',
  name: 'Button',
  description: '',
  template: '<button></button>',
  css: '',
  rawCss: '',
  head: [],
  props: [],
  slots: [],
  rev: 1,
  mainFrameId: null,
  history: [],
  createdAt: 0,
  updatedAt: 0,
  updatedBy: 'Ana',
  ...over,
})

const BUTTON = component({
  props: [
    { name: 'label', type: 'text' },
    { name: 'active', type: 'boolean' },
  ],
  code: { path: 'src/components/ui/button.tsx', name: 'Button' },
})
const CARD = component({
  id: 'c2',
  name: 'pricing card',
  slots: [
    { name: 'body', suggested: [] },
    { name: 'actions', suggested: [] },
  ],
})
const FRAME =
  '<!doctype html><html><head><title>Home</title><style>.hero{color:var(--ink)}</style></head>' +
  '<body style="margin: 0"><main class="hero" data-doodle-id="abc123" style="display: flex; writing-mode: vertical-rl">' +
  '<doodle-use component="pricing card" data-doodle-instance="i1"><p>Pro {now}</p>' +
  '<template slot="actions"><doodle-use component="Button" label="Buy" active="true"></doodle-use></template></doodle-use>' +
  '<input value="Ana" disabled></main></body></html>'

const code = (format: 'react' | 'tailwind' | 'vue', html = FRAME, elementId?: string) =>
  frameCode({ html, name: 'Home screen', format, components: [BUTTON, CARD], elementId })!

describe('frameCode', () => {
  it('imports the real components and gives them their props and slots', () => {
    const { code: react, components, css, notes } = code('react')
    expect(react).toContain("import { Button } from 'src/components/ui/button'")
    expect(react).toContain("import { PricingCard } from './components/PricingCard'")
    expect(react).toContain('export function HomeScreen() {')
    expect(react).toContain(
      `<PricingCard actions={<><Button label="Buy" active /></>}><p>Pro {'{'}now{'}'}</p></PricingCard>`,
    )
    expect(react).toContain('<input defaultValue="Ana" disabled />')
    expect(react).not.toMatch(/data-doodle|doodle-use/)
    expect(components.map((c) => [c.name, c.linked])).toEqual([
      ['PricingCard', false],
      ['Button', true],
    ])
    expect(css).toBe('.hero{color:var(--ink)}')
    expect(notes.join('\n')).toContain('No code is linked to PricingCard')
  })

  it('turns inline styles into Tailwind classes and keeps what has none', () => {
    expect(code('tailwind').code).toContain(`<main className="hero flex" style={{ writingMode: 'vertical-rl' }}>`)
  })

  it('writes a Vue single-file component with named slots', () => {
    const { code: vue, css } = code('vue')
    expect(vue).toContain('<script setup>\nimport { PricingCard }')
    expect(vue).toContain('<template #actions><Button label="Buy" :active="true" /></template>')
    expect(vue).toContain('<main class="hero" style="display: flex; writing-mode: vertical-rl">')
    expect(vue).toContain('<style>\n.hero{color:var(--ink)}\n</style>')
    expect(css).toBe('')
  })

  it('exports one layer, and answers nothing for a layer that is not there', () => {
    const layer = code('react', '<div>a</div><p data-doodle-id="zzz999">b</p>', 'zzz999')
    expect(layer.code).toContain('<p>b</p>')
    expect(layer.code).not.toContain('<div>a</div>')
    expect(code('react', FRAME, 'nope00')).toBeUndefined()
  })

  it('keeps the space a line break makes between inline elements', () => {
    expect(code('react', '<p><b>a</b>\n<i>b</i> and\n<b>c</b></p>').code).toContain(
      "<b>a</b>{' '}\n    <i>b</i> and{' '}\n    <b>c</b>",
    )
  })

  it('names what it leaves out', () => {
    const { code: react, notes } = code('react', '<button onclick="go()">Go</button><script>go()</script>')
    expect(react).toContain('<button>Go</button>')
    expect(notes).toHaveLength(2)
  })

  it('opens with the frame’s link, in the comment of its language', () => {
    const link = 'https://doodle.example.com/c/canvas01?frame=frame001'
    const ask = { html: '<p>Hi</p>', name: 'Card', components: [], link }
    expect(frameCode({ ...ask, format: 'react' })?.code).toMatch(/^\/\* Design: https:\S+frame001 \*\/\nexport/)
    expect(frameCode({ ...ask, format: 'vue' })?.code).toMatch(/^<!-- Design: https:\S+frame001 -->\n/)
  })

  it('makes an identifier of any frame name', () => {
    expect(codeName('Home / v2')).toBe('HomeV2')
    expect(codeName('404')).toBe('Screen404')
    expect(codeName('— ')).toBe('Screen')
  })
})
