import { afterAll, beforeAll, expect, it } from 'vitest'
import type { AgentLogEntry } from '../shared/agentLog.ts'
import { Client, startServer, type Server } from './harness.ts'

/* Deletes, sign-offs and the rest that an agent makes stay readable by its owner, and by nobody else. */

let server: Server
let owner: Client
let secret = ''
let canvasId = ''

async function call(name: string, args: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${server.base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  return res.text()
}

const log = async (client: Client) => (await (await client.get('/api/agent-log')).json()) as AgentLogEntry[]

async function newFrame(name: string): Promise<string> {
  const res = await owner.post(`/api/canvases/${canvasId}/frames`, { name, x: 0, y: 0, width: 400, height: 300 })
  return ((await res.json()) as { id: string }).id
}

beforeAll(async () => {
  server = await startServer()
  owner = await new Client(server).signUp('agent-log@test.dev', 'Owner')
  secret = ((await (await owner.post('/api/agent-keys', { name: 'k' })).json()) as { secret: string }).secret
  canvasId = ((await (await owner.post('/api/canvases', { name: 'Shop' })).json()) as { id: string }).id
}, 70_000)

afterAll(() => server?.stop())

it('keeps what an agent did after the canvas it did it on is gone', async () => {
  const hero = await newFrame('Hero')
  const footer = await newFrame('Footer')
  await call('set_frame_approval', { frame_id: hero, status: 'approved', agent_name: 'Claude' })
  await call('delete_frame', { frame_id: footer, agent_name: 'Claude' })
  /* what failed or only read leaves no line */
  await call('delete_frame', { frame_id: 'nothere', agent_name: 'Claude' })
  await call('get_canvas', { canvas_id: canvasId, agent_name: 'Claude' })
  await call('delete_canvas', { canvas_id: canvasId, name: 'Shop' })

  const lines = await log(owner)
  expect(lines.map(({ tool, subject, canvasName }) => ({ tool, subject, canvasName }))).toEqual([
    { tool: 'delete_canvas', subject: 'Shop', canvasName: 'Shop' },
    { tool: 'delete_frame', subject: 'Footer', canvasName: 'Shop' },
    { tool: 'set_frame_approval', subject: 'Hero', canvasName: 'Shop' },
  ])
  expect(lines[1]).toMatchObject({ agent: 'Claude', canvasId })
  expect(lines[2]!.detail).toBe('approved')

  expect(await log(await new Client(server).signUp('agent-log-other@test.dev', 'Other'))).toEqual([])
  expect((await fetch(`${server.base}/api/agent-log`)).status).toBe(401)
})

it('names what an agent deletes when the server has not read the canvas in yet', async () => {
  canvasId = ((await (await owner.post('/api/canvases', { name: 'Archive' })).json()) as { id: string }).id
  const old = await newFrame('Old page')
  await server.settleWrites()
  await server.stop({ keepData: true })
  server = await startServer({}, server.dataDir)

  expect(await call('delete_frame', { frame_id: old, agent_name: 'Claude' })).not.toContain('isError')
  await server.stop({ keepData: true })
  server = await startServer({}, server.dataDir)
  expect(await call('delete_canvas', { canvas_id: canvasId, name: 'Archive' })).not.toContain('isError')

  expect(
    (await log(owner)).slice(0, 2).map(({ tool, subject, canvasName }) => ({ tool, subject, canvasName })),
  ).toEqual([
    { tool: 'delete_canvas', subject: 'Archive', canvasName: 'Archive' },
    { tool: 'delete_frame', subject: 'Old page', canvasName: 'Archive' },
  ])
}, 60_000)
