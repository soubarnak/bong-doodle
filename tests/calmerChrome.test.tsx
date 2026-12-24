// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CanvasMeta, ClientCanvas } from '../shared/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  listCanvases: vi.fn<() => Promise<CanvasMeta[]>>(),
  listWorkspaces: vi.fn<() => Promise<{ workspaces: [] }>>(),
  listFolders: vi.fn<() => Promise<{ folders: [] }>>(),
}))

vi.mock('../src/lib/navigate', () => ({ navigate: vi.fn() }))
vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() }, openSupportChat: vi.fn() }))
vi.mock('../src/lib/auth', () => ({
  authClient: {
    useSession: () => ({ data: { user: { id: 'u1', name: 'Taylor Doe', email: 't@example.com', image: null } } }),
  },
}))
vi.mock('../src/lib/ws', () => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  sendWs: vi.fn(),
}))
vi.mock('../src/lib/editorSession', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/editorSession')>()
  return {
    ...actual,
    openEditorSession: () => ({ dispose: () => {} }),
  }
})
vi.mock('../src/lib/me', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/me')>()
  return {
    ...actual,
    useMe: () => null,
  }
})
vi.mock('../src/lib/customFonts', () => ({ loadCanvasFonts: vi.fn() }))
vi.mock('../src/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      listCanvases: mocks.listCanvases,
      listWorkspaces: mocks.listWorkspaces,
      listFolders: mocks.listFolders,
    },
  }
})

// Stub heavy editor surfaces so CanvasPage renders its real TopBar cleanly in happy-dom.
vi.mock('../src/components/Stage', () => ({ Stage: () => <div data-testid="stage" /> }))
vi.mock('../src/components/LayersPanel', () => ({
  LayersPanel: () => null,
  LayersRailToggle: () => null,
}))
vi.mock('../src/components/ActivityPanel', () => ({ ActivityPanel: () => null }))
vi.mock('../src/components/Inspector', () => ({ Inspector: () => null }))
vi.mock('../src/components/ElementPanel', () => ({ ElementPanel: () => null }))
vi.mock('../src/components/PagePanel', () => ({ PagePanel: () => null }))
vi.mock('../src/components/FrameTemplatesPanel', () => ({ FrameTemplatesPanel: () => null }))
vi.mock('../src/components/SideRail', () => ({ SideRail: () => null, MobilePanelTabs: () => null }))
vi.mock('../src/components/WorkingNow', () => ({ WorkingNow: () => null }))
vi.mock('../src/components/Onboarding', () => ({ Onboarding: () => null }))
vi.mock('../src/components/AccessBanner', () => ({ AccessBanner: () => null }))
vi.mock('../src/components/CardFailureNotices', () => ({ CardFailureNotices: () => null }))
vi.mock('../src/components/MobileGuestSheet', () => ({ MobileGuestSheet: () => null }))
vi.mock('../src/components/ModelPicker', () => ({ ModelPicker: () => null }))
vi.mock('../src/components/NativeAppPromo', () => ({
  NativeAppCard: () => null,
  IosAppPrompt: () => null,
}))
vi.mock('../src/components/StarCard', () => ({ StarCard: () => null }))
vi.mock('../src/components/FramePreview', () => ({
  FramePreview: () => <div data-testid="frame-preview" />,
  FrameThumb: () => <div data-testid="frame-thumb" />,
}))
vi.mock('../src/hooks/use-onboarding', () => ({
  useOnboardingAsk: () => ({ pending: false, survey: null }),
}))
vi.mock('../src/hooks/use-user-events', () => ({
  useUserEvents: () => {},
}))

import { AppRail } from '../src/components/AppRail'
import { CanvasPage } from '../src/pages/CanvasPage'
import { Home } from '../src/pages/Home'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { useStore } from '../src/lib/store'
import { useRailSections } from '../src/lib/railSections'

let container: HTMLDivElement
let root: Root

function makeCanvasMeta(overrides: Partial<CanvasMeta> = {}): CanvasMeta {
  return {
    id: 'canvas-1',
    name: 'Homepage Redesign',
    ownerId: 'u1',
    workspaceId: undefined,
    folderId: undefined,
    shared: false,
    updatedAt: Date.now() - 60_000,
    createdAt: Date.now() - 120_000,
    previewFrameId: undefined,
    fitPreview: false,
    agents: [],
    people: [{ id: 'u1', name: 'Taylor Doe', image: undefined }],
    ...overrides,
  } as CanvasMeta
}

function makeClientCanvas(id: string): ClientCanvas {
  return {
    id,
    name: 'Quiet Editor',
    access: 'edit',
    frames: [],
    pages: [{ id: 'page-1', name: 'Page 1' }],
    createdAt: Date.now() - 120_000,
    updatedAt: Date.now() - 60_000,
  } as unknown as ClientCanvas
}

function flush() {
  return act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  localStorage.clear()
  useRailSections.setState({ folded: [] })
  mocks.listCanvases.mockReset().mockResolvedValue([makeCanvasMeta()])
  mocks.listWorkspaces.mockReset().mockResolvedValue({ workspaces: [] })
  mocks.listFolders.mockReset().mockResolvedValue({ folders: [] })

  // happy-dom lacks matchMedia by default or needs a predictable desktop width
  window.innerWidth = 1440
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
  }

  useStore.getState().setCanvas(null)
  useStore.getState().setPresences([])
  useStore.getState().setCanvasNotFound(false)

  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})

it('test_ac3_canvas_id_copy_is_not_standalone_top_bar_badge', async () => {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <CanvasPage canvasId="canvas-123" userId="u1" />
      </TooltipProvider>,
    )
  })
  await act(async () => {
    useStore.getState().setCanvas(makeClientCanvas('canvas-123'))
  })
  await flush()

  const standaloneIdBadge = container.querySelector('[aria-label="Canvas id"]')
  expect(standaloneIdBadge).toBeNull()
})

it('test_ac3_connect_ai_is_compact_when_agent_connected', async () => {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <CanvasPage canvasId="canvas-123" userId="u1" />
      </TooltipProvider>,
    )
  })
  await act(async () => {
    useStore.getState().setCanvas(makeClientCanvas('canvas-123'))
    useStore.getState().setPresences([
      {
        clientId: 'agent-1',
        name: 'Claude Code',
        color: '#2563eb',
        kind: 'agent',
        status: 'Working',
      },
    ])
  })
  await flush()

  const buttons = Array.from(container.querySelectorAll('button'))
  const fullConnectAiButton = buttons.find((b) => b.textContent?.trim() === 'Connect AI')
  expect(fullConnectAiButton).toBeUndefined()
})

it('test_ac4_app_rail_groups_community_automations_integrations', async () => {
  await act(async () => {
    root.render(<AppRail active="all" canvases={[]} workspaces={[]} />)
  })
  await flush()

  const topLevelLabels = ['Community', 'Automations', 'Integrations']
  const visibleRows = topLevelLabels.filter((label) =>
    Array.from(container.querySelectorAll('aside button, aside a')).some((el) => el.textContent?.trim() === label),
  )
  expect(visibleRows).toEqual([])
})

it('test_ac5_home_renders_recent_canvases_before_hero', async () => {
  await act(async () => {
    root.render(<Home />)
  })
  await flush()

  const hero = container.querySelector('[data-slot="home-hero"]')
  expect(hero).not.toBeNull()

  const canvasTitle = Array.from(container.querySelectorAll('div, span, button')).find(
    (el) => el.textContent?.trim() === 'Homepage Redesign',
  )
  expect(canvasTitle).toBeDefined()

  const order = canvasTitle!.compareDocumentPosition(hero!)
  expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})
