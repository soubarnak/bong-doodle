// @vitest-environment happy-dom
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ElementInfo, StylePatch } from '../src/lib/frameBridge'

vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TYPOGRAPHY_CSS_PATH = resolve(process.cwd(), 'src/lib/typographyCss.ts')
const TYPOGRAPHY_CONTROLS_PATH = resolve(process.cwd(), 'src/components/TypographySpacingControls.tsx')

interface ParsedValue<U extends string> {
  value: number | null
  unit: U
}

interface TypographyCssModule {
  parseLineHeight: (raw: string | null | undefined, fontSize?: number | null) => ParsedValue<'px' | 'ratio' | 'normal'>
  formatLineHeight: (
    value: number | null | undefined,
    unit?: 'px' | 'ratio' | 'normal',
    fontSize?: number | null,
  ) => string
  parseLetterSpacing: (raw: string | null | undefined) => ParsedValue<'px' | 'em' | 'normal'>
  formatLetterSpacing: (value: number | null | undefined, unit?: 'px' | 'em' | 'normal') => string
}

interface TypographyControlsModule {
  TypographySpacingControls: (props: {
    selection: ElementInfo[]
    apply: (styles: StylePatch) => void
  }) => React.ReactElement
}

async function loadTypographyCss(): Promise<TypographyCssModule> {
  expect(existsSync(TYPOGRAPHY_CSS_PATH), 'expected src/lib/typographyCss.ts to exist').toBe(true)
  return (await import(/* @vite-ignore */ TYPOGRAPHY_CSS_PATH)) as TypographyCssModule
}

async function loadTypographyControls(): Promise<TypographyControlsModule> {
  expect(existsSync(TYPOGRAPHY_CONTROLS_PATH), 'expected src/components/TypographySpacingControls.tsx to exist').toBe(
    true,
  )
  return (await import(/* @vite-ignore */ TYPOGRAPHY_CONTROLS_PATH)) as TypographyControlsModule
}

