// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { FrameProblems } from '../src/components/frame/FrameProblems'
import { noteRested } from '../src/lib/restedFrames'
import { useStore } from '../src/lib/store'

let root: Root
let host: HTMLElement
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  noteRested('f1', false)
})

const show = (props: Partial<Parameters<typeof FrameProblems>[0]>) =>
  act(async () => root.render(<FrameProblems frameId="f1" problems={[]} missing={[]} inert={false} {...props} />))

it('says nothing about a frame that is well', async () => {
  await show({})
  expect(host.textContent).toBe('')
})

it('leads with the script that did not load, counts the rest and selects the layer that needs a picture', async () => {
  await show({
    problems: [
      { kind: 'error', detail: 'THREE is not defined' },
      { kind: 'load', detail: 'https://cdn.example/three.js' },
    ],
    missing: [{ kind: 'picture', detail: 'https://img.example/a.png', selector: '#photo' }],
  })
  expect(host.textContent).toBe('A script did not load: cdn.example/three.js+2')
  await act(async () => host.querySelector('button')!.click())
  const fix = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Select it to choose another')!
  await act(async () => fix.click())
  expect(useStore.getState().selectedElement).toEqual({ frameId: 'f1', selector: '#photo' })
})

it('says that a frame’s 3D is standing still', async () => {
  await show({})
  await act(async () => noteRested('f1', true))
  expect(host.textContent).toContain('3D is standing still')
})

it('says so where the browser cannot draw 3D, and keeps other script errors as they are', async () => {
  /* happy-dom gives no WebGL context */
  await show({ problems: [{ kind: 'error', detail: 'Error: Error creating WebGL context.' }] })
  expect(host.textContent).toBe('3D needs graphics acceleration. Turn it on in your browser’s or computer’s settings.')
  await show({ problems: [{ kind: 'error', detail: 'THREE is not defined' }] })
  expect(host.textContent).toContain('THREE is not defined')
})
