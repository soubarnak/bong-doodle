import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { Client, startServer, type Server } from './harness.ts'

const OLD_HTML = '<main data-doop-id="hero"><h1 data-doop-id="t">We say doop</h1></main>'
const NEW_HTML = '<main data-doodle-id="hero"><h1 data-doodle-id="t">We say doop</h1></main>'

/* What a server's database holds from before the rename, read back by this version. */
describe('data written under the former name', () => {
  let server: Server
  let owner: Client
  let canvasId: string

  beforeAll(async () => {
    const before = await startServer()
    const first = await new Client(before).signUp('former-names@test.dev', 'Owner')
    canvasId = (await (await first.post('/api/canvases', { name: 'Old work' })).json()).id
    const [user] = (await before.sql(`SELECT id FROM "user" WHERE email = 'former-names@test.dev'`)) as { id: string }[]
    await before.sql(
      `INSERT INTO agent_overrides (scope, role_id, disabled, blurb, updated_by, updated_at)
       VALUES ('user:${user!.id}', 'doop', false, 'Our generalist', '${user!.id}', 1)`,
    )
    await before.sql(
      `INSERT INTO tasks (id, canvas_id, agent_name, color, status, started_at, ended_at, auto, pipeline)
       VALUES ('old-task', '${canvasId}', 'Doop', '#000000', 'Drew a page', 1, 2, false, 'doop,ux')`,
    )
    await before.sql(
      `INSERT INTO activity (id, canvas_id, actor_name, actor_kind, actor_color, message, at)
       VALUES ('old-line', '${canvasId}', 'Doop', 'agent', '#000000', 'drew a page', 3)`,
    )
    await before.sql(
      `INSERT INTO frames (id, canvas_id, name, x, y, width, height, html, created_at, updated_at, updated_by)
       VALUES ('old-frame', '${canvasId}', 'Old frame', 0, 0, 400, 300, '${OLD_HTML}', 1, 1, 'Owner')`,
    )
    await before.stop({ keepData: true })
    server = await startServer({ DOOP_AGENT_MODEL: 'old-setting' }, before.dataDir)
    owner = new Client(server)
    owner.cookies = first.cookies
  }, 90_000)

  afterAll(() => server?.stop())

  it('shows an old task and its line in the activity as the default agent’s', async () => {
    const tasks = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${server.port}/ws`, { headers: { Cookie: owner.header() } })
      ws.on('error', reject)
      ws.on('open', () =>
        ws.send(JSON.stringify({ type: 'join', canvasId, clientId: 'former', name: 'Owner', kind: 'user' })),
      )
      ws.on('message', (data) => {
        const message = JSON.parse(String(data))
        if (message.type !== 'init') return
        ws.close()
        resolve(message.tasks)
      })
    })
    expect(tasks).toEqual([
      expect.objectContaining({ id: 'old-task', agentName: 'Doodle', pipeline: ['doodle', 'ux'] }),
    ])
    const activity = await (await owner.get(`/api/canvases/${canvasId}/activity`)).json()
    expect(JSON.stringify(activity)).toContain('"actorName":"Doodle"')
    expect(JSON.stringify(activity)).not.toContain('Doop')
  })

  it('keeps a team’s edits to the default agent, and resets them for good', async () => {
    const builtIn = async () =>
      (await (await owner.get('/api/agents/builtin')).json()).find((agent: { id: string }) => agent.id === 'doodle')
    expect(await builtIn()).toMatchObject({ blurb: 'Our generalist', edited: true })
    expect((await owner.delete('/api/agents/builtin/doodle')).status).toBe(200)
    expect(await builtIn()).toMatchObject({ edited: false })
    expect(await server.sql(`SELECT * FROM agent_overrides`)).toEqual([])
  })

  it('reads an old design in the names the code uses, and leaves its row alone until it is saved', async () => {
    const { frames } = await (await owner.get(`/api/canvases/${canvasId}`)).json()
    const old = frames.find((frame: { id: string }) => frame.id === 'old-frame')
    expect(old.html ?? (await (await owner.get('/api/frames/old-frame')).json()).html).toBe(NEW_HTML)
    const stored = async () => (await server.sql(`SELECT html FROM frames WHERE id = 'old-frame'`))[0]!.html
    expect(await stored()).toBe(OLD_HTML)

    const saved = await owner.patch('/api/frames/old-frame', { html: OLD_HTML.replace('We say', 'They say') })
    expect(saved.status).toBe(200)
    await expect.poll(stored, { timeout: 10_000 }).toBe(NEW_HTML.replace('We say', 'They say'))
  })

  it('answers an agent that was set up before the rename', async () => {
    const { secret } = await (await owner.post('/api/agent-keys', { name: 'Old agent' })).json()
    const call = async (name: string, args: object) => {
      const res = await fetch(`${server.base}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      })
      return (await res.json()).result as { isError?: boolean; content: { text: string }[] }
    }
    const guide = await call('get_guide', { topic: 'doop-instructions' })
    expect(guide.isError).not.toBe(true)
    expect(guide).toEqual(await call('get_guide', { topic: 'doodle-instructions' }))
    const frame = await call('get_frame', { canvas_id: canvasId, frame_id: 'old-frame' })
    expect(JSON.stringify(frame)).toContain('data-doodle-id')
    const edited = await call('edit_frame_html', {
      canvas_id: canvasId,
      frame_id: 'old-frame',
      agent_name: 'Codex',
      old_str: '<h1 data-doop-id="t">',
      new_str: '<h1 data-doop-id="t" style="color:red">',
    })
    expect(edited.isError, JSON.stringify(edited)).not.toBe(true)
  })

  it('still serves the sync script’s upload address with old marks in the page', async () => {
    const key = await (await owner.post(`/api/canvases/${canvasId}/sync-keys`, { name: 'Site' })).json()
    const res = await fetch(`${server.base}/ingest/${key.secret}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page: '/old', title: 'Old', width: 800, height: 600, html: `<body>${OLD_HTML}</body>` }),
    })
    expect(res.status).toBe(200)
    const [row] = await server.sql(`SELECT html FROM frames WHERE sync_marker IS NOT NULL OR html LIKE '%sync-page%'`)
    expect(row?.html ?? '').not.toContain('data-doop-')
  })
})
