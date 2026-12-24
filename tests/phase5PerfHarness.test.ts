import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

interface SyntheticBenchFrame {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
}

interface TimingSummary {
  count: number
  min: number
  max: number
  p50: number
  p95: number
}

interface BenchmarkResult {
  name: string
  runs: number
  samples: number[]
  summary: TimingSummary
}

interface CanvasPerfBenchModule {
  generateSyntheticLayout: (count: number, seed?: number) => SyntheticBenchFrame[]
  summarizeTimings: (samples: readonly number[]) => TimingSummary
  runBenchmark: (name: string, fn: () => void, options?: { runs?: number; warmup?: number }) => BenchmarkResult
}

const modulePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/lib/canvasPerfBench.ts')

async function loadBench(): Promise<CanvasPerfBenchModule> {
  expect(existsSync(modulePath), 'src/lib/canvasPerfBench.ts must exist').toBe(true)
  return (await import(/* @vite-ignore */ pathToFileURL(modulePath).href)) as CanvasPerfBenchModule
}

describe('canvasPerfBench', () => {
  it('deterministically generates a 60-frame synthetic layout', async () => {
    const { generateSyntheticLayout } = await loadBench()
    const first = generateSyntheticLayout(60, 42)
    const second = generateSyntheticLayout(60, 42)

    expect(first).toHaveLength(60)
    expect(second).toEqual(first)

    const ids = new Set(first.map((f) => f.id))
    expect(ids.size).toBe(60)
    for (const frame of first) {
      expect(typeof frame.id).toBe('string')
      expect(typeof frame.name).toBe('string')
      expect(Number.isFinite(frame.x)).toBe(true)
      expect(Number.isFinite(frame.y)).toBe(true)
      expect(frame.width).toBeGreaterThan(0)
      expect(frame.height).toBeGreaterThan(0)
    }
  })

  it('deterministically generates a 400-frame synthetic layout', async () => {
    const { generateSyntheticLayout } = await loadBench()
    const first = generateSyntheticLayout(400, 1337)
    const second = generateSyntheticLayout(400, 1337)

    expect(first).toHaveLength(400)
    expect(second).toEqual(first)

    const ids = new Set(first.map((f) => f.id))
    expect(ids.size).toBe(400)
    for (const frame of first) {
      expect(Number.isFinite(frame.x)).toBe(true)
      expect(Number.isFinite(frame.y)).toBe(true)
      expect(frame.width).toBeGreaterThan(0)
      expect(frame.height).toBeGreaterThan(0)
    }
  })

  it('computes valid p50 and p95 timing summaries without mutating input', async () => {
    const { summarizeTimings } = await loadBench()
    const input = [10, 1, 20, 5, 2, 15, 8, 3, 12, 7]
    const snapshot = [...input]

    const summary = summarizeTimings(input)
    expect(input).toEqual(snapshot)
    expect(summary.count).toBe(10)
    expect(summary.min).toBe(1)
    expect(summary.max).toBe(20)
    expect(summary.p50).toBeGreaterThanOrEqual(7)
    expect(summary.p50).toBeLessThanOrEqual(8)
    expect(summary.p95).toBeGreaterThanOrEqual(15)
    expect(summary.p95).toBeLessThanOrEqual(20)
    expect(summary.min).toBeLessThanOrEqual(summary.p50)
    expect(summary.p50).toBeLessThanOrEqual(summary.p95)
    expect(summary.p95).toBeLessThanOrEqual(summary.max)
  })

  it('rejects empty timing samples', async () => {
    const { summarizeTimings } = await loadBench()
    expect(() => summarizeTimings([])).toThrow()
  })

  it('runs repeated benchmark iterations and reports a valid summary', async () => {
    const { runBenchmark } = await loadBench()
    let invocations = 0
    const result = runBenchmark(
      'noop-loop',
      () => {
        invocations += 1
      },
      { warmup: 2, runs: 5 },
    )

    expect(invocations).toBe(7)
    expect(result.name).toBe('noop-loop')
    expect(result.runs).toBe(5)
    expect(result.samples).toHaveLength(5)
    expect(result.summary.count).toBe(5)
    expect(result.summary.min).toBeGreaterThanOrEqual(0)
    expect(result.summary.min).toBeLessThanOrEqual(result.summary.p50)
    expect(result.summary.p50).toBeLessThanOrEqual(result.summary.p95)
    expect(result.summary.p95).toBeLessThanOrEqual(result.summary.max)
  })
})
