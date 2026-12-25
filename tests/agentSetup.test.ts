import { chmodSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { agentConfig, agentInstallLink, FILE_AGENTS, withAgentEntry, type FileAgentId } from '../shared/agentSetup.ts'
import { FORMER_CONNECTION_NAME } from '../shared/formerNames.ts'
import { BACKUP_SUFFIX, changeFile, withClaudeEntry, withCodexEntry } from '../vscode-extension/src/agentFiles.ts'

const URL_ = 'https://doodle.example/mcp'
const read = (text: string) => JSON.parse(text) as Record<string, Record<string, Record<string, unknown>>>

describe('agents that keep their servers in a JSON file', () => {
  it('gives Antigravity the field and file its documentation names', () => {
    expect(FILE_AGENTS.antigravity.file).toBe('.gemini/config/mcp_config.json')
    expect(JSON.parse(agentConfig('antigravity', URL_))).toEqual({ mcpServers: { doodle: { serverUrl: URL_ } } })
  })

  it.each(Object.keys(FILE_AGENTS) as FileAgentId[])('adds one entry for %s and keeps the rest', (id) => {
    const { section, address } = FILE_AGENTS[id]
    const before = { theme: 'dark', [section[0]!]: { other: { command: 'x' } } }
    const once = withAgentEntry(id, JSON.stringify(before), URL_, FORMER_CONNECTION_NAME, 'dpk_1')
    const after = read(once)
    expect(after.theme).toBe('dark')
    expect(after[section[0]!]!.other).toEqual({ command: 'x' })
    expect(after[section[0]!]!.doodle).toMatchObject({ [address]: URL_, headers: { Authorization: 'Bearer dpk_1' } })
    expect(withAgentEntry(id, once, URL_, FORMER_CONNECTION_NAME, 'dpk_1')).toBe(once)
  })

  it('replaces the entry under the former name only when it is for the same server', () => {
    const same = JSON.stringify({ mcpServers: { [FORMER_CONNECTION_NAME]: { url: URL_ } } })
    expect(Object.keys(read(withAgentEntry('kiro', same, URL_, FORMER_CONNECTION_NAME)).mcpServers!)).toEqual([
      'doodle',
    ])
    const other = JSON.stringify({ mcpServers: { [FORMER_CONNECTION_NAME]: { url: 'https://else.example/mcp' } } })
    expect(Object.keys(read(withAgentEntry('kiro', other, URL_, FORMER_CONNECTION_NAME)).mcpServers!)).toHaveLength(2)
  })

  it('refuses a file it can’t rewrite without loss', () => {
    expect(() => withAgentEntry('gemini', '{ // mine\n}', URL_, FORMER_CONNECTION_NAME)).toThrow(/left as it is/)
    expect(() => withAgentEntry('gemini', '{"mcpServers":[]}', URL_, FORMER_CONNECTION_NAME)).toThrow(/mcpServers/)
  })

  it('writes to OpenCode’s newer list when the file has one', () => {
    const after = read(withAgentEntry('opencode', '{"mcp":{"servers":{}}}', URL_, FORMER_CONNECTION_NAME))
    expect(after.mcp!.servers!.doodle).toEqual({ type: 'remote', url: URL_ })
  })

  it('makes the links that open VS Code and Kiro', () => {
    const vscode = agentInstallLink('vscode', URL_)!
    expect(vscode.startsWith('vscode:mcp/install?')).toBe(true)
    expect(JSON.parse(decodeURIComponent(vscode.split('?')[1]!))).toEqual({ name: 'doodle', type: 'http', url: URL_ })
    expect(JSON.parse(new URL(agentInstallLink('kiro', URL_)!).searchParams.get('config')!)).toEqual({ url: URL_ })
    expect(agentInstallLink('windsurf', URL_)).toBeNull()
  })
})

describe('the editor extension’s writer', () => {
  const folder = () => mkdtempSync(join(tmpdir(), 'agent-files-'))

  it('keeps the file as it was beside the changed one', async () => {
    const file = join(folder(), 'mcp.json')
    writeFileSync(file, 'one')
    await changeFile(file, (text) => `${text}two`)
    expect(readFileSync(file, 'utf8')).toBe('onetwo')
    expect(readFileSync(file + BACKUP_SUFFIX, 'utf8')).toBe('one')
  })

  it('changes what a linked settings file points at', async () => {
    const dir = folder()
    writeFileSync(join(dir, 'real.json'), 'one')
    symlinkSync(join(dir, 'real.json'), join(dir, 'link.json'))
    await changeFile(join(dir, 'link.json'), () => 'two')
    expect(readFileSync(join(dir, 'real.json'), 'utf8')).toBe('two')
  })

  it('leaves the file alone when the edit fails', async () => {
    const file = join(folder(), 'mcp.json')
    writeFileSync(file, 'mine')
    chmodSync(file, 0o600)
    await expect(
      changeFile(file, () => {
        throw new Error('no')
      }),
    ).rejects.toThrow('no')
    expect(readFileSync(file, 'utf8')).toBe('mine')
  })

  it('replaces the former entries of Codex and Claude Code', () => {
    const toml = `model = "x"\n\n[mcp_servers.${FORMER_CONNECTION_NAME}]\nurl = "${URL_}"\n\n[mcp_servers.other]\nurl = "https://o"\n`
    const codex = withCodexEntry(toml, URL_, 'dpk_1')
    expect(codex).not.toContain(`[mcp_servers.${FORMER_CONNECTION_NAME}]`)
    expect(codex).toContain('[mcp_servers.other]')
    expect(codex).toContain('model = "x"')
    expect(withCodexEntry(codex, URL_, 'dpk_1')).toBe(codex)
    const claude = read(
      withClaudeEntry(JSON.stringify({ mcpServers: { [FORMER_CONNECTION_NAME]: { url: URL_ } } }), URL_, 'k'),
    )
    expect(Object.keys(claude.mcpServers!)).toEqual(['doodle'])
  })
})
