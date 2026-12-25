import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { ConnectionCheck, ConnectionTest } from '../shared/connectionCheck.ts'
import { listAgentKeys } from './agentKeys.ts'
import { getUserName } from './auth.ts'
import { FRAME_PREVIEW_URI } from './chatgptApp.ts'
import { buildMcpServer } from './mcp.ts'
import { listMcpConnections } from './mcpConnections.ts'

/* "Test connection" in Connect AI: the calls an agent makes first, made through the same tools as
   this person and with no network in between. So a failure here is the server's or the account's,
   and a pass leaves only the agent's own settings to look at. */

/** How many canvases to look through for a frame to draw. */
const CANVASES_TRIED = 5

type ToolResult = { isError?: boolean; content: { type: string; text?: string; mimeType?: string }[] }

const textOf = (result: ToolResult) => result.content.find((part) => part.type === 'text')?.text ?? ''

async function connectedAgent(userId: string): Promise<ConnectionCheck> {
  const [clients, keys] = await Promise.all([listMcpConnections(userId), listAgentKeys(userId)])
  const newest = [...clients].sort((a, b) => b.lastUsedAt - a.lastUsedAt)[0]
  const name = newest?.name ?? keys[0]?.name
  return name ? { id: 'signIn', state: 'passed', detail: name } : { id: 'signIn', state: 'failed' }
}

export async function testConnection(userId: string): Promise<ConnectionTest> {
  const server = buildMcpServer(await getUserName(userId), userId, 'connection-test')
  const client = new Client({ name: 'connection-test', version: '1.0.0' })
  const [mine, theirs] = InMemoryTransport.createLinkedPair()
  await server.connect(theirs)
  await client.connect(mine)
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args })) as ToolResult

  /** Any throw is that check's failure, so one broken part still lets the others report. */
  const check = async (id: ConnectionCheck['id'], run: () => Promise<Omit<ConnectionCheck, 'id'>>) => {
    try {
      return { id, ...(await run()) }
    } catch (error) {
      return { id, state: 'failed' as const, detail: error instanceof Error ? error.message : String(error) }
    }
  }

  try {
    let canvasIds: string[] = []
    const signIn = await connectedAgent(userId)
    const canvases = await check('canvases', async () => {
      const listed = await call('list_canvases')
      if (listed.isError) return { state: 'failed', detail: textOf(listed) }
      canvasIds = (JSON.parse(textOf(listed)) as { id: string }[]).map((canvas) => canvas.id)
      return { state: 'passed', detail: String(canvasIds.length) }
    })
    const preview = await check('preview', async () => {
      for (const canvas_id of canvasIds.slice(0, CANVASES_TRIED)) {
        const layout = await call('get_canvas', { canvas_id, view: 'layout' })
        if (layout.isError) continue
        const [frame] = (JSON.parse(textOf(layout)) as { frames?: { id: string; name: string }[] }).frames ?? []
        if (!frame) continue
        const shot = await call('get_frame_screenshot', { frame_id: frame.id })
        return shot.isError || !shot.content.some((part) => part.type === 'image')
          ? { state: 'failed', detail: textOf(shot) }
          : { state: 'passed', detail: frame.name }
      }
      return { state: 'skipped' }
    })
    const card = await check('card', async () => {
      const { contents } = await client.readResource({ uri: FRAME_PREVIEW_URI })
      const [page] = contents
      return { state: page && 'text' in page && page.text ? 'passed' : 'failed' }
    })
    return { checks: [signIn, canvases, preview, card] }
  } finally {
    await client.close()
    await server.close()
  }
}
