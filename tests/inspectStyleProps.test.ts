// @vitest-environment happy-dom
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { inspect } from '../src/frame-runtime/inspect'

interface Phase3ElementInfo {
  boxShadow?: string
  filter?: string
  backdropFilter?: string
  mixBlendMode?: string
  lineHeight?: string
  letterSpacing?: string
  inline: Record<string, string>
}

describe('inspect Phase 3 style properties', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    if (!document.fonts) {
      Object.defineProperty(document, 'fonts', {
        configurable: true,
        value: { forEach: () => {} },
      })
    }
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('test_ac1_inspect_returns_phase3_style_props (AC-1)', () => {
    const el = document.createElement('div')
    el.id = 'styled'
    el.style.setProperty('box-shadow', '0px 4px 12px rgba(0, 0, 0, 0.25)')
    el.style.setProperty('filter', 'blur(4px)')
    el.style.setProperty('backdrop-filter', 'blur(8px)')
    el.style.setProperty('mix-blend-mode', 'multiply')
    el.style.setProperty('line-height', '24px')
    el.style.setProperty('letter-spacing', '0.5px')
    document.body.appendChild(el)

    const cs = getComputedStyle(el)
    const info = inspect('#styled') as unknown as Phase3ElementInfo | null
    expect(info).not.toBeNull()

    expect(info?.boxShadow).toBe(cs.boxShadow)
    expect(info?.filter).toBe(cs.filter)
    expect(info?.backdropFilter).toBe(cs.backdropFilter)
    expect(info?.mixBlendMode).toBe(cs.mixBlendMode)
    expect(info?.lineHeight).toBe(cs.lineHeight)
    expect(info?.letterSpacing).toBe(cs.letterSpacing)
    expect(info?.inline['box-shadow']).toBe('0px 4px 12px rgba(0, 0, 0, 0.25)')
  })

  it('test_ac1_inspect_extracts_inline_box_shadow_shorthand (AC-1)', () => {
    const el = document.createElement('div')
    el.id = 'shadow-token'
    document.body.appendChild(el)

    const originalGet = el.style.getPropertyValue.bind(el.style)
    el.style.getPropertyValue = (prop: string) => (prop === 'box-shadow' ? 'var(--shadow-md)' : originalGet(prop))

    const info = inspect('#shadow-token') as unknown as Phase3ElementInfo | null
    expect(info).not.toBeNull()
    expect(info?.inline['box-shadow']).toBe('var(--shadow-md)')
  })
})

describe('bong-verify-phase3 regression runner', () => {
  it('test_ac2_verify_phase3_regression_emits_exact_json (AC-2)', () => {
    const scriptPath = resolve(process.cwd(), 'scripts/bong-verify-phase3.py')
    if (process.env.BONG_VERIFY_INNER === '1') {
      expect(existsSync(scriptPath)).toBe(true)
      return
    }

    const result = spawnSync('python3', [scriptPath, 'regression'], {
      cwd: process.cwd(),
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)

    const report = JSON.parse(result.stdout) as { complete: unknown; cases: Record<string, unknown> }
    expect(Object.keys(report).sort()).toEqual(['cases', 'complete'])
    expect(typeof report.complete).toBe('boolean')
    expect(Object.keys(report.cases)).toHaveLength(6)
    for (const status of Object.values(report.cases)) {
      expect(status === 'pass' || status === 'fail').toBe(true)
    }
  }, 120_000)
})
