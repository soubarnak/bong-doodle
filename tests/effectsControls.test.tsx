// @vitest-environment happy-dom
import { act, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ElementInfo, StylePatch } from '../src/lib/frameBridge'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const EXPECTED_BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const

interface EffectsCssModule {
  BLEND_MODES: readonly string[]
  getBlurPx: (value: string | null | undefined) => number
  setBlurPx: (value: string | null | undefined, px: number) => string
}

interface EffectsControlsProps {
  selection: ElementInfo[]
  apply: (styles: StylePatch) => void
}

interface EffectsControlsModule {
  EffectsControls: ComponentType<EffectsControlsProps>
}

async function loadEffectsCss(): Promise<EffectsCssModule | null> {
  const path = '../src/lib/effectsCss'
  try {
    return (await import(/* @vite-ignore */ path)) as EffectsCssModule
  } catch {
    return null
  }
}

async function loadEffectsControls(): Promise<EffectsControlsModule | null> {
  const path = '../src/components/EffectsControls'
  try {
    return (await import(/* @vite-ignore */ path)) as EffectsControlsModule
  } catch {
    return null
  }
}

function makeElement(overrides: Partial<ElementInfo> = {}): ElementInfo {
  return {
    tag: 'div',
    id: 'el',
    classes: [],
    parent: null,
    index: 1,
    count: 1,
    inline: {},
    hasText: false,
    rect: { x: 0, y: 0, width: 100, height: 100 },
    geometry: {
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      enabled: true,
      canAlign: true,
    },
    scale: { x: 1, y: 1 },
    position: 'static',
    display: 'block',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    writingMode: 'horizontal-tb',
    width: 100,
    height: 100,
    widthValue: '100px',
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
    backgroundColor: 'rgba(0, 0, 0, 0)',
    image: null,
    borderWidths: [0, 0, 0, 0],
    borderStyle: 'none',
    borderColor: 'rgb(0, 0, 0)',
    borderRadius: 0,
    color: 'rgb(0, 0, 0)',
    fontSize: 16,
    fontWeight: '400',
    fontFamily: 'Inter',
    fontFamilies: ['Inter'],
    textAlign: 'left',
    direction: 'ltr',
    ...overrides,
  }
}

function commitNumberInput(input: HTMLInputElement, nextValue: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    input.focus()
    setter.call(input, nextValue)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
}

function changeSelect(select: HTMLSelectElement, nextValue: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
  act(() => {
    setter.call(select, nextValue)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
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

describe('effectsCss', () => {
  it('test_ac8_reads_and_updates_blur_preserving_unrelated_functions (AC-8)', async () => {
    const mod = await loadEffectsCss()
    expect(mod, 'src/lib/effectsCss.ts should be implemented').not.toBeNull()
    const { getBlurPx, setBlurPx } = mod!

    expect(getBlurPx(undefined)).toBe(0)
    expect(getBlurPx('')).toBe(0)
    expect(getBlurPx('none')).toBe(0)
    expect(getBlurPx('brightness(1.1)')).toBe(0)
    expect(getBlurPx('blur(6px)')).toBe(6)
    expect(getBlurPx('brightness(1.1) blur(12.5px) contrast(0.9)')).toBe(12.5)

    // Adding and updating blur keeps unrelated filter functions intact
    expect(setBlurPx('none', 4)).toBe('blur(4px)')
    expect(setBlurPx('', 8)).toBe('blur(8px)')
    expect(setBlurPx('brightness(1.1)', 4)).toBe('brightness(1.1) blur(4px)')
    expect(setBlurPx('brightness(1.1) blur(4px) contrast(0.9)', 10)).toBe(
      'brightness(1.1) blur(10px) contrast(0.9)',
    )

    // Clearing blur preserves other functions, and returns 'none' when nothing remains
    expect(setBlurPx('brightness(1.1) blur(4px)', 0)).toBe('brightness(1.1)')
    expect(setBlurPx('blur(4px)', 0)).toBe('none')
    expect(setBlurPx('blur(4px)', -2)).toBe('none')
    expect(setBlurPx('none', 0)).toBe('none')
  })

  it('test_ac8_exports_all_css_blend_modes (AC-8)', async () => {
    const mod = await loadEffectsCss()
    expect(mod, 'src/lib/effectsCss.ts should be implemented').not.toBeNull()
    expect([...mod!.BLEND_MODES]).toEqual([...EXPECTED_BLEND_MODES])
  })
})

describe('EffectsControls', () => {
  it('test_ac9_edits_layer_and_background_blur_via_apply (AC-9)', async () => {
    const mod = await loadEffectsControls()
    expect(mod, 'src/components/EffectsControls.tsx should be implemented').not.toBeNull()
    const { EffectsControls } = mod!

    const patches: StylePatch[] = []
    const el = makeElement({
      filter: 'brightness(1.1) blur(4px)',
      backdropFilter: 'blur(8px)',
    })

    act(() => {
      root.render(<EffectsControls selection={[el]} apply={(patch) => patches.push(patch)} />)
    })

    const layerBlurInput = container.querySelector<HTMLInputElement>('input[aria-label="Layer blur"]')
    const backdropBlurInput = container.querySelector<HTMLInputElement>('input[aria-label="Background blur"]')
    expect(layerBlurInput).not.toBeNull()
    expect(backdropBlurInput).not.toBeNull()
    expect(layerBlurInput!.value).toBe('4')
    expect(backdropBlurInput!.value).toBe('8')

    commitNumberInput(layerBlurInput!, '12')
    expect(patches).toContainEqual({ filter: 'brightness(1.1) blur(12px)' })

    commitNumberInput(backdropBlurInput!, '0')
    expect(patches).toContainEqual({ 'backdrop-filter': 'none' })
  })

  it('test_ac10_edits_blend_mode_and_handles_mixed_selection (AC-10)', async () => {
    const mod = await loadEffectsControls()
    expect(mod, 'src/components/EffectsControls.tsx should be implemented').not.toBeNull()
    const { EffectsControls } = mod!

    const patches: StylePatch[] = []
    const first = makeElement({ mixBlendMode: 'multiply' })
    const second = makeElement({ mixBlendMode: 'screen' })

    act(() => {
      root.render(<EffectsControls selection={[first, second]} apply={(patch) => patches.push(patch)} />)
    })

    const select = container.querySelector<HTMLSelectElement>('select[aria-label="Blend mode"]')
    expect(select).not.toBeNull()

    const optionValues = [...select!.querySelectorAll('option')].map((o) => o.value).filter((v) => v !== '')
    expect(optionValues).toEqual([...EXPECTED_BLEND_MODES])

    // Mixed multi-selection leaves the select unset (placeholder shown)
    expect(select!.value).toBe('')

    changeSelect(select!, 'overlay')
    expect(patches).toContainEqual({ 'mix-blend-mode': 'overlay' })
  })
})
