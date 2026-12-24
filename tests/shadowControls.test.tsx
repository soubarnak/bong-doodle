// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ElementInfo, StylePatch } from '../src/lib/frameBridge'

interface BoxShadowLayer {
  x: number
  y: number
  blur: number
  spread: number
  color: string
  inset: boolean
}

interface ShadowCssModule {
  parseBoxShadow: (value: string | null | undefined) => BoxShadowLayer[]
  serializeBoxShadow: (layers: readonly BoxShadowLayer[]) => string
}

interface ShadowControlsModule {
  ShadowControls: (props: { selection: ElementInfo[]; apply: (styles: StylePatch) => void }) => React.ReactElement
}

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

async function loadShadowCss(): Promise<ShadowCssModule> {
  const path = '../src/lib/shadowCss.ts'
  let mod: ShadowCssModule | null = null
  try {
    mod = (await import(/* @vite-ignore */ path)) as ShadowCssModule
  } catch {
    mod = null
  }
  expect(mod, 'src/lib/shadowCss.ts should exist and export parseBoxShadow and serializeBoxShadow').not.toBeNull()
  expect(typeof mod!.parseBoxShadow).toBe('function')
  expect(typeof mod!.serializeBoxShadow).toBe('function')
  return mod!
}

async function loadShadowControls(): Promise<ShadowControlsModule> {
  const path = '../src/components/ShadowControls.tsx'
  let mod: ShadowControlsModule | null = null
  try {
    mod = (await import(/* @vite-ignore */ path)) as ShadowControlsModule
  } catch {
    mod = null
  }
  expect(mod, 'src/components/ShadowControls.tsx should exist and export ShadowControls').not.toBeNull()
  expect(typeof mod!.ShadowControls).toBe('function')
  return mod!
}

function makeElement(overrides: Partial<ElementInfo> = {}): ElementInfo {
  return {
    tag: 'div',
    id: '',
    classes: [],
    parent: null,
    index: 1,
    count: 1,
    inline: {},
    hasText: false,
    rect: { x: 0, y: 0, width: 120, height: 80 },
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
    justifyContent: 'normal',
    alignItems: 'normal',
    writingMode: 'horizontal-tb',
    width: 120,
    height: 80,
    widthValue: '120px',
    heightValue: '80px',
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
    backgroundColor: 'transparent',
    image: null,
    borderWidths: [0, 0, 0, 0],
    borderStyle: 'none',
    borderColor: 'transparent',
    borderRadius: 0,
    color: '#000000',
    fontSize: 14,
    fontWeight: '400',
    fontFamily: 'Inter',
    fontFamilies: [],
    textAlign: 'left',
    direction: 'ltr',
    ...overrides,
  }
}

function mount(ShadowControls: ShadowControlsModule['ShadowControls'], selection: ElementInfo[]) {
  const apply = vi.fn<(styles: StylePatch) => void>()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => {
    root!.render(createElement(ShadowControls, { selection, apply }))
  })
  return { host, apply }
}

function commitInput(input: HTMLInputElement, value: string) {
  act(() => {
    input.focus()
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    input.blur()
  })
}

describe('shadowCss (AC-3)', () => {
  it('test_ac3_parses_and_serializes_none_and_empty_box_shadow', async () => {
    const { parseBoxShadow, serializeBoxShadow } = await loadShadowCss()
    expect(parseBoxShadow('none')).toEqual([])
    expect(parseBoxShadow('')).toEqual([])
    expect(parseBoxShadow(undefined)).toEqual([])
    expect(serializeBoxShadow([])).toBe('none')
  })

  it('test_ac3_parses_and_serializes_single_rgba_and_inset_shadows', async () => {
    const { parseBoxShadow, serializeBoxShadow } = await loadShadowCss()

    const single = parseBoxShadow('0px 4px 12px 2px rgba(0, 0, 0, 0.25)')
    expect(single).toEqual([
      {
        x: 0,
        y: 4,
        blur: 12,
        spread: 2,
        color: 'rgba(0, 0, 0, 0.25)',
        inset: false,
      },
    ])
    expect(serializeBoxShadow(single)).toBe('0px 4px 12px 2px rgba(0, 0, 0, 0.25)')

    const inset = parseBoxShadow('inset 1px -2px 6px rgba(15, 23, 42, 0.5)')
    expect(inset).toEqual([
      {
        x: 1,
        y: -2,
        blur: 6,
        spread: 0,
        color: 'rgba(15, 23, 42, 0.5)',
        inset: true,
      },
    ])
    expect(serializeBoxShadow(inset)).toBe('inset 1px -2px 6px 0px rgba(15, 23, 42, 0.5)')
  })

  it('test_ac3_parses_and_serializes_multi_layer_and_hex_rgb_colors', async () => {
    const { parseBoxShadow, serializeBoxShadow } = await loadShadowCss()
    const input = '0px 2px 4px #1f1b16, inset 0px 0px 0px 1px rgb(255, 0, 128), rgba(0, 0, 0, 0.15) 0px 8px 16px'
    const parsed = parseBoxShadow(input)

    expect(parsed).toEqual([
      { x: 0, y: 2, blur: 4, spread: 0, color: '#1f1b16', inset: false },
      { x: 0, y: 0, blur: 0, spread: 1, color: 'rgb(255, 0, 128)', inset: true },
      { x: 0, y: 8, blur: 16, spread: 0, color: 'rgba(0, 0, 0, 0.15)', inset: false },
    ])

    const serialized = serializeBoxShadow(parsed)
    expect(parseBoxShadow(serialized)).toEqual(parsed)
  })
})

