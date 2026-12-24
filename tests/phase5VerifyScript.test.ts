import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const EXPECTED_CASES = [
  'frame_load_priority',
  'perf_harness',
  'viewport_culling',
  'zoom_gesture_redraw',
  'zoom_single_layer',
]

describe('bong-verify-phase5 regression runner', () => {
  it('test_ac2_verify_phase5_regression_emits_exact_json (AC-2)', () => {
    const scriptPath = resolve(process.cwd(), 'scripts/bong-verify-phase5.py')
    expect(existsSync(scriptPath)).toBe(true)

    if (process.env.BONG_VERIFY_INNER === '1') {
      return
    }

    const result = spawnSync('python3', [scriptPath, 'regression'], {
      cwd: process.cwd(),
      encoding: 'utf8',
    })

    const report = JSON.parse(result.stdout) as {
      complete: unknown
      cases: Record<string, unknown>
    }
    expect(Object.keys(report).sort()).toEqual(['cases', 'complete'])
    expect(typeof report.complete).toBe('boolean')
    expect(Object.keys(report.cases).sort()).toEqual(EXPECTED_CASES)

    const statuses = Object.values(report.cases)
    for (const status of statuses) {
      expect(status === 'pass' || status === 'fail').toBe(true)
    }

    const allPassed = statuses.length > 0 && statuses.every((status) => status === 'pass')
    expect(report.complete).toBe(allPassed)
    expect(result.status === 0).toBe(report.complete)
  })
})
