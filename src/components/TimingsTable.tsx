import { useCallback, useEffect, useState } from 'react'
import { TIMING_KINDS, type TimingKind, type TimingReport } from '../../shared/timings'
import { adminApi } from '../lib/api'
import { useT, type PlainMessageKey } from '../lib/i18n'
import { timeAgo } from '../lib/time'
import { Button } from './ui/button'
import { ToggleChipGroup, ToggleChipItem } from './ui/toggle-chip'

const KIND_LABEL = {
  picture: 'admin.speedPictures',
  agent: 'admin.speedAgents',
  save: 'admin.speedSaves',
  read: 'admin.speedReads',
} as const satisfies Record<TimingKind, PlainMessageKey>

/* past this a person waits: the goals are 2 s for a picture and half a second for an edit to show */
const SLOW_MS = { picture: 2000, agent: 2000, save: 500, read: 1000 } as const satisfies Record<TimingKind, number>

const format = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)

/** Admin → Speed: how long pictures, agents' calls, saves and reads take on this server. */
export function TimingsTable() {
  const t = useT()
  const [report, setReport] = useState<TimingReport | null>(null)
  const [failed, setFailed] = useState(false)
  const [kind, setKind] = useState<TimingKind>('picture')
  const load = useCallback(() => {
    adminApi
      .timings()
      .then((next) => {
        setReport(next)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [])
  useEffect(load, [load])

  const rows = report?.rows.filter((row) => row.kind === kind) ?? []
  return (
    <section className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleChipGroup
          value={kind}
          aria-label={t('admin.speedTab')}
          onValueChange={(next: string) => next && setKind(next as TimingKind)}
        >
          {TIMING_KINDS.map((each) => (
            <ToggleChipItem key={each} value={each}>
              {t(KIND_LABEL[each])}
            </ToggleChipItem>
          ))}
        </ToggleChipGroup>
        <Button variant="ghost" size="sm" onClick={load}>
          {t('admin.speedRefresh')}
        </Button>
      </div>
      <p className="mt-3 text-body text-ink-soft">
        {report ? t('admin.speedSince', { time: timeAgo(report.since) }) : failed ? null : '…'}
      </p>
      {failed && (
        <p role="alert" className="mt-3 text-body text-accent-ink">
          {t('admin.speedFailed')}
        </p>
      )}
      {report && rows.length === 0 && <p className="mt-3 text-copy text-ink-soft">{t('admin.speedEmpty')}</p>}
      {rows.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-panel border border-line bg-surface shadow-card">
          <table className="w-full min-w-[560px] border-collapse text-body">
            <thead>
              <tr className="border-b border-line text-left text-ink-faint">
                <th className="px-4 py-2.5 font-medium">{t('admin.speedWhat')}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t('admin.speedCount')}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t('admin.speedMedian')}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t('admin.speedP95')}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t('admin.speedSlowest')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name} className="border-b border-line-soft tabular-nums last:border-b-0">
                  <td className="px-4 py-2 font-mono text-label break-all">{row.name}</td>
                  <td className="px-3 py-2 text-right">{row.count.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right">{format(row.median)}</td>
                  <td className={`px-3 py-2 text-right ${row.p95 > SLOW_MS[kind] ? 'text-accent-ink' : ''}`}>
                    {format(row.p95)}
                  </td>
                  <td className="px-4 py-2 text-right">{format(row.slowest)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
