import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withDefaultHeaders } from '../server/defaultHeaders.ts'
import { EDITOR_EMBED_TICKET_PATH } from '../shared/editorConnect.ts'
import { Client, sharedServer, type Server } from './harness.ts'

/* What a limited agent key is refused, at every door an agent key opens. */

let server: Server
let owner: Client
let canvasId = ''

interface Minted {
  id: string
  secret: string
  access: string
  expiresAt: number | null
}

const mint = async (limits: Record<string, unknown> = {}) =>
  (await (await owner.post('/api/agent-keys', { name: 'limited', ...limits })).json()) as Minted

async function mcp(secret: string, method: string, params?: unknown) {
  const res = await fetch(`${server.base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  return { status: res.status, text: await res.text() }
}

const toolNames = async (secret: string) =>
  [...(await mcp(secret, 'tools/list')).text.matchAll(/"name":"([a-z_]+)"/g)].map((match) => match[1])

const makeFrame = (secret: string) =>
  fetch(`${server.base}/api/v1/canvases/${canvasId}/frames?name=Hero&width=800&height=600`, {
    method: 'POST',
    headers: withDefaultHeaders({ Authorization: `Bearer ${secret}`, 'Content-Type': 'text/html' }),
    body: '<p>Hello</p>',
  })

const embedTicket = (secret: string) =>
  fetch(`${server.base}${EDITOR_EMBED_TICKET_PATH}`, { method: 'POST', headers: { Authorization: `Bearer ${secret}` } })

beforeAll(async () => {
  server = await sharedServer()
  owner = await new Client(server).signUp('key-limits@test.dev', 'Owner')
  canvasId = ((await (await owner.post('/api/canvases', { name: 'Limits' })).json()) as { id: string }).id
}, 70_000)

afterAll(() => server?.stop())

describe('agent key limits', () => {
  it('leaves a key without limits as it was', async () => {
    const key = await mint()
    expect(key).toMatchObject({ access: 'full', expiresAt: null })
    expect(await toolNames(key.secret)).toEqual(expect.arrayContaining(['get_canvas', 'create_frame', 'delete_frame']))
    expect((await makeFrame(key.secret)).ok).toBe(true)
    expect((await embedTicket(key.secret)).status).toBe(200)
  })

  it('gives a look-only key nothing that writes', async () => {
    const { secret } = await mint({ access: 'read' })
    const names = await toolNames(secret)
    expect(names).toEqual(expect.arrayContaining(['get_canvas', 'get_frame', 'list_canvases']))
    expect(
      names.filter((name) => /^(create|set|update|edit|append|delete|move|import|upload)_/.test(name ?? '')),
    ).toEqual([])
    const call = await mcp(secret, 'tools/call', { name: 'create_canvas', arguments: { name: 'No', agent_name: 'T' } })
    expect(call.text).toMatch(/not found/i)
    const refused = await makeFrame(secret)
    expect(refused.status).toBe(403)
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('forbidden')
    /* the editor's views would carry the whole account */
    expect((await embedTicket(secret)).status).toBe(403)
  })

  it('lets a no-delete key write and not delete', async () => {
    const { secret } = await mint({ access: 'no-delete' })
    const names = await toolNames(secret)
    expect(names).toEqual(expect.arrayContaining(['create_frame', 'edit_frame_html']))
    expect(names.filter((name) => name?.startsWith('delete_'))).toEqual([])
    expect((await makeFrame(secret)).ok).toBe(true)
    expect((await embedTicket(secret)).status).toBe(403)
  })

  it('stops at the end date', async () => {
    const key = await mint({ days: 7 })
    expect(key.expiresAt! - Date.now()).toBeGreaterThan(6 * 86_400_000)
    expect((await mcp(key.secret, 'tools/list')).status).toBe(200)
    expect((await embedTicket(key.secret)).status).toBe(403)
  })

  it('refuses a limit it does not know', async () => {
    expect((await owner.post('/api/agent-keys', { name: 'x', access: 'admin' })).status).toBe(400)
    expect((await owner.post('/api/agent-keys', { name: 'x', days: 5000 })).status).toBe(400)
  })
})
