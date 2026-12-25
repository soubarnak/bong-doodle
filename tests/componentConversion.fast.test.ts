import { expect, it } from 'vitest'
import type { SourceHtml } from '../shared/frameHtml.ts'
import { planComponentConversion, propertyEditSource, verifiedExpandedSource } from '../shared/componentConversion.ts'
import { blankComponent } from '../shared/framePipeline.ts'
import { wakingHtml } from '../shared/frameWake.ts'

const def = {
  ...blankComponent(() => 'cbutton001', { name: 'Button', by: 'Ada', now: 1 }),
  rev: 1,
  template: '<button data-doodle-part="root" data-doodle-prop="label">Buy</button>',
  props: [{ name: 'label', type: 'text' as const }],
}
const ref = '<doodle-use component="cbutton001" id="abc123"></doodle-use>'
const old = wakingHtml(ref, [def], 'view')
const prefix = '<!-- preserve 🦀 -->\n<a  href="#end">Go</a><script>let x = "data-doodle-instance"</script>'
const suffix = '<img id="end" src="/a/abc.png" data-doodle-id="def456">'
const plan = (html: string) => planComponentConversion('view', html, [def])

it('retains authored source and proves the converted document is a fixed point', () => {
  for (const html of ['', prefix + suffix, prefix + ref + suffix])
    expect(plan(html)).toMatchObject({ kind: 'unchanged', source: html })
  const result = plan(prefix + old + suffix)
  expect(result).toEqual({ kind: 'convert', source: prefix + ref + suffix, detached: [], remapped: [] })
  if (result.kind !== 'convert') throw new Error(result.kind)
  expect(plan(result.source).kind).toBe('unchanged')
  expect(wakingHtml(result.source, [def], 'view')).toBe(prefix + old + suffix)
})

it('reserves the first anchor and allocates stable distinct ids without consuming a caller’s randomness', () => {
  const original = prefix + ref + old + ref.replace(' id="abc123"', '') + suffix
  const result = plan(original)
  expect(result).toEqual(plan(original))
  if (result.kind !== 'convert') throw new Error(JSON.stringify(result))
  expect(result.remapped.map((change) => change.previous)).toEqual(['abc123', null])
  const ids = result.remapped.map((change) => change.next)
  expect(new Set(['abc123', 'def456', ...ids]).size).toBe(4)
  expect(result.source).toBe(prefix + ref + ref.replace('abc123', ids[0]!) + ref.replace('abc123', ids[1]!) + suffix)
  expect(plan(result.source).kind).toBe('unchanged')
})

it('reports visible orphan detachment with links and media preserved, and refuses hidden assignments', () => {
  const orphan =
    '<a data-doodle-id="xyz123" data-doodle-instance="lost" data-doodle-rev="1" href="/account">My link' +
    suffix +
    '</a>'
  const result = plan(orphan)
  if (result.kind !== 'convert') throw new Error(JSON.stringify(result))
  expect(result.detached).toEqual([{ instanceId: 'xyz123', componentId: 'lost' }])
  expect(result.source).toBe(orphan.replace('data-doodle-instance="lost"', '').replace('data-doodle-rev="1"', ''))
  expect(plan(result.source).kind).toBe('unchanged')
  expect(plan(orphan.replace('href=', 'data-doodle-props="{}" href='))).toEqual({
    kind: 'repair',
    reason: 'unresolved-definition',
  })
})

it('withholds the entire candidate on missing targets, duplicate anchors, hidden data and content drift', () => {
  for (const unsafe of [
    old + ref.replace('cbutton001', 'cmissing'),
    ref + suffix.replace('def456', 'abc123'),
    old.replace('Buy', 'Changed <img src="custom.png">'),
    '<div data-doodle-lost-use="kept">Missing</div>',
    ref.replace('</doodle-use>', '<p>Keep me</p></doodle-use>'),
  ]) {
    const result = plan(unsafe)
    expect(result, unsafe).toMatchObject({ kind: 'repair' })
    expect(result).not.toHaveProperty('source')
  }
})

