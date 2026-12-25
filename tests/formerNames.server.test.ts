import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { Client, startServer, type Server } from './harness.ts'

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
    await before.stop({ keepData: true })
    server = await startServer({}, before.dataDir)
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
})
