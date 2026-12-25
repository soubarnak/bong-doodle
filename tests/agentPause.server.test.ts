import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import WebSocket from 'ws'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { AgentTask, Canvas, Presence } from '../shared/types.ts'
import { Client, sharedServer, type Server } from './harness.ts'

/** A person on the canvas pauses an outside agent: it may read and say how it stands, and
 *  every change it asks for is refused until someone lets it go on. */

let server: Server
let owner: Client
let key: string
let canvas: Canvas
let mcp: McpClient

async function call(name: string, args: Record<string, unknown>, agent_name = 'Claude') {
  const result = (await mcp.callTool({ name, arguments: { agent_name, canvas_id: canvas.id, ...args } })) as {
    isError?: boolean
    content: { text?: string }[]
  }
  return { failed: !!result.isError, text: result.content[0]?.text ?? '' }
}

/** What the room shows someone joining now. */
async function room() {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`, { headers: { Cookie: owner.header() } })
  await new Promise((resolve) => ws.once('open', resolve))
  const joined = new Promise<string>((resolve) => ws.once('message', (raw) => resolve(String(raw))))
  ws.send(JSON.stringify({ type: 'join', canvasId: canvas.id, clientId: 'pause-1', name: 'Ada', kind: 'user' }))
  const { presences, tasks } = JSON.parse(await joined) as { presences: Presence[]; tasks: AgentTask[] }
  ws.close()
  return { agent: presences.find((p) => p.name === 'Claude'), task: tasks.find((task) => task.agentName === 'Claude') }
}

beforeAll(async () => {
  server = await sharedServer()
  owner = await new Client(server).signUp('agent-pause@test.dev', 'Ada')
  key = (await (await owner.post('/api/agent-keys', { name: 'pause' })).json()).secret
  canvas = await (await owner.post('/api/canvases', { name: 'Pause' })).json()
  mcp = new McpClient({ name: 'pause-test', version: '1.0.0' })
  await mcp.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', server.base), {
      requestInit: { headers: { authorization: `Bearer ${key}` } },
    }),
  )
}, 120_000)

afterAll(async () => {
  await mcp?.close()
  await server?.stop()
})

it('refuses a paused agent’s changes, and takes them again once it is resumed', async () => {
  expect((await call('set_status', { status: 'Building the header' })).failed).toBe(false)
  const { task } = await room()
  const pause = `/api/canvases/${canvas.id}/cards/${task!.id}/pause`

  const stranger = await new Client(server).signUp('agent-pause-stranger@test.dev', 'Eve')
  expect((await stranger.post(pause, { paused: true })).status).toBeGreaterThanOrEqual(403)
  expect((await owner.post(pause, { paused: true })).status).toBe(200)
  expect((await room()).agent?.paused).toBe(true)

  const refused = await call('create_frame', { name: 'Header', html: '<p>hi</p>' })
  expect(refused.failed).toBe(true)
  expect(refused.text).toMatch(/paused you.*Nothing was changed/)
  expect((await call('get_canvas', {})).failed).toBe(false)
  expect((await call('set_status', { status: 'Waiting for you' })).failed).toBe(false)
  /* only the agent that was paused is held back */
  expect((await call('create_frame', { name: 'Footer', html: '<p>hi</p>' }, 'Codex')).failed).toBe(false)

  expect((await owner.post(pause, { paused: false })).status).toBe(200)
  expect((await room()).agent?.paused).toBeUndefined()
  expect((await call('create_frame', { name: 'Header', html: '<p>hi</p>' })).failed).toBe(false)
})

it('files each version with what its author was doing', async () => {
  const created = JSON.parse((await call('create_frame', { name: 'Card', html: '<p>one</p>' })).text) as {
    frame: { id: string }
  }
  const frame_id = created.frame.id
  await call('set_status', { status: 'Trying a warmer palette' })
  await call('set_frame_html', { frame_id, html: '<p>two</p>' })
  await call('set_status', { status: 'Going back to blue' })
  await call('set_frame_html', { frame_id, html: '<p>three</p>' })
  await server.settleWrites()
  const versions = await (await owner.get(`/api/frames/${frame_id}/versions`)).json()
  expect(versions[0]).toMatchObject({ savedBy: 'Claude', why: 'Trying a warmer palette' })
})
