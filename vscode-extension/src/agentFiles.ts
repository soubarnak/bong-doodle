import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { CONNECTION_NAME, FILE_AGENTS, withAgentEntry, type FileAgentId } from '../../shared/agentSetup.ts'
import { FORMER_CONNECTION_NAME } from '../../shared/formerNames.ts'
import { tableName, withoutTable } from './toml.ts'

/* Writing the `doodle` entry into other agents' settings files. Each change keeps the file as it was beside it
   (<name>.before-doodle), touches one entry, and leaves the file alone when it can't be edited safely. */

/** Added to a settings file's own name for the copy made before each change; the desktop app uses the same. */
export const BACKUP_SUFFIX = '.before-doodle'

export async function changeFile(file: string, edit: (text: string) => string): Promise<void> {
  /* a settings file kept in a dotfiles folder is a link: change what it points at, not the link */
  const target = existsSync(file) ? await realpath(file) : file
  const before = existsSync(target) ? await readFile(target, 'utf8') : ''
  const after = edit(before)
  if (after === before) return
  await mkdir(dirname(target), { recursive: true })
  if (before) await copyFile(target, `${file}${BACKUP_SUFFIX}`)
  const written = `${target}.doodle-new`
  await writeFile(written, after, { mode: 0o600 })
  await rename(written, target)
}

export const agentFile = (id: FileAgentId): string => join(homedir(), FILE_AGENTS[id].file)

export const agentPresent = (id: FileAgentId): boolean =>
  FILE_AGENTS[id].installed.some((path) => existsSync(join(homedir(), path)))

export const writeFileAgent = (id: FileAgentId, url: string, key: string): Promise<void> =>
  changeFile(agentFile(id), (text) => withAgentEntry(id, text, url, FORMER_CONNECTION_NAME, key))

/** Claude Code's own settings, for when its command isn't there to write them. */
export const withClaudeEntry = (text: string, url: string, key: string): string => {
  const config = (text.trim() ? JSON.parse(text) : {}) as { mcpServers?: Record<string, { url?: string }> }
  const servers = { ...config.mcpServers }
  if (servers[FORMER_CONNECTION_NAME]?.url === url) delete servers[FORMER_CONNECTION_NAME]
  const entry = { type: 'http', url, headers: { Authorization: `Bearer ${key}` } }
  return `${JSON.stringify({ ...config, mcpServers: { ...servers, [CONNECTION_NAME]: entry } }, null, 2)}\n`
}

/** Codex's config.toml with the [mcp_servers.doodle] table (and its sub-tables) replaced or appended. */
export function withCodexEntry(text: string, url: string, key: string): string {
  const former = `mcp_servers.${FORMER_CONNECTION_NAME}`
  const table = [
    `[mcp_servers.${CONNECTION_NAME}]`,
    `url = ${JSON.stringify(url)}`,
    `http_headers = { Authorization = ${JSON.stringify(`Bearer ${key}`)} }`,
    '',
  ].join('\n')
  let body = withoutTable(text, `mcp_servers.${CONNECTION_NAME}`)
  if (tableUrl(body, former) === url) body = withoutTable(body, former)
  return `${body ? `${body}\n\n` : ''}${table}`
}

/** The address a table of config.toml points at. */
function tableUrl(text: string, table: string): string | undefined {
  let inside = false
  for (const line of text.split('\n')) {
    const header = tableName(line)
    if (header !== null) inside = header === table
    const url = inside && line.match(/^\s*url\s*=\s*["']([^"']*)["']/)?.[1]
    if (url) return url
  }
  return undefined
}
