import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SelfCheckResult } from '../shared/selfCheck.ts'
import { Client, openSignUps, startServer, type Server } from './harness.ts'

async function report(server: Server): Promise<Record<string, SelfCheckResult>> {
  await openSignUps(server)
  const boss = new Client(server)
  await boss.signUp('boss@test.dev', 'Boss')
  const { checks } = (await (await boss.post('/api/admin/self-check', {})).json()) as { checks: SelfCheckResult[] }
  return Object.fromEntries(checks.map((check) => [check.id, check]))
}

describe('self-check', () => {
  let server: Server
  beforeAll(async () => {
    server = await startServer({ ADMIN_EMAILS: 'boss@test.dev' })
  }, 70_000)
  afterAll(() => server?.stop())

  it('finds a server that is reached directly in order, and says what is not set', async () => {
    const checks = await report(server)
    for (const id of ['address', 'live', 'agents', 'database', 'storage'])
      expect(checks[id]).toMatchObject({ state: 'ok' })
    expect(checks.email).toMatchObject({ state: 'warn', reason: 'email-off' })
    expect(checks.signups).toMatchObject({ state: 'warn', reason: 'signups-open' })
  })

  it('is for admins only', async () => {
    const alice = new Client(server)
    await alice.signUp('alice@test.dev', 'Alice')
    expect((await alice.post('/api/admin/self-check', {})).status).toBe(404)
  })
})

describe('self-check behind a proxy', () => {
  let server: Server
  let proxy: http.Server
  let target = ''
  beforeAll(async () => {
    /* passes requests on under its own host name, and drops live connections */
    proxy = http.createServer((req, res) => {
      const { port } = new URL(target)
      const onward = http.request(
        { host: '127.0.0.1', port, path: req.url, method: req.method, headers: { ...req.headers, host: 'inside:80' } },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers)
          answer.pipe(res)
        },
      )
      req.pipe(onward)
    })
    proxy.on('upgrade', (_req, socket) => socket.end('HTTP/1.1 426 Upgrade Required\r\n\r\n'))
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve))
    const front = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`
    server = await startServer({ ADMIN_EMAILS: 'boss@test.dev', BETTER_AUTH_URL: front })
    target = server.base
  }, 70_000)
  afterAll(async () => {
    await server?.stop()
    proxy?.close()
  })

  it('says that live updates are blocked and that agents are sent elsewhere', async () => {
    const checks = await report(server)
    expect(checks.address).toMatchObject({ state: 'ok' })
    expect(checks.live).toMatchObject({ state: 'fail', reason: 'live-blocked' })
    expect(checks.agents).toMatchObject({ state: 'fail', reason: 'agents-address' })
  })
})
