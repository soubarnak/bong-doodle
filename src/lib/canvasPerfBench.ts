export interface SyntheticBenchFrame {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
}

export interface TimingSummary {
  count: number
  min: number
  max: number
  p50: number
  p95: number
}

export interface BenchmarkOptions {
  runs?: number
  warmup?: number
}

export interface BenchmarkResult {
  name: string
  runs: number
  samples: number[]
  summary: TimingSummary
}

const FRAME_PRESETS: readonly { width: number; height: number }[] = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
]

/** Deterministic Mulberry32 PRNG returning values in [0, 1). */
function createRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Generate a deterministic synthetic canvas layout with `count` frames. */
export function generateSyntheticLayout(count: number, seed = 0): SyntheticBenchFrame[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`Expected a non-negative integer frame count, received ${String(count)}`)
  }
  if (count === 0) return []

  const rng = createRng(seed)
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)))
  const cellWidth = 1600
  const cellHeight = 1200

  const frames: SyntheticBenchFrame[] = []
  for (let i = 0; i < count; i += 1) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const preset = FRAME_PRESETS[Math.floor(rng() * FRAME_PRESETS.length)]!
    const jitterX = Math.round(rng() * 80)
    const jitterY = Math.round(rng() * 80)
    frames.push({
      id: `bench-frame-${seed}-${i}`,
      name: `Frame ${i + 1}`,
      x: col * cellWidth + jitterX,
      y: row * cellHeight + jitterY,
      width: preset.width,
      height: preset.height,
    })
  }
  return frames
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 1) return sorted[0]!
  const pos = (p / 100) * (sorted.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  const weight = pos - lo
  return sorted[lo]! * (1 - weight) + sorted[hi]! * weight
}

/** Compute min, max, p50, and p95 summary statistics without mutating `samples`. */
export function summarizeTimings(samples: readonly number[]): TimingSummary {
  if (samples.length === 0) {
    throw new Error('Cannot summarize empty timing samples')
  }
  const sorted = [...samples].sort((a, b) => a - b)
  return {
    count: sorted.length,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
  }
}

/** Run `fn` for `warmup` unmeasured iterations followed by `runs` measured iterations. */
export function runBenchmark(name: string, fn: () => void, options: BenchmarkOptions = {}): BenchmarkResult {
  const warmup = options.warmup ?? 3
  const runs = options.runs ?? 20
  if (!Number.isInteger(warmup) || warmup < 0) {
    throw new RangeError(`Expected a non-negative integer warmup count, received ${String(warmup)}`)
  }
  if (!Number.isInteger(runs) || runs <= 0) {
    throw new RangeError(`Expected a positive integer run count, received ${String(runs)}`)
  }

  for (let i = 0; i < warmup; i += 1) {
    fn()
  }

  const samples: number[] = []
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now()
    fn()
    const elapsed = Math.max(0, performance.now() - start)
    samples.push(elapsed)
  }

  return {
    name,
    runs,
    samples,
    summary: summarizeTimings(samples),
  }
}
