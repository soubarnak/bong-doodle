import { useState } from 'react'
import { agentConfig, agentInstallLink, FILE_AGENTS, isFileAgent } from '../../shared/agentSetup'
import { agentInstalled, canSetUpAgent, setUpAgent } from '../lib/agentSetup'
import { useT } from '../lib/i18n'
import { posthog } from '../lib/posthog'
import { Button } from './ui/button'
import { CodeBlock } from './ui/code-block'
import { InstallBlock } from './ui/install-block'

/** One click for an agent that keeps its servers in a settings file: the desktop app writes the entry, an app
 *  with an install link of its own is asked to, and everyone can paste the entry by hand. */
export function AgentInstall({ agent, name, mcpUrl }: { agent: string; name: string; mcpUrl: string }) {
  const t = useT()
  const [state, setState] = useState<'idle' | 'adding' | 'added'>('idle')
  const [error, setError] = useState('')
  const link = agentInstallLink(agent, mcpUrl)
  const config = isFileAgent(agent)
    ? agentConfig(agent, mcpUrl)
    : agent === 'vscode'
      ? JSON.stringify({ servers: { doodle: { type: 'http', url: mcpUrl } } }, null, 2)
      : JSON.stringify({ mcpServers: { doodle: { url: mcpUrl } } }, null, 2)
  const paste = (
    <>
      <p>
        {isFileAgent(agent)
          ? t('connect.agentPasteFile', { file: `~/${FILE_AGENTS[agent].file}` })
          : agent === 'vscode'
            ? t('connect.agentPasteVscode')
            : t('connect.agentPasteTrae')}
      </p>
      <CodeBlock text={config} className="mt-2" />
    </>
  )

  if (canSetUpAgent(agent)) {
    const add = async () => {
      setState('adding')
      setError('')
      try {
        await setUpAgent(agent)
        setState('added')
        posthog.capture('agent_connection_configured', { agent })
      } catch (err) {
        setState('idle')
        setError(err instanceof Error ? err.message : String(err))
      }
    }
    return (
      <InstallBlock
        action={
          <Button variant="solid" disabled={state !== 'idle'} onClick={() => void add()}>
            {state === 'adding'
              ? t('connect.agentAdding')
              : state === 'added'
                ? t('connect.agentAdded', { name })
                : t('connect.agentAdd', { name })}
          </Button>
        }
        status={
          state === 'added'
            ? t('connect.agentConfigured', { name })
            : !agentInstalled(agent) && t('connect.agentNotFound', { name })
        }
        error={error}
        manual={paste}
      />
    )
  }
  if (link) {
    return (
      <InstallBlock
        action={
          <Button asChild variant="solid">
            <a href={link} onClick={() => posthog.capture('agent_install_link_opened', { agent })}>
              {t('connect.agentAdd', { name })}
            </a>
          </Button>
        }
        manual={paste}
      />
    )
  }
  return <InstallBlock action={paste} />
}
