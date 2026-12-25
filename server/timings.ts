import { routePattern } from '../shared/routePattern.ts'
import type { TimingKind, TimingReport, TimingRow } from '../shared/timings.ts'
import { onOperation } from './workBudget.ts'

/**
 * How long pictures, agents' calls, saves and reads take: the admin page's Speed tab. Kept in memory for the
 * life of the process, by route and tool name, so it never holds whose canvas or frame a call was about.
 */

/** the latest calls a row's figures are read from */
const KEPT = 400
/** more names than the app has routes and tools means something is off: the rest are not counted */
const MAX_NAMES = 600

interface Series {
  kind: TimingKind
  name: string
  count: number
  /** a ring of the latest durations */
  latest: number[]
  lastAt: number
}

const since = Date.now()
const all = new Map<string, Series>()

function noteTiming(kind: TimingKind, name: string, ms: number): void {
  const key = `${kind} ${name}`
  let series = all.get(key)
  if (!series) {
    if (all.size >= MAX_NAMES) return
    series = { kind, name, count: 0, latest: [], lastAt: 0 }
    all.set(key, series)
  }
  series.latest[series.count % KEPT] = ms
  series.count++
  series.lastAt = Date.now()
}

/** Time `work`, whether it succeeds or not. */
export async function timed<T>(kind: TimingKind, name: string, work: () => Promise<T>): Promise<T> {
  const started = performance.now()
  try {
    return await work()
  } finally {
    noteTiming(kind, name, performance.now() - started)
  }
}

/** Count every request and agent call from here on. */
export function startTimings(): void {
  onOperation({
    begin: () => {},
    end: ({ name, quiet, startedAt }) => {
      if (quiet) return
      const took = Date.now() - startedAt
      const tool = /^mcp (\S+)$/.exec(name)
      if (tool) return noteTiming('agent', tool[1]!, took)
      const request = /^(GET|POST|PUT|PATCH|DELETE) (\/api\/.*)$/.exec(name)
      if (!request) return
      const method = request[1]!
      noteTiming(method === 'GET' ? 'read' : 'save', `${method} ${routePattern(request[2]!)}`, took)
    },
  })
}

function rowOf({ kind, name, count, latest, lastAt }: Series): TimingRow {
  const sorted = [...latest].sort((a, b) => a - b)
  const at = (share: number) => Math.round(sorted[Math.ceil(sorted.length * share) - 1]!)
  return { kind, name, count, median: at(0.5), p95: at(0.95), slowest: at(1), lastAt }
}

/** Every name counted so far, the slowest first. */
export function timingReport(): TimingReport {
  return { since, rows: [...all.values()].map(rowOf).sort((a, b) => b.p95 - a.p95) }
}
