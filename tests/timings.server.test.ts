import { afterAll, beforeAll, expect, it } from 'vitest'
import { Client, openSignUps, startServer, type Server } from './harness.ts'
import type { TimingReport } from '../shared/timings.ts'

let server: Server
let boss: Client
let alice: Client

beforeAll(async () => {
  server = await startServer({ ADMIN_EMAILS: 'boss@test.dev' })
  await openSignUps(server)
  boss = new Client(server)
  alice = new Client(server)
  await boss.signUp('boss@test.dev', 'Boss')
  await alice.signUp('alice@test.dev', 'Alice')
}, 70_000)
afterAll(() => server?.stop())

it('counts requests by route, without the ids in them, for an admin only', async () => {
  const canvas = await (await alice.post('/api/canvases', { name: 'Timed' })).json()
  await alice.patch(`/api/canvases/${canvas.id}`, { name: 'Timed again' })
  await alice.patch(`/api/canvases/${canvas.id}`, { name: 'And again' })

  const report = (await (await boss.get('/api/admin/timings')).json()) as TimingReport
  const row = report.rows.find((r) => r.name === 'PATCH /api/canvases/:id')!
  expect(row).toMatchObject({ kind: 'save', count: 2 })
  expect(row.median).toBeLessThanOrEqual(row.p95)
  expect(row.p95).toBeLessThanOrEqual(row.slowest)
  expect(JSON.stringify(report)).not.toContain(canvas.id)

  expect((await alice.get('/api/admin/timings')).status).toBe(404)
})
