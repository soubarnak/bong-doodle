// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const sdk = { capture: vi.fn(), identify: vi.fn(), reset: vi.fn() }
const open = vi.fn(() => true)
vi.mock('../src/lib/posthogClient', () => ({ posthog: sdk, openSupportChat: open }))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it('replays what happened before the SDK arrived, in order and with the time it happened', async () => {
  vi.stubEnv('VITE_POSTHOG_KEY', 'test-key')
  const { posthog, openSupportChat } = await import('../src/lib/posthog')
  const before = Date.now()
  posthog.identify('u1', { name: 'Ada' })
  posthog.capture('first', { a: 1 })
  expect(sdk.capture).not.toHaveBeenCalled()
  expect(openSupportChat()).toBe(false)

  await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(1))
  const [event, properties, options] = sdk.capture.mock.calls[0]!
  expect([event, properties]).toEqual(['first', { a: 1 }])
  expect(options.timestamp.getTime()).toBeGreaterThanOrEqual(before)
  expect(sdk.identify.mock.invocationCallOrder[0]).toBeLessThan(sdk.capture.mock.invocationCallOrder[0]!)

  posthog.capture('second')
  expect(sdk.capture).toHaveBeenLastCalledWith('second', undefined, undefined)
  expect(openSupportChat()).toBe(true)
})

it('never loads the SDK in a build without a key', async () => {
  vi.stubEnv('VITE_POSTHOG_KEY', '')
  const { posthog } = await import('../src/lib/posthog')
  posthog.capture('event')
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(sdk.capture).not.toHaveBeenCalled()
})
