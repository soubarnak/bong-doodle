// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Canvas, Frame } from '../shared/types'
import type { ElementInfo } from '../src/lib/frameBridge'
import { TooltipProvider } from '../src/components/ui/tooltip'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { commitFrameEditMock, inspectElementMock } = vi.hoisted(() => ({
  commitFrameEditMock: vi.fn(),
  inspectElementMock: vi.fn<() => Promise<ElementInfo | null>>(),
}))

vi.mock('../src/lib/frameMutations', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/frameMutations')>('../src/lib/frameMutations')
  return {
    ...actual,
    commitFrameEdit: commitFrameEditMock,
  }
})

vi.mock('../src/lib/frameBridge', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/frameBridge')>('../src/lib/frameBridge')
  return {
    ...actual,
    inspectElement: inspectElementMock,
    editPickedLayers: vi.fn(async () => []),
    onFrameChange: vi.fn(() => () => {}),
    onTextSelection: vi.fn(() => () => {}),
  }
})

import { ElementPanel } from '../src/components/ElementPanel'
import { LOCALES, setLocale, translateIn } from '../src/lib/i18n'
import { loadCatalog } from '../src/lib/i18n/catalogs'
import { useStore } from '../src/lib/store'

function makeElementInfo(overrides: Partial<ElementInfo> = {}): ElementInfo {
  return {
    tag: 'div',
    id: 'card',
    classes: [],
    parent: {
      tag: 'body',
      id: '',
      className: '',
      display: 'block',
      flexDirection: 'row',
      writingMode: 'horizontal-tb',
    },
    index: 1,
    count: 1,
    inline: {
      color: '#112233',
      'background-color': '#aabbcc',
      'box-shadow': '0px 4px 12px 0px #000000',
    },
    hasText: true,
    rect: { x: 0, y: 0, width: 200, height: 100 },
    geometry: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, enabled: true, canAlign: true },
    scale: { x: 1, y: 1 },
    position: 'relative',
    display: 'block',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    writingMode: 'horizontal-tb',
    width: 200,
    height: 100,
    widthValue: '200px',
    heightValue: '100px',
    flexGrow: 0,
    boxSizing: 'border-box',
    boxExtras: { width: 0, height: 0 },
    aspectRatio: 'auto',
    naturalAspectRatio: null,
    minWidth: '0px',
    rowGap: null,
    columnGap: null,
    padding: [0, 0, 0, 0],
    opacity: 1,
    visibility: 'visible',
    clipsContent: false,
    boxShadow: '0px 4px 12px 0px #000000',
    filter: 'blur(4px)',
    backdropFilter: 'blur(8px)',
    mixBlendMode: 'multiply',
    backgroundColor: 'rgb(170, 187, 204)',
    image: null,
    borderWidths: [0, 0, 0, 0],
    borderStyle: 'none',
    borderColor: 'rgb(0, 0, 0)',
    borderRadius: 0,
    vector: null,
    color: 'rgb(17, 34, 51)',
    fontSize: 16,
    fontWeight: '400',
    fontFamily: 'Inter',
    fontFamilies: ['Inter'],
    textAlign: 'left',
    direction: 'ltr',
    lineHeight: '24px',
    letterSpacing: '0.5px',
    ...overrides,
  }
}

function makeFrame(html: string, overrides: Partial<Frame> = {}): Frame {
  return {
    id: 'frame-1',
    canvasId: 'canvas-1',
    name: 'Card Frame',
    html,
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    z: 1,
    ...overrides,
  } as Frame
}

function makeCanvas(frame: Frame, overrides: Partial<Canvas> = {}): Canvas {
  return {
    id: 'canvas-1',
    name: 'Test Canvas',
    frames: [frame],
    pages: [],
    tokens: [],
    tokenThemes: [],
    components: [],
    role: 'edit',
    ...overrides,
  } as unknown as Canvas
}

const SAMPLE_HTML = `<!doctype html>
<html>
  <body>
    <div id="card" style="color: #112233; background-color: #aabbcc; box-shadow: 0px 4px 12px 0px #000000;">Hello</div>
    <p id="outside" style="color: #112233;">Outside</p>
  </body>
</html>`

let container: HTMLDivElement
let root: Root
const initialState = useStore.getState()

beforeAll(() => Promise.all(LOCALES.map(loadCatalog)))

