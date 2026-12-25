// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { Canvas, Frame, FrameVersion } from '../shared/types'

/** The history of a frame says why each version was made, and shows one beside another. */

const version = (id: string, html: string, why?: string): FrameVersion => ({
  id,
  frameId: 'f1',
  canvasId: 'c1',
  html,
  width: 400,
  height: 300,
  savedBy: 'Claude',
  savedByKind: 'agent',
  savedAt: 1,
  htmlBytes: html.length,
  why,
})
const versions = [version('b', '<p>blue</p>', 'Trying blue'), version('a', '<p>red</p>')]

vi.mock('../src/lib/api', () => ({
  api: {
    frameVersions: () => Promise.resolve(versions),
    frameVersion: (_: string, id: string) => Promise.resolve(versions.find((v) => v.id === id)),
  },
  errorMessage: String,
}))

const { useStore } = await import('../src/lib/store')
const { FrameHistoryModal } = await import('../src/components/FrameHistoryModal')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('compares a version with the current design', async () => {
  const frame = { id: 'f1', name: 'Card', html: '<p>now</p>', width: 400, height: 300, updatedBy: 'Ada', updatedAt: 2 }
  useStore.setState({ canvas: { id: 'c1', name: 'C', frames: [frame] } as unknown as Canvas })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<FrameHistoryModal frame={frame as Frame} onClose={() => {}} />))
  const press = (label: string) =>
    act(async () => {
      const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
      found!.click()
    })
  const shown = () => [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('srcdoc'))

  await press('Trying blue')
  expect(shown()).toEqual(['<p>blue</p>'])
  await press('Compare')
  expect(shown()).toEqual(['<p>blue</p>', '<p>now</p>'])
  await press('Back')
  expect(shown()).toEqual(['<p>blue</p>'])
  act(() => root.unmount())
})
