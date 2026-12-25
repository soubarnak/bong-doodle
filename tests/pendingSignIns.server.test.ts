import { afterAll, beforeAll, expect, it } from 'vitest'
import { Client, startServer, type Server } from './harness.ts'

/* A sign-in on its way from the browser to the program that asked for it outlives a restart
   (server/pendingSignIns.ts), and so does the name an agent gave (server/mcp/clients.ts). */

let server: Server
let owner: Client

beforeAll(async () => {
  server = await startServer()
  owner = await new Client(server).signUp('pending@test.dev', 'Ana')
}, 70_000)
afterAll(() => server?.stop())

const exchange = (code: string) =>
  fetch(`${server.base}/editor/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })

it('keeps a sign-in code through a restart, and redeems it once', async () => {
  const answer = (await (
    await owner.post('/api/editor/connect', {
      redirect: 'vscode://bongbetic.bong-doodle/auth',
      state: 'a'.repeat(32),
    })
  ).json()) as {
    url: string
  }
  const code = new URL(answer.url).searchParams.get('code')!
  await server.stop({ keepData: true })
  server = await startServer({}, server.dataDir)
  expect((await exchange(code)).status).toBe(200)
  expect((await exchange(code)).status).toBe(400)
}, 90_000)

it('still knows which program an agent key belongs to after a restart', async () => {
  const { secret } = (await (await owner.post('/api/agent-keys', { name: 'laptop' })).json()) as { secret: string }
  const { id: canvasId } = (await (await owner.post('/api/canvases', { name: 'Work' })).json()) as { id: string }
  const rpc = async (method: string, params: object) =>
    (
      await fetch(`${server.base}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
    ).json()
  await rpc('initialize', {
    protocolVersion: '2025-03-26',
    /* only a client that says it shows cards gets one beside a tool's answer */
    capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
    clientInfo: { name: 'some-new-client', version: '1.0.0' },
  })
  const cardOf = async () =>
    (
      (await rpc('tools/call', { name: 'get_canvas', arguments: { canvas_id: canvasId } })) as {
        result: { structuredContent?: unknown }
      }
    ).result.structuredContent
  expect(await cardOf()).toBeDefined()
  await server.stop({ keepData: true })
  server = await startServer({}, server.dataDir)
  expect(await cardOf()).toBeDefined()
}, 90_000)
