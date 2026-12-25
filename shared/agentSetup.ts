import table from './agentSetup.json' with { type: 'json' }

/* How each coding agent that keeps its MCP servers in a JSON file is told about this server. One table for
   the three places that set an agent up: the Connect AI dialog (which shows the entry), the editor extension
   (which writes it signed in) and the desktop app (desktop/src-tauri/src/json_agents.rs reads the same file).
   Codex, Mistral Vibe and Claude Code have writers of their own: TOML files and a command line. */

export interface FileAgent {
  name: string
  /** its settings file, from the home folder */
  file: string
  /** any of these in the home folder says the agent is installed */
  installed: string[]
  /** where in the file its servers are listed */
  section: string[]
  /** a deeper list newer versions of the agent use; an existing file that has it gets the entry there */
  nested?: string
  /** the field that holds the server's address */
  address: string
  /** what an entry needs besides the address */
  fields?: Record<string, string>
  /** what it needs besides those when it signs in with a key instead of the browser */
  withKey?: Record<string, boolean>
}

export type FileAgentId = keyof typeof table

export const FILE_AGENTS: Record<FileAgentId, FileAgent> = table

export const isFileAgent = (id: string): id is FileAgentId => Object.hasOwn(table, id)

/** The one name every agent knows this server by. */
export const CONNECTION_NAME = 'doodle'

/** The entry for one agent. Without a key the agent signs in through the browser by itself. */
function agentEntry(id: FileAgentId, url: string, key?: string): Record<string, unknown> {
  const agent = FILE_AGENTS[id]
  return {
    ...agent.fields,
    [agent.address]: url,
    ...(key && { ...agent.withKey, headers: { Authorization: `Bearer ${key}` } }),
  }
}

/** What to paste into an empty settings file. */
export function agentConfig(id: FileAgentId, url: string): string {
  let config: Record<string, unknown> = { [CONNECTION_NAME]: agentEntry(id, url) }
  for (const name of [...FILE_AGENTS[id].section].reverse()) config = { [name]: config }
  return JSON.stringify(config, null, 2)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An agent's settings with this server added, everything else as it was. `former` is an entry's old name: one
 *  for the same address goes, so the agent doesn't list the server twice. Throws a sentence for the person
 *  when the text can't be edited safely. */
export function withAgentEntry(id: FileAgentId, text: string, url: string, former: string, key?: string): string {
  const agent = FILE_AGENTS[id]
  let config: unknown
  try {
    config = text.trim() ? JSON.parse(text) : {}
  } catch {
    /* comments and trailing commas are allowed in some of these files, and rewriting would lose them */
    throw new Error(`${agent.name}'s settings file has comments or a mistake in it, so it was left as it is.`)
  }
  if (!isRecord(config))
    throw new Error(`${agent.name}'s settings file is not a list of settings, so it was left as it is.`)
  let servers = config
  const path = [...agent.section]
  const first = path.reduce<unknown>((at, name) => (isRecord(at) ? at[name] : undefined), config)
  if (agent.nested && isRecord(first) && isRecord(first[agent.nested])) path.push(agent.nested)
  for (const name of path) {
    const next = servers[name] ?? {}
    if (!isRecord(next)) throw new Error(`${agent.name}'s settings file has a "${name}" that is not a list of servers.`)
    servers[name] = next
    servers = next
  }
  const old = servers[former]
  if (isRecord(old) && old[agent.address] === url) delete servers[former]
  servers[CONNECTION_NAME] = agentEntry(id, url, key)
  return `${JSON.stringify(config, null, 2)}\n`
}

/** Links that make an app ask its person to add this server. */
export function agentInstallLink(id: string, url: string): string | null {
  const config = encodeURIComponent(JSON.stringify({ url }))
  if (id === 'kiro') return `https://kiro.dev/launch/mcp/add?name=${CONNECTION_NAME}&config=${config}`
  if (id === 'vscode')
    return `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: CONNECTION_NAME, type: 'http', url }))}`
  return null
}
