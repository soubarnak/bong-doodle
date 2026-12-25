/** What a timing is about: a frame's picture, an agent's call, a save, or anything a page reads. */
export const TIMING_KINDS = ['picture', 'agent', 'save', 'read'] as const
export type TimingKind = (typeof TIMING_KINDS)[number]

export interface TimingRow {
  kind: TimingKind
  /** an agent's tool, a route with its ids taken out, or what was drawn */
  name: string
  count: number
  /** over the latest calls (`KEPT` in server/timings.ts), in ms */
  median: number
  p95: number
  slowest: number
  lastAt: number
}

export interface TimingReport {
  /** when this process began to count: a restart starts over */
  since: number
  rows: TimingRow[]
}
