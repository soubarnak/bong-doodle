// @vitest-environment happy-dom
import { existsSync } from 'node:fs'
import path from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { FlexLayoutControls } from '../src/components/FlexLayoutControls'
import type { ElementInfo, StylePatch } from '../src/lib/frameBridge'

type PaddingSide = 'top' | 'right' | 'bottom' | 'left'
type SpacingProperty = 'row-gap' | 'column-gap' | `padding-${PaddingSide}`

interface SpacingDragModule {
  computeSpacingValue: (input: {
    initial: number
    delta: number
    shiftKey?: boolean
    cancelled?: boolean
  }) => number
  resolvePaddingSides: (side: PaddingSide, altKey: boolean) => readonly PaddingSide[]
  computeSpacingPatch: (input: {
    target: SpacingProperty
    initial: number
    delta: number
    shiftKey?: boolean
    altKey?: boolean
    cancelled?: boolean
  }) => { value: number; patch: Record<string, string> }
}

const SPACING_DRAG_PATH = path.resolve(import.meta.dirname, '../src/lib/spacingDrag.ts')

async function loadSpacingDrag(): Promise<SpacingDragModule> {
  expect(existsSync(SPACING_DRAG_PATH), 'src/lib/spacingDrag.ts must exist').toBe(true)
  const modulePath = '../src/lib/spacingDrag'
  return (await import(/* @vite-ignore */ modulePath)) as SpacingDragModule
}

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

function makeFlexElement(overrides: Partial<ElementInfo> = {}): ElementInfo {
  return {
    tag: 'div',
    id: 'card',
    classes: [],
    parent: null,
    index: 1,
    count: 1,
    inline: {},
    hasText: false,
    rect: { x: 0, y: 0, width: 320, height: 180 },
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
    position: 'relative',
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    writingMode: 'horizontal-tb',
    width: 320,
    height: 180,
    widthValue: '320px',
    heightValue: '180px',
    flexGrow: null,
    boxSizing: 'border-box',
    boxExtras: { width: 32, height: 24 },
    aspectRatio: 'auto',
    naturalAspectRatio: null,
    minWidth: '0px',
    rowGap: 10,
    columnGap: 12,
    padding: [8, 16, 12, 20],
    opacity: 1,
    visibility: 'visible',
    clipsContent: false,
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
    fontFamilies: ['Inter'],
    textAlign: 'left',
    direction: 'ltr',
    ...overrides,
  }
}

function mountFlexControls(overrides: Partial<ElementInfo> = {}) {
  const element = makeFlexElement(overrides)
  const patches: StylePatch[] = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => {
    root!.render(
      createElement(FlexLayoutControls, {
        selection: [element],
        apply: (next: StylePatch | ((el: ElementInfo) => StylePatch)) => {
          patches.push(typeof next === 'function' ? next(element) : next)
        },
      }),
    )
  })
  return { host, patches, element }
}

function pointer(type: string, clientX: number, clientY: number, init: PointerEventInit = {}) {
  return new PointerEvent(type, {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    clientX,
    clientY,
    bubbles: true,
    ...init,
  })
}

function preparePointerCapture(el: Element) {
  Object.assign(el, {
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    hasPointerCapture: () => false,
  })
}

describe('AC-8: spacingDrag pure math', () => {
  it('test_ac8_clamps_negative_deltas_to_zero', async () => {
    const { computeSpacingValue, computeSpacingPatch } = await loadSpacingDrag()

    expect(computeSpacingValue({ initial: 12, delta: -5 })).toBe(7)
    expect(computeSpacingValue({ initial: 12, delta: -30 })).toBe(0)
    expect(computeSpacingValue({ initial: 10, delta: 4.4 })).toBe(14)

    expect(
      computeSpacingPatch({
        target: 'column-gap',
        initial: 10,
        delta: -25,
      }),
    ).toEqual({
      value: 0,
      patch: { 'column-gap': '0px' },
    })
  })

  it('test_ac8_snaps_to_8px_steps_with_shift', async () => {
    const { computeSpacingValue, computeSpacingPatch } = await loadSpacingDrag()

    expect(computeSpacingValue({ initial: 10, delta: 3, shiftKey: true })).toBe(16)
    expect(computeSpacingValue({ initial: 10, delta: 1, shiftKey: true })).toBe(8)
    expect(computeSpacingValue({ initial: 6, delta: -10, shiftKey: true })).toBe(0)

    expect(
      computeSpacingPatch({
        target: 'row-gap',
        initial: 10,
        delta: 11,
        shiftKey: true,
      }),
    ).toEqual({
      value: 24,
      patch: { 'row-gap': '24px' },
    })
  })

  it('test_ac8_pairs_symmetric_padding_with_alt', async () => {
    const { resolvePaddingSides, computeSpacingPatch } = await loadSpacingDrag()

    expect(resolvePaddingSides('top', false)).toEqual(['top'])
    expect(resolvePaddingSides('top', true)).toEqual(['top', 'bottom'])
    expect(resolvePaddingSides('bottom', true)).toEqual(['top', 'bottom'])
    expect(resolvePaddingSides('left', true)).toEqual(['left', 'right'])
    expect(resolvePaddingSides('right', true)).toEqual(['left', 'right'])

    expect(
      computeSpacingPatch({
        target: 'padding-left',
        initial: 12,
        delta: 6,
        altKey: true,
      }),
    ).toEqual({
      value: 18,
      patch: { 'padding-left': '18px', 'padding-right': '18px' },
    })

    expect(
      computeSpacingPatch({
        target: 'padding-top',
        initial: 8,
        delta: 5,
        shiftKey: true,
        altKey: true,
      }),
    ).toEqual({
      value: 16,
      patch: { 'padding-top': '16px', 'padding-bottom': '16px' },
    })
  })

  it('test_ac8_cancels_back_to_initial_value_on_escape', async () => {
    const { computeSpacingValue, computeSpacingPatch } = await loadSpacingDrag()

    expect(computeSpacingValue({ initial: 14, delta: 22, cancelled: true })).toBe(14)
    expect(computeSpacingValue({ initial: -4, delta: 10, cancelled: true })).toBe(0)

    expect(
      computeSpacingPatch({
        target: 'padding-right',
        initial: 16,
        delta: 20,
        altKey: true,
        cancelled: true,
      }),
    ).toEqual({
      value: 16,
      patch: { 'padding-left': '16px', 'padding-right': '16px' },
    })
  })
})

