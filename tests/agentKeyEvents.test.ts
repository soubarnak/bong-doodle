import { expect, it, vi } from 'vitest'
import { createAgentKey, verifyAgentKey } from '../server/agentKeys.ts'
import { extensions } from '../server/extensions.ts'
import { capture } from '../server/analytics.ts'

vi.mock('../server/db/index.ts', async () => {
  const { migratedPglite } = await import('./support/pgliteSnapshot.ts')
  const { drizzle } = await import('drizzle-orm/pglite')
  const schema = await import('../server/db/schema.ts')
  return { db: drizzle(await migratedPglite(), { schema }) }
})
vi.mock('../server/analytics.ts', () => ({ capture: vi.fn() }))

it('only reports an issued key when configured, without any key material', async () => {
  const before = extensions.splice(0)
  try {
    expect(await createAgentKey('u1', 'first')).not.toBeNull()
    expect(capture).not.toHaveBeenCalled()

    extensions.push({ id: 'events', agentConnectionEvent: 'agent_connected' })
    expect(await createAgentKey('u1', 'second')).not.toBeNull()
    expect(vi.mocked(capture).mock.calls).toEqual([['u1', 'agent_connected', { kind: 'key' }]])

    for (let n = 2; n < 25; n++) await createAgentKey('u1', 'another')
    vi.mocked(capture).mockClear()
    expect(await createAgentKey('u1', 'over limit')).toBeNull()
    expect(capture).not.toHaveBeenCalled()
  } finally {
    extensions.splice(0, extensions.length, ...before)
  }
})

it('turns an expired key away, and reads a limit it does not know as look only', async () => {
  const over = await createAgentKey('u2', 'over', { expiresAt: Date.now() - 1 })
  expect(await verifyAgentKey(over!.secret)).toBeNull()
  const lasting = await createAgentKey('u2', 'lasting', { access: 'no-delete', expiresAt: Date.now() + 60_000 })
  expect(await verifyAgentKey(lasting!.secret)).toMatchObject({ userId: 'u2', access: 'no-delete' })
  const later = await createAgentKey('u2', 'later', { access: 'one-canvas' as 'read' })
  expect(await verifyAgentKey(later!.secret)).toMatchObject({ access: 'read' })
})
