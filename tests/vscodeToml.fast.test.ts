import { describe, expect, it } from 'vitest'
import { tableName, withoutTable } from '../vscode-extension/src/toml.ts'

/* The editor extension rewrites only Doodle's table of Codex's config.toml
   (vscode-extension/src/toml.ts): every way a person may have spelt its
   header has to be found, or a second table makes the file invalid. */

describe('tableName', () => {
  it('reads every spelling of a header', () => {
    expect(tableName('[mcp_servers.doodle]')).toBe('mcp_servers.doodle')
    expect(tableName('[mcp_servers.doodle]   # added by hand')).toBe('mcp_servers.doodle')
    expect(tableName('[mcp_servers."doodle"]')).toBe('mcp_servers.doodle')
    expect(tableName("[ mcp_servers . 'doodle' . env ]")).toBe('mcp_servers.doodle.env')
    expect(tableName('[[mcp_servers.doodle]]')).toBe('mcp_servers.doodle')
  })

  it('is null for anything that is not a header', () => {
    for (const line of ['url = "x"', 'args = ["a", "b"]', '# [mcp_servers.doodle]', '', 'x = [1]'])
      expect(tableName(line), line).toBeNull()
  })
})

describe('withoutTable', () => {
  it('drops the table and its sub-tables, whatever its header looks like, and keeps the rest', () => {
    const text = [
      'model = "gpt-5"',
      '',
      '[mcp_servers."doodle"] # mine',
      'url = "old"',
      '',
      '[mcp_servers.doodle.env]',
      'A = "1"',
      '',
      '[mcp_servers.other]',
      'command = "x"',
      '',
    ].join('\n')
    expect(withoutTable(text, 'mcp_servers.doodle')).toBe(
      ['model = "gpt-5"', '', '[mcp_servers.other]', 'command = "x"'].join('\n'),
    )
  })

  it('leaves a file without the table as it was', () => {
    expect(withoutTable('a = 1\n\n[b]\nc = 2\n\n', 'mcp_servers.doodle')).toBe('a = 1\n\n[b]\nc = 2')
  })
})
