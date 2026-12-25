// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Canvas, Frame } from '../shared/types'
import type { ElementInfo, StylePatch } from '../src/lib/frameBridge'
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

import { EffectsControls } from '../src/components/EffectsControls'
import { ElementPanel } from '../src/components/ElementPanel'
import { SelectionColorsSection } from '../src/components/SelectionColorsSection'
import { ShadowControls } from '../src/components/ShadowControls'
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
    inline: {},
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
    boxShadow: 'none',
    filter: 'none',
    backdropFilter: 'none',
    mixBlendMode: 'normal',
    backgroundColor: 'rgb(170, 187, 204)',
    image: null,
    borderWidths: [0, 0, 0, 0],
    borderStyle: 'none',
    borderColor: 'transparent',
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

function makeFrame(html: string): Frame {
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
  } as Frame
}

function makeCanvas(frame: Frame): Canvas {
  return {
    id: 'canvas-1',
    name: 'Test Canvas',
    frames: [frame],
    pages: [],
    tokens: [],
    tokenThemes: [],
    components: [],
    role: 'edit',
  } as unknown as Canvas
}

function findSectionByTitle(rootEl: HTMLElement, title: string): HTMLElement | null {
  const headings = [...rootEl.querySelectorAll('h3')]
  const heading = headings.find((h) => h.textContent?.trim() === title)
  return heading?.closest('section') ?? null
}

