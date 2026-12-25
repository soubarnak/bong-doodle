// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  capture: vi.fn(),
  native: false,
  desktop: false,
  addToDesktop: vi.fn(),
  testConnection: vi.fn(),
}))
vi.mock('../src/lib/shell', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/shell')>()),
  isDesktopShell: () => mocks.desktop,
}))
vi.mock('../src/lib/claudeConnection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/claudeConnection')>()),
  canAddToClaudeDesktop: () => mocks.native,
  addToClaudeDesktop: mocks.addToDesktop,
}))
vi.mock('../src/lib/navigate', () => ({ navigate: mocks.navigate }))
vi.mock('../src/lib/posthog', () => ({ posthog: { capture: mocks.capture } }))
vi.mock('../src/lib/store', () => ({
  useStore: (select: (s: { presences: Record<string, never> }) => unknown) => select({ presences: {} }),
}))
vi.mock('../src/lib/api', () => ({ api: { testMcpConnection: mocks.testConnection } }))
import { ConnectModal } from '../src/components/ConnectModal'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let container: HTMLDivElement
const onClose = vi.fn()
const buttons = () => Array.from(document.body.querySelectorAll('button'))
const button = (label: string) => buttons().find((b) => b.textContent?.trim() === label)
const click = (label: string) =>
  act(async () => {
    const b = button(label)
    if (!b) throw new Error(`no button "${label}"`)
    b.click()
  })
/* a row on the picker opens that agent's steps */
const pickAgent = (name: string) =>
  act(async () => {
    buttons()
      .find((b) => b.dataset.slot === 'choice-row' && b.textContent?.includes(name))!
      .click()
  })
const text = () => document.body.textContent ?? ''

const mount = async (canvasId?: string) => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<ConnectModal canvasId={canvasId} onClose={onClose} />))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.native = false
  mocks.desktop = false
  vi.stubGlobal('location', new URL('http://localhost:4301'))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

it('opens on the agent picker and walks to an agent’s own steps and back', async () => {
  await mount('c1')
  expect(text()).toContain('Choose your agent')
  expect(text()).not.toContain('Connect your plan')
  expect(buttons().filter((b) => b.dataset.slot === 'choice-row')).toHaveLength(15)

  await pickAgent('Codex')
  expect(mocks.capture).toHaveBeenCalledWith('connect_ai_agent_chosen', { agent: 'codex' })
  expect(text()).toContain('Connect Codex')
  expect(text()).toContain(`codex mcp add doodle --url ${location.origin}/mcp`)
  expect(text()).toContain('Work on Doodle canvas c1.')
  expect(text()).toContain('listening for Codex')

  await click('Back')
  expect(text()).toContain('Choose your agent')

  await pickAgent('Mistral Vibe')
  expect(mocks.capture).toHaveBeenCalledWith('connect_ai_agent_chosen', { agent: 'vibe' })
  expect(text()).toContain('Connect Mistral Vibe')
  expect(text()).toContain(`vibe mcp add doodle --url ${location.origin}/mcp`)
  expect(text()).toContain('/mcp login doodle')
  expect(text()).toContain('listening for Mistral Vibe')

  await click('Back')
  expect(text()).toContain('Choose your agent')
})

it('shows Claude Code’s command plus the sign-in step', async () => {
  await mount('c1')
  await pickAgent('Claude Code')
  expect(text()).toContain('Connect Claude Code')
  expect(text()).toContain(`claude mcp add --transport http doodle "${location.origin}/mcp"`)
  expect(text()).toContain('/mcp')
  await click('Done')
  expect(onClose).toHaveBeenCalledOnce()
})

it('switches the generic MCP screen between browser sign-in and an agent key', async () => {
  await mount('c1')
  await pickAgent('Other MCP client')
  expect(button('Sign in with a browser')?.getAttribute('aria-pressed')).toBe('true')
  expect(text()).toContain('"mcpServers"')
  expect(text()).not.toContain('Bearer dpk_')

  await click('Agent key (headless)')
  expect(text()).toContain('"Authorization": "Bearer dpk_…"')
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  await click('Open Settings → Agent keys')
  expect(open).toHaveBeenCalledWith('/settings?pane=keys', '_blank', 'noopener')
  expect(mocks.navigate).not.toHaveBeenCalled()
})