describe('ShadowControls (AC-4, AC-5)', () => {
  it('test_ac4_adds_default_drop_shadow_and_removes_shadow', async () => {
    const { ShadowControls } = await loadShadowControls()
    const { host, apply } = mount(ShadowControls, [makeElement({ boxShadow: 'none' })])

    const addButton = host.querySelector<HTMLButtonElement>('button[aria-label*="shadow" i]')
    expect(addButton, 'Add shadow button should be rendered').not.toBeNull()

    act(() => {
      addButton!.click()
    })
    expect(apply).toHaveBeenCalledTimes(1)
    const firstPatch = apply.mock.calls[0]?.[0]
    expect(firstPatch?.['box-shadow']).toBeTruthy()
    expect(firstPatch?.['box-shadow']).not.toBe('none')

    const { host: hostWithShadow, apply: applyRemove } = mount(ShadowControls, [
      makeElement({ boxShadow: firstPatch!['box-shadow']! }),
    ])
    const removeButton = hostWithShadow.querySelector<HTMLButtonElement>('button[aria-label*="remove" i]')
    expect(removeButton, 'Remove shadow button should be rendered').not.toBeNull()

    act(() => {
      removeButton!.click()
    })
    expect(applyRemove).toHaveBeenCalledWith({ 'box-shadow': 'none' })
  })

  it('test_ac4_edits_x_y_blur_spread_color_and_inset', async () => {
    const { ShadowControls } = await loadShadowControls()
    const initial = '0px 4px 12px 0px rgba(0, 0, 0, 0.25)'
    const { host, apply } = mount(ShadowControls, [makeElement({ boxShadow: initial })])

    const xInput = host.querySelector<HTMLInputElement>('input[aria-label*="x" i]')
    const yInput = host.querySelector<HTMLInputElement>('input[aria-label*="y" i]')
    const blurInput = host.querySelector<HTMLInputElement>('input[aria-label*="blur" i]')
    const spreadInput = host.querySelector<HTMLInputElement>('input[aria-label*="spread" i]')
    const colorInput = host.querySelector<HTMLInputElement>('input[aria-label*="color" i]')
    const insetToggle = host.querySelector<HTMLButtonElement>('button[aria-label*="inset" i]')

    expect(xInput, 'X offset input should exist').not.toBeNull()
    expect(yInput, 'Y offset input should exist').not.toBeNull()
    expect(blurInput, 'Blur input should exist').not.toBeNull()
    expect(spreadInput, 'Spread input should exist').not.toBeNull()
    expect(colorInput, 'Color input should exist').not.toBeNull()
    expect(insetToggle, 'Inset toggle should exist').not.toBeNull()

    commitInput(xInput!, '6')
    expect(apply.mock.lastCall?.[0]['box-shadow']).toContain('6px')

    commitInput(yInput!, '8')
    expect(apply.mock.lastCall?.[0]['box-shadow']).toContain('8px')

    commitInput(blurInput!, '20')
    expect(apply.mock.lastCall?.[0]['box-shadow']).toContain('20px')

    commitInput(spreadInput!, '3')
    expect(apply.mock.lastCall?.[0]['box-shadow']).toContain('3px')

    commitInput(colorInput!, '#ff0000')
    expect(apply.mock.lastCall?.[0]['box-shadow']?.toLowerCase()).toContain('#ff0000')

    act(() => {
      insetToggle!.click()
    })
    expect(apply.mock.lastCall?.[0]['box-shadow']).toMatch(/^inset\b/)
  })

  it('test_ac5_handles_mixed_multi_selection_without_clobbering', async () => {
    const { ShadowControls } = await loadShadowControls()
    const elA = makeElement({
      boxShadow: '0px 2px 4px 0px rgba(0, 0, 0, 0.1)',
    })
    const elB = makeElement({
      boxShadow: '0px 10px 24px 0px rgba(0, 0, 0, 0.35)',
    })

    const { host, apply } = mount(ShadowControls, [elA, elB])

    expect(host.textContent).toMatch(/mixed/i)
    expect(apply).not.toHaveBeenCalled()
    expect(host.querySelectorAll('button[aria-label*="remove" i]')).toHaveLength(0)

    const addButton = host.querySelector<HTMLButtonElement>('button[aria-label*="shadow" i]')
    expect(addButton, 'Add shadow button should remain available for mixed selection').not.toBeNull()
    act(() => {
      addButton!.click()
    })
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply.mock.calls[0]?.[0]['box-shadow']).toBeTruthy()
  })
})
