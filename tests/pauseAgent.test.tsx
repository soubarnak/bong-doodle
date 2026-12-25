// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { AgentTask, Canvas, Presence } from '../shared/types'

/** An outside agent at work has a Pause button on its line in the Activity panel. */

const mocks = vi.hoisted(() => ({ pauseAgent: vi.fn(() => Promise.resolve({})) }))
vi.mock('../src/lib/api', () => ({
  api: { pauseAgent: mocks.pauseAgent, canvasActivity: () => Promise.resolve([]) },
  ApiError: class ApiError extends Error {},
}))
vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() } }))
vi.mock('../src/lib/auth', () => ({ authClient: { useSession: () => ({ data: { user: { id: 'alice' } } }) } }))
vi.mock('../src/components/ChatPanel', () => ({ ChatPanel: () => null }))
vi.mock('../src/components/MemoryPanel', () => ({ MemoryPanel: () => null }))

const { useStore } = await import('../src/lib/store')
const { RecentTaskRow } = await import('../src/components/ActivityPanel')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('pauses the agent, then offers to resume it', async () => {
  const task = { id: 't1', agentName: 'Claude', agentKey: 'mcp:a', status: 'Building', startedAt: 1 } as AgentTask
  const agent = { clientId: 'agent:mcp:a', name: 'Claude', color: '#111', kind: 'agent', agentKey: 'mcp:a' } as Presence
  useStore.setState({
    canvas: { id: 'c1', name: 'Canvas', frames: [] } as unknown as Canvas,
    presences: { [agent.clientId]: agent },
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<RecentTaskRow task={task} />))
  const button = () => [...host.querySelectorAll('button')].find((b) => /^(Pause|Resume)$/.test(b.textContent ?? ''))!

  act(() => button().click())
  expect(mocks.pauseAgent).toHaveBeenLastCalledWith('c1', 't1', true)
  act(() => useStore.getState().upsertPresence({ ...agent, paused: true }))
  expect(button().textContent).toBe('Resume')
  act(() => button().click())
  expect(mocks.pauseAgent).toHaveBeenLastCalledWith('c1', 't1', false)
  act(() => root.unmount())
})