it('opens Agent keys in place in the desktop app, coming back to the canvas', async () => {
  mocks.desktop = true
  await mount('c1')
  await pickAgent('Headless agent or server')
  await click('Open Settings → Agent keys')
  expect(mocks.navigate).toHaveBeenCalledWith('/settings?pane=keys&from=%2Fc%2Fc1')
})

it('lists automations as their own agent, straight to the agent-key steps', async () => {
  await mount('c1')
  await pickAgent('Headless agent or server')
  expect(text()).toContain('Connect Headless agent or server')
  expect(text()).toContain('"Authorization": "Bearer dpk_…"')
  expect(button('Sign in with a browser')).toBeUndefined()
  expect(text()).toContain('Work on Doodle canvas c1.')
})

it('skips the canvas prompt and the arrival status when opened without a canvas', async () => {
  await mount()
  await pickAgent('Claude Code')
  expect(text()).not.toContain('Work on Doodle canvas')
  expect(text()).not.toContain('listening for')
  expect(text()).toContain('Open a canvas and tell the agent to work on it')
})

it('explains the local desktop path and keeps file installation as a collapsed fallback', async () => {
  await mount('desktop-canvas')
  await pickAgent('Add Doodle to Claude')
  expect(button('Desktop app')?.getAttribute('aria-pressed')).toBe('true')
  const download = document.querySelector<HTMLAnchorElement>('a[download="doodle.mcpb"]')
  expect(download?.getAttribute('href')).toBe('/claude-extension/doodle.mcpb')
  expect(download?.closest('[data-slot="disclosure"] > [data-state]')?.getAttribute('data-state')).toBe('closed')
  expect(text()).toContain('Doodle server URL')
  expect(text()).toContain(`${location.origin}/mcp`)
  expect(text()).toContain('Work on Doodle canvas desktop-canvas.')
  expect(text()).toContain('Install Extension')

  await click('Connect online')
  expect(document.querySelector('a[download]')).toBeNull()
  expect(text()).toContain('publicly reachable HTTPS server')
  expect(document.querySelector('a[href*="claude.ai"]')).toBeNull()
  await click('Desktop app')
  expect(document.querySelector('a[download="doodle.mcpb"]')).not.toBeNull()
})

it('defaults to a prefilled Add to Claude link on hosted Doodle, without a download', async () => {
  vi.stubGlobal('location', new URL('https://design.example.com'))
  await mount('hosted-canvas')
  await pickAgent('Add Doodle to Claude')
  expect(button('Connect online')?.getAttribute('aria-pressed')).toBe('true')
  const link = document.querySelector<HTMLAnchorElement>('a[href*="claude.ai"]')!
  const url = new URL(link.href)
  expect(link.textContent).toBe('Add to Claude')
  expect(url.searchParams.get('modal')).toBe('add-custom-connector')
  expect(url.searchParams.get('connectorUrl')).toBe('https://design.example.com/mcp')
  expect(document.querySelector('a[download]')).toBeNull()
  expect(text()).toContain('Work on Doodle canvas hosted-canvas.')
})

it('opens Claude directly in a capable shell and waits for Claude’s confirmation', async () => {
  mocks.native = true
  let finish!: () => void
  mocks.addToDesktop.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  await mount('local-canvas')
  await pickAgent('Add Doodle to Claude')
  await click('Add to Claude')
  expect(button('Opening Claude…')?.disabled).toBe(true)
  expect(mocks.addToDesktop).toHaveBeenCalledExactlyOnceWith('http://localhost:4301/mcp')
  await act(async () => finish())
  expect(text()).toContain('Confirm the installation in Claude')
  expect(text()).not.toContain('is here — it worked')
})

it('shows native handoff errors and allows retry', async () => {
  mocks.native = true
  mocks.addToDesktop.mockRejectedValue(new Error('Install Claude Desktop first.'))
  await mount()
  await pickAgent('Add Doodle to Claude')
  await click('Add to Claude')
  expect(document.querySelector('[role="alert"]')?.textContent).toBe('Install Claude Desktop first.')
  expect(button('Add to Claude')?.disabled).toBe(false)
})

