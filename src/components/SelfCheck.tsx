import { useCallback, useEffect, useState } from 'react'
import type { SelfCheckId, SelfCheckReason, SelfCheckResult } from '../../shared/selfCheck'
import { adminApi } from '../lib/api'
import { useT, type PlainMessageKey } from '../lib/i18n'
import { Button } from './ui/button'
import { AlertIcon, CheckIcon } from './ui/icons'

const LABEL = {
  address: 'admin.checkAddress',
  live: 'admin.checkLive',
  agents: 'admin.checkAgents',
  database: 'admin.checkDatabase',
  storage: 'admin.checkStorage',
  pictures: 'admin.checkPictures',
  email: 'admin.checkEmail',
  signups: 'admin.checkSignups',
} as const satisfies Record<SelfCheckId, PlainMessageKey>

const WHY = {
  'address-unreachable': 'admin.whyAddressUnreachable',
  'address-other': 'admin.whyAddressOther',
  'address-insecure': 'admin.whyAddressInsecure',
  'live-blocked': 'admin.whyLiveBlocked',
  'agents-unreachable': 'admin.whyAgentsUnreachable',
  'agents-address': 'admin.whyAgentsAddress',
  'database-failed': 'admin.whyDatabaseFailed',
  'storage-failed': 'admin.whyStorageFailed',
  'pictures-missing': 'admin.whyPicturesMissing',
  'pictures-failed': 'admin.whyPicturesFailed',
  'email-off': 'admin.whyEmailOff',
  'email-failed': 'admin.whyEmailFailed',
  'signups-open': 'admin.whySignupsOpen',
} as const satisfies Record<SelfCheckReason, PlainMessageKey>

const STATE = {
  ok: ['admin.checkOk', 'text-success-ink'],
  warn: ['admin.checkWarn', 'text-warning-ink'],
  fail: ['admin.checkFail', 'text-accent-ink'],
} as const satisfies Record<SelfCheckResult['state'], [PlainMessageKey, string]>

/** Admin → Self-check: whether each part of this server works, and what to do where it does not. */
export function SelfCheck() {
  const t = useT()
  const [checks, setChecks] = useState<SelfCheckResult[] | null>(null)
  const [state, setState] = useState<'running' | 'done' | 'failed'>('running')
  const run = useCallback(() => {
    adminApi
      .selfCheck()
      .then((report) => {
        setChecks(report.checks)
        setState('done')
      })
      .catch(() => setState('failed'))
  }, [])
  useEffect(run, [run])
  const again = () => {
    setState('running')
    run()
  }

  const open = checks?.filter((check) => check.state !== 'ok').length ?? 0
  return (
    <section className="mt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-[44em] text-copy text-ink-soft">{t('admin.checkLede')}</p>
        <Button variant="ghost" size="sm" onClick={again} disabled={state === 'running'}>
          {t(state === 'running' ? 'admin.checkRunning' : 'admin.checkRun')}
        </Button>
      </div>
      <p role="status" className="mt-3 text-body font-medium">
        {state === 'done' && (open === 0 ? t('admin.checkAllGood') : t('admin.checkNeedsLook', { count: open }))}
      </p>
      {state === 'failed' && (
        <p role="alert" className="mt-3 text-body text-accent-ink">
          {t('admin.checkFailed')}
        </p>
      )}
      {checks && (
        <ul className="mt-3 rounded-panel border border-line bg-surface shadow-card" aria-busy={state === 'running'}>
          {checks.map((check) => {
            const [label, ink] = STATE[check.state]
            return (
              <li key={check.id} className="flex gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                <span className={`mt-0.5 ${ink}`} aria-hidden="true">
                  {check.state === 'ok' ? <CheckIcon size={16} /> : <AlertIcon size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap justify-between gap-x-3 text-body font-medium">
                    {t(LABEL[check.id])}
                    <span className={ink}>{t(label)}</span>
                  </p>
                  {check.reason && <p className="mt-1 text-body text-ink-soft">{t(WHY[check.reason])}</p>}
                  {check.detail && <p className="mt-1 font-mono text-label break-all text-ink-faint">{check.detail}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
