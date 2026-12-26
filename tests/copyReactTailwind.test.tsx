// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Frame } from '../shared/types'
import { ElementContextMenu } from '../src/components/ElementContextMenu'
import { Inspector } from '../src/components/Inspector'
import { ContextMenu, ContextMenuTrigger } from '../src/components/ui/context-menu'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { htmlToReact } from '../src/lib/htmlToReact'
import { htmlToTailwind } from '../src/lib/htmlToTailwind'
import { useStore } from '../src/lib/store'

vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SAMPLE_HTML = '<div id="layer" class="card" style="display: flex; padding: 16px;"><span>Hello</span></div>'

function makeFrame(html = SAMPLE_HTML): Frame {
  return {
    id: 'f1',
    canvasId: 'c1',
    name: 'Card',
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    html,
    createdAt: 1,
    updatedAt: 2,
    updatedBy: 'Designer',
  }
}

function findButton(container: HTMLElement, pattern: RegExp): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('button')].find((btn) => {
    const label = btn.getAttribute('aria-label') ?? ''
    const title = btn.getAttribute('title') ?? ''
    const text = btn.textContent ?? ''
    return pattern.test(text) || pattern.test(label) || pattern.test(title)
  })
}

function findMenuItem(pattern: RegExp): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    pattern.test(item.textContent ?? ''),
  )
}

async function openCopySubmenuIfNeeded(pattern: RegExp): Promise<HTMLElement | undefined> {
  const direct = findMenuItem(pattern)
  if (direct) return direct
  const trigger = findMenuItem(/copy\/paste as/i)
  if (!trigger) return undefined
  await act(async () => {
    trigger.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    trigger.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }))
    trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    trigger.focus()
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  })
  return findMenuItem(pattern)
}

describe('Copy as React and Copy as Tailwind', () => {
  let root: Root
  let container: HTMLDivElement
  let writeText: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>
  let priorStore: ReturnType<typeof useStore.getState>

  beforeEach(() => {
    priorStore = useStore.getState()
    writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    useStore.setState(priorStore, true)
    vi.restoreAllMocks()
  })

  it('test_ac13_inspector_copy_as_react_and_tailwind', async () => {
    const frame = makeFrame()
    useStore.getState().setCanvas({
      id: 'c1',
      name: 'Canvas',
      frames: [frame],
      createdAt: 1,
      updatedAt: 2,
    })

    await act(async () => {
      root.render(
        <TooltipProvider>
          <Inspector frame={frame} />
        </TooltipProvider>,
      )
    })

    const copyReactBtn = findButton(container, /copy as react/i)
    const copyTailwindBtn = findButton(container, /copy as tailwind/i)

    expect(copyReactBtn, 'expected Inspector to expose a "Copy as React" button').toBeDefined()
    expect(copyTailwindBtn, 'expected Inspector to expose a "Copy as Tailwind" button').toBeDefined()

    await act(async () => {
      copyReactBtn!.click()
    })
    expect(writeText).toHaveBeenCalledWith(htmlToReact(frame.html))

    writeText.mockClear()

    await act(async () => {
      copyTailwindBtn!.click()
    })
    expect(writeText).toHaveBeenCalledWith(htmlToTailwind(frame.html))
  })

  it('test_ac14_element_context_menu_copy_as_react_and_tailwind', async () => {
    const frame = makeFrame()
    useStore.getState().setCanvas({
      id: 'c1',
      name: 'Canvas',
      frames: [frame],
      createdAt: 1,
      updatedAt: 2,
    })

    const parseSpy = vi.spyOn(DOMParser.prototype, 'parseFromString')

    await act(async () => {
      root.render(
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div data-layer>Layer</div>
          </ContextMenuTrigger>
          <ElementContextMenu frame={frame} selector="#layer" />
        </ContextMenu>,
      )
    })

    expect(parseSpy, 'closed ElementContextMenu must not parse frame HTML').not.toHaveBeenCalled()

    await act(async () => {
      container
        .querySelector('[data-layer]')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    })

    const reactItem = await openCopySubmenuIfNeeded(/copy as react/i)
    expect(reactItem, 'expected ElementContextMenu to expose a "Copy as React" menu item').toBeDefined()

    await act(async () => {
      reactItem!.click()
    })

    const expectedReact = htmlToReact(
      '<div id="layer" class="card" style="display: flex; padding: 16px;"><span>Hello</span></div>',
    )
    expect(writeText).toHaveBeenCalledWith(expectedReact)

    writeText.mockClear()

    await act(async () => {
      container
        .querySelector('[data-layer]')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    })

    const tailwindItem = await openCopySubmenuIfNeeded(/copy as tailwind/i)
    expect(tailwindItem, 'expected ElementContextMenu to expose a "Copy as Tailwind" menu item').toBeDefined()

    await act(async () => {
      tailwindItem!.click()
    })

    const expectedTailwind = htmlToTailwind(
      '<div id="layer" class="card" style="display: flex; padding: 16px;"><span>Hello</span></div>',
    )
    expect(writeText).toHaveBeenCalledWith(expectedTailwind)
  })
})