const SAMPLE_HTML = `<!doctype html>
<html>
  <body>
    <div id="card" style="background-color: #aabbcc; color: #112233;">Hello</div>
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

async function renderPanel(info: ElementInfo) {
  const frame = makeFrame(SAMPLE_HTML)
  inspectElementMock.mockResolvedValue(info)
  useStore.setState({
    canvas: makeCanvas(frame),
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

describe('collapsible style sections (AC-6)', () => {
  it('test_ac6_unused_stroke_section_collapses_and_expands_on_plus_click', async () => {
    await renderPanel(
      makeElementInfo({
        borderStyle: 'none',
        borderWidths: [0, 0, 0, 0],
        borderColor: 'transparent',
        vector: null,
      }),
    )

    const strokeSection = findSectionByTitle(container, 'Stroke')
    expect(strokeSection, 'Stroke section header should be rendered').not.toBeNull()
    expect(
      strokeSection!.querySelector('input[aria-label="Border color"]'),
      'Unused Stroke section should hide border color input until expanded',
    ).toBeNull()
    expect(
      strokeSection!.querySelector('input[aria-label="Border width"]'),
      'Unused Stroke section should hide border width input until expanded',
    ).toBeNull()

    const addButton = strokeSection!.querySelector<HTMLButtonElement>('button[aria-label]')
    expect(addButton, 'Unused Stroke section should render an accessible + button').not.toBeNull()

    act(() => {
      addButton!.click()
    })

    expect(
      strokeSection!.querySelector('input[aria-label="Border color"]'),
      'Clicking + should reveal Border color input',
    ).not.toBeNull()
    expect(
      strokeSection!.querySelector('input[aria-label="Border width"]'),
      'Clicking + should reveal Border width input',
    ).not.toBeNull()
  })

  it('test_ac6_unused_shadow_section_collapses_with_add_shadow_plus_button', () => {
    const apply = vi.fn<(styles: StylePatch) => void>()
    act(() => {
      root.render(<ShadowControls selection={[makeElementInfo({ boxShadow: 'none' })]} apply={apply} />)
    })

    const shadowSection = findSectionByTitle(container, 'Shadow')
    expect(shadowSection, 'Shadow section header should be rendered').not.toBeNull()
    expect(
      shadowSection!.querySelector('p'),
      'Unused Shadow section should collapse to a single header row without a "None" body line',
    ).toBeNull()

    const addButton = shadowSection!.querySelector<HTMLButtonElement>('button[aria-label="Add shadow"]')
    expect(addButton, 'Unused Shadow section should render Add shadow + button').not.toBeNull()

    act(() => {
      addButton!.click()
    })
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply.mock.calls[0]?.[0]['box-shadow']).toBeTruthy()
    expect(apply.mock.calls[0]?.[0]['box-shadow']).not.toBe('none')
  })

  it('test_ac6_unused_effects_section_collapses_and_expands_on_plus_click', () => {
    const apply = vi.fn<(styles: StylePatch | ((el: ElementInfo) => StylePatch)) => void>()
    act(() => {
      root.render(
        <EffectsControls
          selection={[makeElementInfo({ filter: 'none', backdropFilter: 'none', mixBlendMode: 'normal' })]}
          apply={apply}
        />,
      )
    })

    const effectsSection = findSectionByTitle(container, 'Effects')
    expect(effectsSection, 'Effects section header should be rendered').not.toBeNull()
    expect(
      effectsSection!.querySelector('input[aria-label="Layer blur"]'),
      'Unused Effects section should hide Layer blur input until expanded',
    ).toBeNull()
    expect(
      effectsSection!.querySelector('input[aria-label="Background blur"]'),
      'Unused Effects section should hide Background blur input until expanded',
    ).toBeNull()
    expect(
      effectsSection!.querySelector('select[aria-label="Blend mode"]'),
      'Unused Effects section should hide Blend mode select until expanded',
    ).toBeNull()

    const addButton = effectsSection!.querySelector<HTMLButtonElement>('button[aria-label]')
    expect(addButton, 'Unused Effects section should render an accessible + button').not.toBeNull()

    act(() => {
      addButton!.click()
    })

    expect(
      effectsSection!.querySelector('input[aria-label="Layer blur"]'),
      'Clicking + should reveal Layer blur input',
    ).not.toBeNull()
    expect(
      effectsSection!.querySelector('input[aria-label="Background blur"]'),
      'Clicking + should reveal Background blur input',
    ).not.toBeNull()
    expect(
      effectsSection!.querySelector('select[aria-label="Blend mode"]'),
      'Clicking + should reveal Blend mode select',
    ).not.toBeNull()
  })
})

describe('auto-expanded used sections and localized Phase 3 labels (AC-7)', () => {
  it('test_ac7_used_stroke_shadow_and_effects_sections_auto_expand', async () => {
    await renderPanel(
      makeElementInfo({
        borderStyle: 'solid',
        borderWidths: [1, 1, 1, 1],
        borderColor: 'rgb(17, 34, 51)',
        boxShadow: '0px 4px 12px 0px #000000',
        inline: { 'box-shadow': '0px 4px 12px 0px #000000' },
        filter: 'blur(4px)',
        backdropFilter: 'none',
        mixBlendMode: 'normal',
      }),
    )

    const strokeSection = findSectionByTitle(container, 'Stroke')
    expect(strokeSection?.querySelector('input[aria-label="Border color"]')).not.toBeNull()
    expect(strokeSection?.querySelector('input[aria-label="Border width"]')).not.toBeNull()

    const shadowSection = findSectionByTitle(container, 'Shadow')
    expect(shadowSection?.querySelector('button[aria-label*="remove" i]')).not.toBeNull()

    const effectsSection = findSectionByTitle(container, 'Effects')
    expect(effectsSection?.querySelector('input[aria-label="Layer blur"]')).not.toBeNull()
    expect(effectsSection?.querySelector('input[aria-label="Background blur"]')).not.toBeNull()
    expect(effectsSection?.querySelector('select[aria-label="Blend mode"]')).not.toBeNull()
  })

  it('test_ac7_shadow_and_selection_colors_render_localized_labels_via_useT', () => {
    const shadowed = makeElementInfo({
      boxShadow: '0px 4px 12px 0px #000000',
      inline: { 'box-shadow': '0px 4px 12px 0px #000000' },
    })

    for (const locale of ['ru', 'pt-BR', 'zh-CN'] as const) {
      act(() => setLocale(locale))

      act(() => {
        root.render(<ShadowControls selection={[shadowed]} apply={vi.fn()} />)
      })
      const insetButton = container.querySelector<HTMLButtonElement>('button[aria-label^="Inset"]')
      expect(insetButton, `ShadowControls should keep Inset button aria-label for ${locale}`).not.toBeNull()
      expect(
        insetButton!.textContent?.trim(),
        `ShadowControls Inset button label should be localized for ${locale}`,
      ).toBe(translateIn(locale, 'inspector.shadowInset'))

      act(() => {
        root.render(<SelectionColorsSection colors={[{ color: '#112233', count: 2 }]} onReplace={vi.fn()} />)
      })
      expect(
        container.querySelector('h3')?.textContent?.trim(),
        `SelectionColorsSection heading should be localized for ${locale}`,
      ).toBe(translateIn(locale, 'inspector.sectionSelectionColors'))
      expect(
        container.querySelector('input[aria-label="Selection color #112233"]'),
        `SelectionColorsSection should preserve Selection color aria-label for ${locale}`,
      ).not.toBeNull()
    }
  })
})
