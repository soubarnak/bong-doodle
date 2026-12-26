// @vitest-environment happy-dom
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('panel layout preference', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('test_ac1_defaults_to_docked_and_remembers_pick (AC-1)', async () => {
    const first = await import('../src/lib/panelLayout')
    expect(first.getPanelLayout()).toBe('docked')
    first.setPanelLayout('floating')
    expect(localStorage.getItem(first.PANEL_LAYOUT_STORAGE_KEY)).toBe('floating')
    vi.resetModules()
    const next = await import('../src/lib/panelLayout')
    expect(next.getPanelLayout()).toBe('floating')
    next.setPanelLayout('docked')
    expect(localStorage.getItem(next.PANEL_LAYOUT_STORAGE_KEY)).toBe('docked')
    vi.resetModules()
    const final = await import('../src/lib/panelLayout')
    expect(final.getPanelLayout()).toBe('docked')
  })

  it('ignores a value it does not know', async () => {
    localStorage.setItem('doodle:panel-layout', 'sideways')
    const { getPanelLayout } = await import('../src/lib/panelLayout')
    expect(getPanelLayout()).toBe('docked')
  })

  it('picks up a choice another tab stored while nothing here listened', async () => {
    const { getPanelLayout } = await import('../src/lib/panelLayout')
    expect(getPanelLayout()).toBe('docked')
    localStorage.setItem('doodle:panel-layout', 'floating')
    expect(getPanelLayout()).toBe('floating')
  })

  it('keeps a pick storage would not take for this session', async () => {
    localStorage.setItem('doodle:panel-layout', 'docked')
    const { getPanelLayout, setPanelLayout } = await import('../src/lib/panelLayout')
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    try {
      setPanelLayout('floating')
      /* the write really failed: storage still holds the old pick */
      expect(localStorage.getItem('doodle:panel-layout')).toBe('docked')
      expect(getPanelLayout()).toBe('floating')
    } finally {
      setItem.mockRestore()
    }
  })
})

describe('bong-verify-phase4 regression runner', () => {
  it('test_ac2_verify_phase4_regression_emits_exact_json (AC-2)', () => {
    const scriptPath = resolve(process.cwd(), 'scripts/bong-verify-phase4.py')
    expect(existsSync(scriptPath)).toBe(true)
    if (process.env.BONG_VERIFY_INNER === '1') {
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
