// @vitest-environment happy-dom
import { act, Suspense } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { lazyPart } from '../src/lib/lazyPart'
import { reloadOnStaleBuild } from '../src/lib/staleBuild'

let container: HTMLDivElement
let root: Root
const online = vi.spyOn(navigator, 'onLine', 'get')

beforeEach(() => {
  sessionStorage.clear()
  online.mockReturnValue(true)
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(() => act(() => root.unmount()))

function Panel({ name }: { name: string }) {
  return <p>{name}</p>
}

it('draws the part once its file is here, fetching it once', async () => {
  const load = vi.fn(async () => ({ Panel }))
  const Part = lazyPart(load, 'Panel')
  expect(load).not.toHaveBeenCalled()
  Part.preload()
  await act(async () =>
    root.render(
      <Suspense fallback="waiting">
        <Part name="Import" />
        <Part name="Export" />
      </Suspense>,
    ),
  )
  await vi.waitFor(() => expect(container.textContent).toBe('ImportExport'))
  expect(load).toHaveBeenCalledTimes(1)
})

it('asks again when the connection is back', async () => {
  online.mockReturnValue(false)
  const load = vi.fn(async () => ({ Panel })).mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const Part = lazyPart(load, 'Panel')
  await act(async () =>
    root.render(
      <Suspense fallback="waiting">
        <Part name="Import" />
      </Suspense>,
    ),
  )
  expect(container.textContent).toBe('waiting')
  online.mockReturnValue(true)
  await act(async () => void window.dispatchEvent(new Event('online')))
  await vi.waitFor(() => expect(container.textContent).toBe('Import'))
})

it('loads the page again when an update took a file away, and only once in a row', () => {
  const reload = vi.fn()
  reloadOnStaleBuild(reload)
  const missing = () => {
    const event = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }
  online.mockReturnValue(false)
  expect(missing()).toBe(false)
  online.mockReturnValue(true)
  expect(missing()).toBe(true)
  expect(missing()).toBe(false)
  expect(reload).toHaveBeenCalledTimes(1)
})
