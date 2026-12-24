// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LIB_PATH = '../src/lib/selectionColors'
const COMPONENT_PATH = '../src/components/SelectionColorsSection'

interface SelectionColor {
  color: string
  count: number
}

interface SelectionColorsModule {
  extractSelectionColors: (html: string, selectors: string[]) => SelectionColor[]
  replaceSelectionColor: (html: string, selectors: string[], fromColor: string, toColor: string) => string
}

interface SelectionColorsSectionProps {
  colors: SelectionColor[]
  onReplace: (fromColor: string, toColor: string) => void
  disabled?: boolean
}

interface SelectionColorsSectionModule {
  SelectionColorsSection: (props: SelectionColorsSectionProps) => React.ReactElement | null
}

async function loadLib(): Promise<SelectionColorsModule | null> {
  try {
    return (await import(/* @vite-ignore */ LIB_PATH)) as SelectionColorsModule
  } catch {
    return null
  }
}

async function loadSection(): Promise<SelectionColorsSectionModule | null> {
  try {
    return (await import(/* @vite-ignore */ COMPONENT_PATH)) as SelectionColorsSectionModule
  } catch {
    return null
  }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

const SAMPLE_HTML = `<!doctype html>
<html>
  <body>
    <section id="selected">
      <div style="color: #FF0000; background-color: rgb(255, 0, 0); border-color: #f00;">
        <span style="color: #00ff00; background-color: transparent;">Hello</span>
        <span style="color: rgba(0, 0, 255, 0);">Invisible</span>
        <svg width="24" height="24">
          <path fill="#0f0" stroke="rgb(17, 34, 51)" d="M0 0h10v10H0z" />
          <circle fill="none" stroke="#112233" cx="5" cy="5" r="4" />
        </svg>
      </div>
    </section>
    <section id="outside">
      <p style="color: #ff0000; background-color: #999999;">Untouched</p>
    </section>
  </body>
</html>`

it('test_ac11_extracts_distinct_non_transparent_colors_with_counts_and_dedup', async () => {
  const lib = await loadLib()
  expect(lib, 'src/lib/selectionColors.ts must export extractSelectionColors').not.toBeNull()

  const colors = lib!.extractSelectionColors(SAMPLE_HTML, ['#selected'])
  const byColor = new Map(colors.map((c) => [c.color.toLowerCase(), c.count]))

  expect(byColor.get('#ff0000')).toBe(3)
  expect(byColor.get('#00ff00')).toBe(2)
  expect(byColor.get('#112233')).toBe(2)
  expect(byColor.has('#0000ff')).toBe(false)
  expect(byColor.has('#999999')).toBe(false)
  expect(colors).toHaveLength(3)
})

it('test_ac11_does_not_double_count_nested_selected_elements', async () => {
  const lib = await loadLib()
  expect(lib, 'src/lib/selectionColors.ts must export extractSelectionColors').not.toBeNull()

  const colors = lib!.extractSelectionColors(SAMPLE_HTML, ['#selected', '#selected > div:nth-of-type(1)'])
  const byColor = new Map(colors.map((c) => [c.color.toLowerCase(), c.count]))

  expect(byColor.get('#ff0000')).toBe(3)
  expect(byColor.get('#00ff00')).toBe(2)
  expect(byColor.get('#112233')).toBe(2)
})

it('test_ac12_replace_selection_color_updates_only_selected_subtree', async () => {
  const lib = await loadLib()
  expect(lib, 'src/lib/selectionColors.ts must export replaceSelectionColor').not.toBeNull()

  const nextHtml = lib!.replaceSelectionColor(SAMPLE_HTML, ['#selected'], '#ff0000', '#123456')
  const doc = new DOMParser().parseFromString(nextHtml, 'text/html')

  const selectedColors = lib!.extractSelectionColors(nextHtml, ['#selected'])
  const byColor = new Map(selectedColors.map((c) => [c.color.toLowerCase(), c.count]))
  expect(byColor.has('#ff0000')).toBe(false)
  expect(byColor.get('#123456')).toBe(3)

  const outsideP = doc.querySelector('#outside p') as HTMLElement
  expect(outsideP.style.color).toMatch(/#ff0000|rgb\(255,\s*0,\s*0\)/i)
})

it('test_ac12_selection_colors_section_invokes_onReplace_and_respects_disabled', async () => {
  const lib = await loadLib()
  const sectionMod = await loadSection()
  expect(lib, 'src/lib/selectionColors.ts must exist').not.toBeNull()
  expect(sectionMod, 'src/components/SelectionColorsSection.tsx must export SelectionColorsSection').not.toBeNull()

  const { SelectionColorsSection } = sectionMod!
  const onReplace = vi.fn()
  const colors: SelectionColor[] = [
    { color: '#ff0000', count: 3 },
    { color: '#00ff00', count: 2 },
  ]

  act(() => {
    root.render(<SelectionColorsSection colors={colors} onReplace={onReplace} />)
  })

  expect(container.querySelector('h3')).not.toBeNull()
  const inputs = [...container.querySelectorAll('input')]
  expect(inputs.length).toBeGreaterThanOrEqual(2)

  const redInput = inputs.find((el) => el.value.toLowerCase() === '#ff0000')
  expect(redInput).toBeTruthy()

  act(() => {
    redInput!.focus()
    setInputValue(redInput!, '#123456')
    redInput!.blur()
  })

  expect(onReplace).toHaveBeenCalledWith('#ff0000', '#123456')

  onReplace.mockClear()
  act(() => {
    root.render(<SelectionColorsSection colors={colors} onReplace={onReplace} disabled />)
  })

  const disabledInputs = [...container.querySelectorAll('input')]
  expect(disabledInputs.every((el) => el.disabled || el.readOnly)).toBe(true)
})
