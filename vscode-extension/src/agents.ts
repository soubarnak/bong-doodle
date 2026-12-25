import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import * as vscode from 'vscode'
import type { Auth } from './auth.ts'
import { CONNECTION_NAME, FILE_AGENTS, type FileAgentId } from '../../shared/agentSetup.ts'
import {
  agentFile,
  agentPresent,
  BACKUP_SUFFIX,
  changeFile,
  withClaudeEntry,
  withCodexEntry,
  writeFileAgent,
} from './agentFiles.ts'
import { canvasUrl, serverUrl } from './server.ts'

/* Coding agents get Doodle the way they get any MCP server: the remote /mcp
   endpoint, signed in with the extension's agent key, so there is no OAuth
   round trip per agent and the agent designs as the person signed in here.

   - This editor's own agent mode (Copilot and anything reading VS Code's MCP
     servers) gets it through the MCP server definition provider, live: it
     follows sign-in, sign-out and the server setting.
   - Other agents (Claude Code, Codex, and those in shared/agentSetup.json) read
     their own config files. "Connect Coding Agents…" writes the `doodle` entry
     into the ones the person picks, and nothing else in those files. */

const FILE_AGENT_IDS = Object.keys(FILE_AGENTS) as FileAgentId[]

export class DoodleMcpProvider implements vscode.McpServerDefinitionProvider<vscode.McpHttpServerDefinition> {
  private readonly changed = new vscode.EventEmitter<void>()
  readonly onDidChangeMcpServerDefinitions = this.changed.event

  constructor(private readonly auth: Auth) {
    auth.onDidChange(() => this.changed.fire())
  }

  refresh(): void {
    this.changed.fire()
  }

  async provideMcpServerDefinitions(): Promise<vscode.McpHttpServerDefinition[]> {
    if (!vscode.workspace.getConfiguration('doodle').get<boolean>('registerMcpServer', true)) return []
    const key = await this.auth.key()
    if (!key) return []
    return [
      new vscode.McpHttpServerDefinition('Doodle', vscode.Uri.parse(`${serverUrl()}/mcp`), {
        Authorization: `Bearer ${key}`,
      }),
    ]
  }
}

interface AgentTarget {
  id: string
  label: string
  file: string
  /** this agent appears to be installed: its config folder exists */
  present: () => boolean
  write: (url: string, key: string) => Promise<void>
}

function claudeCli(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('claude', args, { timeout: 20_000 }, (err) => (err ? reject(err) : resolve()))
  })
}

function targets(): AgentTarget[] {
  const home = homedir()
  return [
    {
      id: 'claude-code',
      label: 'Claude Code',
      file: join(home, '.claude.json'),
      present: () => existsSync(join(home, '.claude.json')) || existsSync(join(home, '.claude')),
      /* Claude Code rewrites ~/.claude.json while it runs, so its own CLI writes the
         entry when it is on the PATH; the file is the fallback */
      write: async (url, key) => {
        const viaCli = await claudeCli(['mcp', 'remove', '--scope', 'user', CONNECTION_NAME])
          .catch(() => null)
          .then(() =>
            claudeCli([
              'mcp',
              'add',
              '--transport',
              'http',
              '--scope',
              'user',
              CONNECTION_NAME,
              url,
              '--header',
              `Authorization: Bearer ${key}`,
            ]),
          )
          .then(
            () => true,
            () => false,
          )
        if (!viaCli) await changeFile(join(home, '.claude.json'), (text) => withClaudeEntry(text, url, key))
      },
    },
    {
      id: 'codex',
      label: 'Codex',
      file: join(home, '.codex', 'config.toml'),
      present: () => existsSync(join(home, '.codex')),
      write: (url, key) => changeFile(join(home, '.codex', 'config.toml'), (text) => withCodexEntry(text, url, key)),
    },
    ...FILE_AGENT_IDS.map((id) => ({
      id,
      label: FILE_AGENTS[id].name,
      file: agentFile(id),
      present: () => agentPresent(id),
      write: (url: string, key: string) => writeFileAgent(id, url, key),
    })),
  ]
}

export async function connectAgents(auth: Auth): Promise<void> {
  const key = await auth.key()
  if (!key) {
    void vscode.window.showWarningMessage('Doodle: sign in first.')
    return
  }
  const url = `${serverUrl()}/mcp`
  const items = targets().map((target) => ({
    label: target.label,
    description: target.present() ? 'installed' : 'not found',
    detail: target.file.replace(homedir(), '~'),
    picked: target.present(),
    target,
  }))
  const picked = await vscode.window.showQuickPick(items, {
    title: 'Connect coding agents to Doodle',
    placeHolder: `Adds one "doodle" entry, signed in as you, to each file. The old file stays beside it as ${BACKUP_SUFFIX}`,
    canPickMany: true,
    ignoreFocusOut: true,
  })
  if (!picked?.length) return
  const done: string[] = []
  for (const { target } of picked) {
    try {
      await target.write(url, key)
      done.push(target.label)
    } catch (err) {
      void vscode.window.showErrorMessage(`Doodle: could not update ${target.file}: ${(err as Error).message}`)
    }
  }
  if (done.length)
    void vscode.window.showInformationMessage(
      `Doodle: connected ${done.join(', ')}. Restart a running agent session to pick it up.`,
    )
}

/** What to tell a coding agent to work on a canvas. */
export function agentPrompt(canvas: { id: string; name: string }): string {
  return `Use the Doodle MCP server to work on the Doodle canvas "${canvas.name}" (canvas_id: ${canvas.id}, ${canvasUrl(canvas.id)}). Call get_guide and get_canvas first, then `
}