it('preserves keyed nested children and refuses an incomplete or unanchored reference', () => {
  const panel = {
    ...def,
    id: 'cpanel0001',
    name: 'Panel',
    props: [],
    template:
      '<div data-doodle-part="root"><doodle-use component="cbutton001" data-doodle-part="child"></doodle-use></div>',
  }
  const defs = [panel, def]
  const use = ref.replace(def.id, panel.id)
  const visible = wakingHtml(use, defs, 'nested')
  expect(visible.match(/data-doodle-id/g)).toHaveLength(2)
  expect(planComponentConversion('nested', visible, defs)).toMatchObject({ kind: 'convert', source: use })
  expect(planComponentConversion('nested', use, defs)).toMatchObject({ kind: 'unchanged' })
  expect(plan(ref.replace('</doodle-use>', ''))).toEqual({ kind: 'repair', reason: 'incomplete-reference' })
  expect(plan(ref.replace('abc123', 'bad-id'))).toEqual({ kind: 'repair', reason: 'invalid-anchor' })
})

it('leaves inert templates and duplicate-looking text in comments and scripts unchanged', () => {
  const html =
    '<!-- ' +
    ref +
    ' --><script>const example = \u0060' +
    ref +
    '\u0060</script><template><i data-doodle-instance="gone">keep</i></template>'
  expect(plan(html)).toMatchObject({ kind: 'unchanged', source: html })
})

it('leaves the caller ID stream untouched even for a rejected embedded reference', async () => {
  const { newElementId, withIdStream } = await import('../shared/elementId.ts')
  const { escapeAttr } = await import('../shared/componentEngine.ts')
  const wrapper = {
    ...def,
    id: 'cwrapper01',
    name: 'Wrapper',
    props: [],
    template: '<section data-doodle-part="root"><div data-doodle-part="content">A</div></section>',
  }
  const overrides = escapeAttr(JSON.stringify({ content: { html: ref.replace(' id="abc123"', '') } }))
  const page = '<doodle-use component="cwrapper01" id="def456" overrides="' + overrides + '"></doodle-use>'
  const actual = withIdStream('test', () => {
    expect(planComponentConversion('frame', page, [def, wrapper]).kind).toBe('repair')
    return newElementId()
  })
  expect(actual).toBe(withIdStream('test', newElementId))
})

it('withholds an orphan whose marker may be required by a stylesheet or script', () => {
  const copy = '<p data-doodle-instance="gone" data-doodle-id="abc123">Keep me</p>'
  for (const resource of [
    '<style>[data-doodle-instance="gone"]{color:red}</style>',
    '<link rel="stylesheet" href="/theme.css">',
    '<script src="theme.js"></script>',
  ]) {
    expect(plan(resource + copy)).toEqual({ kind: 'repair', reason: 'orphan-styling' })
  }
})

it('reuses a lossless expansion for editing without repairing identities or discarding content', () => {
  const expand = (html: string) => propertyEditSource('view', html as SourceHtml, [def])
  expect(verifiedExpandedSource('view', old + suffix, [def])).toBe(ref + suffix)
  expect(expand(prefix + old + suffix)).toBe(prefix + ref + suffix)
  expect(expand(old + ref.replace('abc123', 'def456'))).toBe(ref + ref.replace('abc123', 'def456'))
  for (const invalid of [
    old + old,
    old + suffix.replace('def456', 'abc123'),
    old.replace('abc123', 'missing-id'),
    old.replace(' data-doodle-id="abc123"', ''),
    old.replace('Buy', 'Changed <img src="custom.png">'),
    old.replace('cbutton001', 'missing'),
    old + '<div data-doodle-lost-use="hidden">Missing</div>',
  ])
    expect(expand(invalid), invalid).toBeNull()
})