describe('AC-9: SpacingDragHandles mounted in FlexLayoutControls', () => {
  it('test_ac9_renders_gap_and_padding_handles_and_dispatches_gap_patch_on_drag', () => {
    const { host, patches } = mountFlexControls({ flexDirection: 'row', columnGap: 12, rowGap: 10 })

    const gapHandle = host.querySelector('[data-spacing-handle="column-gap"]') as HTMLElement | null
    expect(gapHandle, 'column-gap drag handle should be mounted inside FlexLayoutControls').not.toBeNull()
    preparePointerCapture(gapHandle!)

    act(() => {
      gapHandle!.dispatchEvent(pointer('pointerdown', 100, 100))
      gapHandle!.dispatchEvent(pointer('pointermove', 114, 100))
    })

    expect(patches.at(-1)).toEqual({ 'column-gap': '26px' })
    expect(host.querySelector('[data-spacing-readout]')?.textContent).toContain('26px')

    act(() => {
      gapHandle!.dispatchEvent(pointer('pointerup', 114, 100))
    })

    expect(patches.at(-1)).toEqual({ 'column-gap': '26px' })
  })

  it('test_ac9_dispatches_padding_patches_with_alt_symmetry_and_shift_snap', () => {
    const { host, patches } = mountFlexControls({ padding: [8, 16, 12, 20] })

    const topHandle = host.querySelector('[data-spacing-handle="padding-top"]') as HTMLElement | null
    const leftHandle = host.querySelector('[data-spacing-handle="padding-left"]') as HTMLElement | null
    expect(topHandle, 'padding-top drag handle should be mounted inside FlexLayoutControls').not.toBeNull()
    expect(leftHandle, 'padding-left drag handle should be mounted inside FlexLayoutControls').not.toBeNull()
    preparePointerCapture(topHandle!)
    preparePointerCapture(leftHandle!)

    act(() => {
      topHandle!.dispatchEvent(pointer('pointerdown', 100, 100))
      topHandle!.dispatchEvent(pointer('pointermove', 100, 105, { shiftKey: true, altKey: true }))
      topHandle!.dispatchEvent(pointer('pointerup', 100, 105, { shiftKey: true, altKey: true }))
    })

    expect(patches.at(-1)).toEqual({ 'padding-top': '16px', 'padding-bottom': '16px' })

    act(() => {
      leftHandle!.dispatchEvent(pointer('pointerdown', 100, 100))
      leftHandle!.dispatchEvent(pointer('pointermove', 106, 100))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })

    expect(patches.at(-1)).toEqual({ 'padding-left': '20px' })
  })

  it('test_ac9_keeps_existing_numeric_inputs_working_alongside_drag_handles', () => {
    const { host, patches } = mountFlexControls({ flexDirection: 'row', columnGap: 12, padding: [10, 14, 10, 14] })

    expect(host.querySelector('[data-spacing-handle="padding-right"]')).not.toBeNull()
    expect(host.querySelector('[data-spacing-handle="padding-bottom"]')).not.toBeNull()

    const gapInput = host.querySelector('input[aria-label="Gap"]') as HTMLInputElement | null
    const vPadInput = host.querySelector('input[aria-label="Vertical padding"]') as HTMLInputElement | null
    const hPadInput = host.querySelector('input[aria-label="Horizontal padding"]') as HTMLInputElement | null

    expect(gapInput).not.toBeNull()
    expect(vPadInput).not.toBeNull()
    expect(hPadInput).not.toBeNull()

    act(() => {
      gapInput!.focus()
      gapInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(patches.at(-1)).toEqual({ 'column-gap': '13px' })

    act(() => {
      vPadInput!.focus()
      vPadInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }))
    })
    expect(patches.at(-1)).toEqual({ 'padding-top': '20px', 'padding-bottom': '20px' })
  })
})