beforeEach(() => {
  localStorage.clear()
  commitFrameEditMock.mockReset()
  inspectElementMock.mockReset()
  inspectElementMock.mockResolvedValue(makeElementInfo())

  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setLocale('en')
  useStore.setState(initialState, true)
})

async function renderPanel(frame: Frame, canvasOverrides: Partial<Canvas> = {}) {
  useStore.setState({
    canvas: makeCanvas(frame, canvasOverrides),
    selectedElement: { frameId: frame.id, selector: '#card' },
    selectedElements: ['#card'],
    prototypeMode: false,
  })
  await act(async () => {
    root.render(
      <TooltipProvider>
        <ElementPanel frame={frame} selector="#card" />
      </TooltipProvider>,
    )
    await Promise.resolve()
    await Promise.resolve()
  })
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function sectionHeadings(el: HTMLElement): string[] {
  return [...el.querySelectorAll('h2, h3, [data-slot="section-title"], span, div')]
    .filter((node) => (node.tagName === 'H3' || node.children.length === 0) && node.textContent?.trim())
    .map((node) => node.textContent!.trim())
}

it('puts the type controls of a plain text layer before its box, and remembers a folded section', async () => {
  const titles = () => [...container.querySelectorAll('h3')].map((h) => h.textContent)
  const frame = makeFrame(SAMPLE_HTML)
  await renderPanel(frame)
  expect(titles().indexOf('Text')).toBeGreaterThan(0)
  expect(titles().indexOf('Text')).toBeLessThan(titles().indexOf('Layout'))

  const toggle = () => [...container.querySelectorAll('h3 button')].find((b) => b.textContent === 'Text') as HTMLElement
  expect(container.querySelector('[aria-label="Font size"]')).not.toBeNull()
  act(() => toggle().click())
  expect(toggle().getAttribute('aria-expanded')).toBe('false')
  expect(container.querySelector('[aria-label="Font size"]')).toBeNull()
  expect(localStorage.getItem('doodle-rail-sections')).toContain('panel:Text')
  act(() => toggle().click())
  expect(container.querySelector('[aria-label="Font size"]')).not.toBeNull()

  /* a box laid out as a row is about its layout first */
  inspectElementMock.mockResolvedValue(makeElementInfo({ display: 'flex' }))
  act(() => root.unmount())
  root = createRoot(container)
  await renderPanel(frame)
  expect(titles().indexOf('Text')).toBeGreaterThan(titles().indexOf('Layout'))
})

it('test_ac13_renders_shadow_effects_typography_and_selection_colors', async () => {
  const frame = makeFrame(SAMPLE_HTML)
  await renderPanel(frame)

  const headings = sectionHeadings(container)
  expect(headings, 'ElementPanel should render the Shadow section').toContain('Shadow')
  expect(container.querySelector('button[aria-label="Add shadow"]'), 'Add shadow button should render').not.toBeNull()

  expect(headings, 'ElementPanel should render the Effects section').toContain('Effects')
  expect(container.querySelector('input[aria-label="Layer blur"]'), 'Layer blur input should render').not.toBeNull()
  expect(
    container.querySelector('input[aria-label="Background blur"]'),
    'Background blur input should render',
  ).not.toBeNull()
  expect(container.querySelector('[aria-label="Blend mode"]'), 'Blend mode select control should render').not.toBeNull()

  expect(container.querySelector('input[aria-label="Line height"]'), 'Line height input should render').not.toBeNull()
  expect(
    container.querySelector('input[aria-label="Letter spacing"]'),
    'Letter spacing input should render',
  ).not.toBeNull()

  expect(headings, 'ElementPanel should render the Selection colors section').toContain('Selection colors')
  expect(
    container.querySelector('input[aria-label="Selection color #112233"]'),
    'Selection color #112233 input should render',
  ).not.toBeNull()
})

it('test_ac13_selection_colors_replace_persists_and_guards_readonly_and_locked', async () => {
  const editableFrame = makeFrame(SAMPLE_HTML)
  await renderPanel(editableFrame)

  const editableInput = container.querySelector<HTMLInputElement>('input[aria-label="Selection color #112233"]')
  expect(editableInput, 'Selection color #112233 input should render for editable frame').not.toBeNull()

  act(() => {
    editableInput!.focus()
    setInputValue(editableInput!, '#ff0000')
  })
  act(() => {
    editableInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })

  expect(commitFrameEditMock).toHaveBeenCalledTimes(1)
  const [, , nextPatch] = commitFrameEditMock.mock.calls[0] as [string, { html: string }, { html: string }]
  expect(nextPatch.html).toContain('#ff0000')
  expect(nextPatch.html).toMatch(/id="outside"[^>]*#112233/)

  // Locked frame guard
  commitFrameEditMock.mockReset()
  const lockedFrame = makeFrame(SAMPLE_HTML, { locked: true })
  await renderPanel(lockedFrame)

  const lockedInput = container.querySelector<HTMLInputElement>('input[aria-label="Selection color #112233"]')
  if (lockedInput) {
    expect(lockedInput.disabled).toBe(true)
    act(() => {
      setInputValue(lockedInput, '#00ff00')
      lockedInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
  }
  expect(commitFrameEditMock).not.toHaveBeenCalled()

  // Read-only canvas guard
  commitFrameEditMock.mockReset()
  const readOnlyFrame = makeFrame(SAMPLE_HTML)
  await renderPanel(readOnlyFrame, { role: 'view' })

  const readOnlyInput = container.querySelector<HTMLInputElement>('input[aria-label="Selection color #112233"]')
  if (readOnlyInput) {
    expect(readOnlyInput.disabled).toBe(true)
    act(() => {
      setInputValue(readOnlyInput, '#0000ff')
      readOnlyInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
  }
  expect(commitFrameEditMock).not.toHaveBeenCalled()
})

it('test_ac14_mounted_controls_render_all_4_locale_labels', async () => {
  const frame = makeFrame(SAMPLE_HTML)

  for (const locale of LOCALES) {
    act(() => setLocale(locale))
    await renderPanel(frame)

    const headings = sectionHeadings(container)
    expect(headings, `ElementPanel should render Effects heading for locale ${locale}`).toContain(
      translateIn(locale, 'inspector.sectionEffects'),
    )
    expect(
      container.querySelector(`input[aria-label="${translateIn(locale, 'inspector.layerBlur')}"]`),
      `Layer blur input should render for locale ${locale}`,
    ).not.toBeNull()
    expect(
      container.querySelector(`input[aria-label="${translateIn(locale, 'inspector.backdropBlur')}"]`),
      `Background blur input should render for locale ${locale}`,
    ).not.toBeNull()
    expect(
      container.querySelector(`[aria-label="${translateIn(locale, 'inspector.blendMode')}"]`),
      `Blend mode select should render for locale ${locale}`,
    ).not.toBeNull()
    expect(
      container.querySelector(`input[aria-label="${translateIn(locale, 'inspector.lineHeight')}"]`),
      `Line height input should render for locale ${locale}`,
    ).not.toBeNull()
    expect(
      container.querySelector(`input[aria-label="${translateIn(locale, 'inspector.letterSpacing')}"]`),
      `Letter spacing input should render for locale ${locale}`,
    ).not.toBeNull()
  }
})

it('test_ac15_element_panel_mounts_isolated_phase3_modules', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/ElementPanel.tsx'), 'utf8')

  expect(source).toMatch(/import\s+\{[^}]*\bShadowControls\b[^}]*\}\s+from\s+['"]\.\/ShadowControls['"]/)
  expect(source).toMatch(/import\s+\{[^}]*\bEffectsControls\b[^}]*\}\s+from\s+['"]\.\/EffectsControls['"]/)
  expect(source).toMatch(
    /import\s+\{[^}]*\bTypographySpacingControls\b[^}]*\}\s+from\s+['"]\.\/TypographySpacingControls['"]/,
  )
  expect(source).toMatch(
    /import\s+\{[^}]*\bSelectionColorsSection\b[^}]*\}\s+from\s+['"]\.\/SelectionColorsSection['"]/,
  )

  for (const inlinedHelper of [
    'parseBoxShadow',
    'serializeBoxShadow',
    'getBlurPx',
    'setBlurPx',
    'parseLineHeight',
    'parseLetterSpacing',
    'formatLineHeight',
    'formatLetterSpacing',
  ]) {
    expect(source, `ElementPanel.tsx must not inline ${inlinedHelper}`).not.toContain(inlinedHelper)
  }
})