// Decode the actual rendered install link to catch a wrong config envelope or endpoint.
it.each(['https://doodle.bongbetic.com', 'http://localhost:4301'])(
  'offers an Add to Cursor link for %s with a manual fallback and canvas prompt',
  async (origin) => {
    vi.stubGlobal('location', new URL(origin))
    await mount('cursor-canvas')
    await pickAgent('Cursor')

    const link = Array.from(document.body.querySelectorAll('a')).find((a) => a.textContent === 'Add to Cursor')!
    const installUrl = new URL(link.href)
    expect(installUrl.protocol).toBe('cursor:')
    expect(installUrl.host).toBe('anysphere.cursor-deeplink')
    expect(installUrl.pathname).toBe('/mcp/install')
    expect(installUrl.searchParams.get('name')).toBe('doodle')
    expect(JSON.parse(atob(installUrl.searchParams.get('config')!))).toEqual({ url: `${origin}/mcp` })
    expect(document.querySelector('[data-slot="collapsible-trigger"]')?.getAttribute('aria-expanded')).toBe('false')
    expect(text()).toContain('keeping any existing servers')
    expect(text()).toContain('Work on Doodle canvas cursor-canvas.')
    expect(text()).toContain('listening for Cursor')
    expect(text()).not.toContain('it worked')
    expect(document.querySelector('a[download]')).toBeNull()
  },
)

it('sets up Antigravity by a pasted entry in a browser and by one click in the desktop app', async () => {
  await mount('c1')
  await pickAgent('Antigravity')
  expect(text()).toContain('~/.gemini/config/mcp_config.json')
  expect(text()).toContain('"serverUrl": "http://localhost:4301/mcp"')
  await click('Back')

  const invoke = vi.fn(async () => {})
  vi.stubGlobal('__DOODLE_AGENT_SETUP__', { antigravity: true, windsurf: false })
  vi.stubGlobal('__TAURI__', { core: { invoke } })
  await pickAgent('Antigravity')
  await click('Add to Antigravity')
  expect(invoke).toHaveBeenCalledWith('agent_add_mcp', { agent: 'antigravity' })
  expect(text()).toContain('Start Antigravity again')
  await click('Back')
  await pickAgent('Windsurf')
  expect(text()).toContain('Windsurf wasn’t found on this computer')
})

it('offers the apps’ own install links', async () => {
  await mount()
  await pickAgent('VS Code')
  const link = Array.from(document.body.querySelectorAll('a')).find((a) => a.textContent === 'Add to VS Code')
  expect(link?.getAttribute('href')).toMatch(/^vscode:mcp\/install\?/)
})

const checkLine = (id: string) => document.body.querySelector<HTMLElement>(`[data-check="${id}"]`)
const serverFinds = (preview: object) => ({
  checks: [
    { id: 'signIn', state: 'passed', detail: 'Claude Code' },
    { id: 'canvases', state: 'passed', detail: '3' },
    preview,
    { id: 'card', state: 'passed' },
  ],
})

it('tests the connection and says that everything works', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ resource: 'http://localhost:4301/mcp' }))
  mocks.testConnection.mockResolvedValue(serverFinds({ id: 'preview', state: 'passed', detail: 'Home' }))
  await mount('c1')
  await pickAgent('Cursor')
  await click('Test connection')
  expect(checkLine('canvases')?.textContent).toContain('3 canvases')
  expect(checkLine('signIn')?.textContent).toContain('Claude Code')
  expect(text()).toContain('Everything an agent needs is working.')
  expect(button('Test again')).toBeDefined()
})

it('gives each failed check the one thing to do about it', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ resource: 'http://internal:4400/mcp' }))
  mocks.testConnection.mockResolvedValue(serverFinds({ id: 'preview', state: 'failed', detail: 'no browser' }))
  await mount('c1')
  await pickAgent('Cursor')
  await click('Test connection')
  expect(checkLine('address')?.dataset.state).toBe('failed')
  expect(checkLine('address')?.textContent).toContain('http://internal:4400/mcp')
  expect(checkLine('preview')?.textContent).toContain('no browser')
  expect(text()).not.toContain('Everything an agent needs is working.')
})
