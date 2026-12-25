import { expect, it } from 'vitest'
import { runInNewContext } from 'node:vm'
import { claimsCards, embedsPreview, framePreviewHtml } from '../server/chatgptApp.ts'
import { INSTRUCTIONS } from '../server/mcp/instructions.ts'
import { DOOP_GUIDE } from '../server/guide.ts'

it('recognizes Doodle Desktop and retains legacy clients', () => {
  for (const name of ['Doodle for Claude Desktop', 'Doodle for Claude Desktop']) expect(embedsPreview(name)).toBe(true)
})

it('reads from initialize whether a client shows cards', () => {
  const ui = (value: unknown) => ({ extensions: { 'io.modelcontextprotocol/ui': value } })
  expect(claimsCards(ui({ mimeTypes: ['text/html;profile=mcp-app'] }))).toBe(true)
  expect(claimsCards(ui({ mimeTypes: ['text/plain'] }))).toBe(false)
  expect(claimsCards(ui({}))).toBe(false)
  for (const none of [undefined, null, {}, { extensions: {} }]) expect(claimsCards(none)).toBe(false)
})

it('introduces Doodle to agents and preview users', () => {
  expect(INSTRUCTIONS + DOOP_GUIDE + framePreviewHtml()).not.toMatch(/\bDoodle\b/)
})

it('renders a delayed globals event and handles results without previews', () => {
  const root = { innerHTML: '', textContent: '', querySelectorAll: () => [] }
  const listeners: Record<string, (event: unknown) => void> = {}
  const window = {
    parent: { postMessage() {} },
    addEventListener(name: string, listener: (event: unknown) => void) {
      listeners[name] = listener
    },
  }
  runInNewContext(framePreviewHtml().split('<script>')[1]!.split('</script>')[0]!, {
    document: { getElementById: () => root },
    window,
    setTimeout() {},
  })
  listeners.message!({
    source: window.parent,
    data: { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { content: [] } },
  })
  expect(root.textContent).toContain('No preview')
  const toolOutput = { canvas: { name: 'Example', url: 'https://example.com' }, frames: [] }
  listeners['openai:set_globals']!({ detail: { globals: { toolOutput } } })
  expect(root.innerHTML).toContain('Example')
})