function makeElement(overrides: Partial<ElementInfo> = {}): ElementInfo {
  return {
    tag: 'p',
    id: '',
    classes: [],
    parent: null,
    index: 1,
    count: 1,
    inline: {},
    hasText: true,
    rect: { x: 0, y: 0, width: 200, height: 40 },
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
    width: 200,
    height: 40,
    widthValue: '200px',
    heightValue: '40px',
    flexGrow: 0,
    boxSizing: 'border-box',
    boxExtras: { width: 0, height: 0 },
    aspectRatio: 'auto',
    naturalAspectRatio: null,
    minWidth: '0px',
    rowGap: 0,
    columnGap: 0,
    padding: [0, 0, 0, 0],
    opacity: 1,
    visibility: 'visible',
    clipsContent: false,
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
    lineHeight: '24px',
    letterSpacing: '0px',
    ...overrides,
  }
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('typographyCss helpers (AC-6)', () => {
  it('test_ac6_parse_line_height_variants (AC-6)', async () => {
    const { parseLineHeight } = await loadTypographyCss()
    expect(parseLineHeight('normal', 16)).toEqual({ value: null, unit: 'normal' })
    expect(parseLineHeight('24px', 16)).toEqual({ value: 24, unit: 'px' })
    expect(parseLineHeight('28.5px', 16)).toEqual({ value: 28.5, unit: 'px' })
    expect(parseLineHeight('1.5', 16)).toEqual({ value: 1.5, unit: 'ratio' })
    expect(parseLineHeight('1.2', 16)).toEqual({ value: 1.2, unit: 'ratio' })
    expect(parseLineHeight('1.4em', 16)).toEqual({ value: 1.4, unit: 'ratio' })
    expect(parseLineHeight('', 16)).toEqual({ value: null, unit: 'normal' })
    expect(parseLineHeight(undefined, 16)).toEqual({ value: null, unit: 'normal' })
  })

  it('test_ac6_format_line_height (AC-6)', async () => {
    const { formatLineHeight } = await loadTypographyCss()
    expect(formatLineHeight(null, 'normal')).toBe('normal')
    expect(formatLineHeight(undefined, 'ratio')).toBe('normal')
    expect(formatLineHeight(24, 'px')).toBe('24px')
    expect(formatLineHeight(24.5, 'px')).toBe('24.5px')
    expect(formatLineHeight(1.5, 'ratio')).toBe('1.5')
    expect(formatLineHeight(1.2, 'ratio')).toBe('1.2')
    expect(formatLineHeight(2, 'ratio')).toBe('2')
    expect(formatLineHeight(-4, 'px')).toBe('0px')
    expect(formatLineHeight(-1.5, 'ratio')).toBe('0')
  })

  it('test_ac6_parse_and_format_letter_spacing (AC-6)', async () => {
    const { parseLetterSpacing, formatLetterSpacing } = await loadTypographyCss()
    expect(parseLetterSpacing('normal')).toEqual({ value: null, unit: 'normal' })
    expect(parseLetterSpacing('0px')).toEqual({ value: 0, unit: 'px' })
    expect(parseLetterSpacing('0.5px')).toEqual({ value: 0.5, unit: 'px' })
    expect(parseLetterSpacing('-1.25px')).toEqual({ value: -1.25, unit: 'px' })
    expect(parseLetterSpacing('0.05em')).toEqual({ value: 0.05, unit: 'em' })
    expect(parseLetterSpacing('-0.02em')).toEqual({ value: -0.02, unit: 'em' })
    expect(parseLetterSpacing('')).toEqual({ value: null, unit: 'normal' })
    expect(parseLetterSpacing(null)).toEqual({ value: null, unit: 'normal' })

    expect(formatLetterSpacing(null, 'normal')).toBe('normal')
    expect(formatLetterSpacing(0, 'px')).toBe('0px')
    expect(formatLetterSpacing(0.5, 'px')).toBe('0.5px')
    expect(formatLetterSpacing(-1, 'px')).toBe('-1px')
    expect(formatLetterSpacing(0.05, 'em')).toBe('0.05em')
    expect(formatLetterSpacing(-0.02, 'em')).toBe('-0.02em')
  })
})

describe('TypographySpacingControls (AC-7)', () => {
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

  it('test_ac7_renders_and_dispatches_line_height_and_letter_spacing (AC-7)', async () => {
    const { TypographySpacingControls } = await loadTypographyControls()
    const apply = vi.fn()
    const el = makeElement({ fontSize: 16, lineHeight: '24px', letterSpacing: '0.5px' })

    await act(async () => {
      root.render(<TypographySpacingControls selection={[el]} apply={apply} />)
    })

    const lineHeightInput = container.querySelector<HTMLInputElement>('input[aria-label="Line height"]')
    const letterSpacingInput = container.querySelector<HTMLInputElement>('input[aria-label="Letter spacing"]')
    expect(lineHeightInput).not.toBeNull()
    expect(letterSpacingInput).not.toBeNull()
    expect(lineHeightInput!.value).toBe('24')
    expect(letterSpacingInput!.value).toBe('0.5')

    act(() => {
      lineHeightInput!.focus()
      setInputValue(lineHeightInput!, '32')
    })
    act(() => {
      lineHeightInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(apply).toHaveBeenCalledWith({ 'line-height': '32px' })

    apply.mockClear()
    act(() => {
      lineHeightInput!.focus()
      setInputValue(lineHeightInput!, '-5')
    })
    act(() => {
      lineHeightInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(apply).toHaveBeenCalledWith({ 'line-height': '0px' })
    expect(lineHeightInput!.value).toBe('0')

    apply.mockClear()
    act(() => {
      letterSpacingInput!.focus()
      setInputValue(letterSpacingInput!, '-0.5')
    })
    act(() => {
      letterSpacingInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(apply).toHaveBeenCalledWith({ 'letter-spacing': '-0.5px' })
  })

  it('test_ac7_handles_mixed_multi_selection (AC-7)', async () => {
    const { TypographySpacingControls } = await loadTypographyControls()
    const apply = vi.fn()
    const first = makeElement({ lineHeight: '24px', letterSpacing: '0.5px' })
    const second = makeElement({ lineHeight: '32px', letterSpacing: '1px' })

    await act(async () => {
      root.render(<TypographySpacingControls selection={[first, second]} apply={apply} />)
    })

    const lineHeightInput = container.querySelector<HTMLInputElement>('input[aria-label="Line height"]')
    const letterSpacingInput = container.querySelector<HTMLInputElement>('input[aria-label="Letter spacing"]')
    expect(lineHeightInput).not.toBeNull()
    expect(letterSpacingInput).not.toBeNull()
    expect(lineHeightInput!.value).toBe('')
    expect(lineHeightInput!.placeholder).toBe('Mixed')
    expect(letterSpacingInput!.value).toBe('')
    expect(letterSpacingInput!.placeholder).toBe('Mixed')
    expect(apply).not.toHaveBeenCalled()

    act(() => {
      lineHeightInput!.focus()
      setInputValue(lineHeightInput!, '28')
    })
    act(() => {
      lineHeightInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith({ 'line-height': '28px' })
  })
})
