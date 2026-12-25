import { useState } from 'react'
import type { ConnectionCheck, ConnectionCheckId } from '../../shared/connectionCheck'
import { api } from '../lib/api'
import { useT, type PlainMessageKey, type Translate } from '../lib/i18n'
import { posthog } from '../lib/posthog'
import { Button } from './ui/button'
import { Dot } from './ui/dot'
import { CheckIcon, XIcon } from './ui/icons'
import { Note } from './ui/note'

const LABELS: Record<ConnectionCheckId, PlainMessageKey> = {
  address: 'connect.testAddress',
  signIn: 'connect.testSignIn',
  canvases: 'connect.testCanvases',
  preview: 'connect.testPreview',
  card: 'connect.testCard',
}

/** Agents read where to sign in from this document, and the strict ones refuse an address that isn't the one
 *  they were given. Only the browser knows which address a person really uses. */
async function checkAddress(): Promise<ConnectionCheck> {
  try {
    const res = await fetch('/.well-known/oauth-protected-resource/mcp')
    const { resource } = (await res.json()) as { resource?: string }
    if (resource === `${location.origin}/mcp`) return { id: 'address', state: 'passed', detail: resource }
    return { id: 'address', state: 'failed', ...(resource ? { detail: resource } : {}) }
  } catch {
    return { id: 'address', state: 'failed' }
  }
}

/** The one line under a check: what was found, or the one thing to do about it. */
function lineFor(t: Translate, { id, state, detail }: ConnectionCheck): string {
  if (state === 'passed') {
    return id === 'canvases' ? t('connect.testCanvasesFound', { count: Number(detail) }) : (detail ?? '')
  }
  switch (id) {
    case 'address':
      return detail ? t('connect.testAddressFix', { address: detail }) : t('connect.testAddressBlocked')
    case 'signIn':
      return t('connect.testSignInFix')
    case 'canvases':
      return t('connect.testCanvasesFix')
    case 'preview':
      return state === 'skipped'
        ? t('connect.testPreviewSkipped')
        : t('connect.testPreviewFix', { detail: detail ?? '' })
    case 'card':
      return t('connect.testCardFix')
  }
}

/** "Test connection": what an agent will meet, checked one by one, each failure with its one fix. */
export function ConnectionTester() {
  const t = useT()
  const [running, setRunning] = useState(false)
  const [checks, setChecks] = useState<ConnectionCheck[]>([])
  const [failed, setFailed] = useState(false)

  const run = async () => {
    setRunning(true)
    setFailed(false)
    try {
      const [address, server] = await Promise.all([checkAddress(), api.testMcpConnection()])
      const found = [address, ...server.checks]
      setChecks(found)
      posthog.capture('connection_tested', {
        failed: found.filter((check) => check.state === 'failed').map((check) => check.id),
      })
    } catch {
      setChecks([])
      setFailed(true)
    }
    setRunning(false)
  }

  return (
    <section className="mt-6 border-t border-line-soft pt-4">
      <Button size="sm" disabled={running} onClick={() => void run()}>
        {running
          ? t('connect.testing')
          : checks.length > 0 || failed
            ? t('connect.testAgain')
            : t('connect.testButton')}
      </Button>
      <div role="status">
        {checks.length > 0 && (
          <ul className="mt-3 space-y-2">
            {checks.map((check) => (
              <li key={check.id} data-check={check.id} data-state={check.state} className="flex gap-2 text-body">
                <span className="mt-1 grid size-3.5 shrink-0 place-items-center">
                  {check.state === 'passed' ? (
                    <CheckIcon size={14} className="text-success-ink" />
                  ) : check.state === 'failed' ? (
                    <XIcon size={14} className="text-accent-ink" />
                  ) : (
                    <Dot className="bg-ink-faint" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="text-ink">{t(LABELS[check.id])}</span>
                  <span className="block text-label leading-normal break-words text-ink-soft">{lineFor(t, check)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {checks.length > 0 && checks.every((check) => check.state !== 'failed') && (
          <p className="mt-3 text-label text-success-ink">{t('connect.testPassed')}</p>
        )}
      </div>
      {failed && (
        <Note tone="error" size="sm" role="alert" className="mt-3 block">
          {t('connect.testFailed')}
        </Note>
      )}
    </section>
  )
}
