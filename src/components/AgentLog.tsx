import { useEffect, useState } from 'react'
import { isLoggedTool, type AgentLogEntry, type LoggedTool } from '../../shared/agentLog'
import { api, errorMessage } from '../lib/api'
import { t as translate, useT, type PlainMessageKey } from '../lib/i18n'
import { timeAgo } from '../lib/time'
import { CardDescription, CardHeader, CardRow, CardTitle, SettingsCard } from './ui/card'
import { Note } from './ui/note'

const DID = {
  delete_canvas: 'agentKeys.logDeletedCanvas',
  delete_component: 'agentKeys.logDeletedComponent',
  delete_folder: 'agentKeys.logDeletedFolder',
  delete_frame: 'agentKeys.logDeletedFrame',
  delete_webhook: 'agentKeys.logDeletedWebhook',
  restore_component: 'agentKeys.logRestoredComponent',
  restore_component_version: 'agentKeys.logRestoredComponentVersion',
  restore_frame_version: 'agentKeys.logRestoredFrameVersion',
  set_frame_approval: 'agentKeys.logSetStatus',
  create_webhook: 'agentKeys.logCreatedWebhook',
  publish_library: 'agentKeys.logPublishedLibrary',
  update_library_everywhere: 'agentKeys.logUpdatedLibrary',
} as const satisfies Record<LoggedTool, PlainMessageKey>

/** The "What your agents changed for good" card of /settings?pane=keys: deletes, restores, sign-offs and sharing. */
export function AgentLog() {
  const t = useT()
  const [entries, setEntries] = useState<AgentLogEntry[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.listAgentLog().then(setEntries, (e: unknown) => setError(errorMessage(e, translate('agentKeys.logLoadFailed'))))
  }, [])

  return (
    <SettingsCard>
      <CardHeader>
        <CardTitle>{t('agentKeys.logTitle')}</CardTitle>
        <CardDescription>{t('agentKeys.logDescription')}</CardDescription>
      </CardHeader>
      {error && (
        <CardRow>
          <Note tone="error">{error}</Note>
        </CardRow>
      )}
      {entries && entries.length === 0 && (
        <CardRow>
          <Note>{t('agentKeys.logEmpty')}</Note>
        </CardRow>
      )}
      {entries && entries.length > 0 && (
        <CardRow>
          <ul className="flex max-h-80 min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto">
            {entries.map((entry) => (
              <li key={entry.id} className="flex min-w-0 flex-col">
                <span className="break-words text-body">
                  <span className="font-medium">{entry.agent}</span>{' '}
                  {isLoggedTool(entry.tool) ? t(DID[entry.tool]) : entry.tool}
                  {entry.subject && ` “${entry.subject}”`}
                  {entry.detail && ` (${entry.detail})`}
                </span>
                <span className="text-caption text-ink-faint">
                  {[entry.canvasName, timeAgo(entry.at)].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </CardRow>
      )}
    </SettingsCard>
  )
}
