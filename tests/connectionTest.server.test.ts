import { afterAll, beforeAll, expect, it } from 'vitest'
import type { ConnectionTest } from '../shared/connectionCheck'
import { Client, startServer, type Server } from './harness.ts'

/* Connect AI's "Test connection": what an agent's first calls would find. */

let server: Server
let owner: Client

beforeAll(async () => {
  server = await startServer()
  owner = await new Client(server).signUp('connection-test@test.dev', 'Ana')
}, 70_000)
afterAll(() => server?.stop())

const test = async () => (await (await owner.post('/api/mcp-connections/test')).json()) as ConnectionTest
const stateOf = (result: ConnectionTest, id: string) => result.checks.find((check) => check.id === id)

it('needs a signed-in person', async () => {
  expect((await new Client(server).post('/api/mcp-connections/test')).status).toBe(401)
})

it('says that no agent is signed in, and has nothing to draw, before there is one', async () => {
  const result = await test()
  expect(result.checks.map((check) => check.id)).toEqual(['signIn', 'canvases', 'preview', 'card'])
  expect(stateOf(result, 'signIn')).toEqual({ id: 'signIn', state: 'failed' })
  expect(stateOf(result, 'canvases')?.state).toBe('passed')
  expect(stateOf(result, 'preview')?.state).toBe('skipped')
  expect(stateOf(result, 'card')?.state).toBe('passed')
})

it('names the agent that can sign in and counts the canvases it would see', async () => {
  await owner.post('/api/agent-keys', { name: 'night-shift' })
  const before = Number(stateOf(await test(), 'canvases')?.detail)
  await owner.post('/api/canvases', { name: 'Second' })
  const result = await test()
  expect(stateOf(result, 'signIn')).toEqual({ id: 'signIn', state: 'passed', detail: 'night-shift' })
  expect(stateOf(result, 'canvases')?.detail).toBe(String(before + 1))
})
