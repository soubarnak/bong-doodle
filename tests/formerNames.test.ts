import { describe, expect, it } from 'vitest'
import {
  AGENT_ROLES,
  mentionedRole,
  normalizePipeline,
  roleByAgentName,
  roleById,
  withoutMentions,
} from '../shared/agents'
import { editorRedirect } from '../shared/editorConnect'
import {
  bothHeaderNames,
  currentAgentName,
  currentHeaders,
  currentMarkup,
  currentMarkupIn,
  currentSettings,
} from '../shared/formerNames'
import { codexSetupTarget } from '../src/lib/codexConnection'
import {
  DESKTOP_SCHEME,
  FORMER_DESKTOP_SCHEME,
  desktopAuthDeepLink,
  desktopHandoffURL,
  desktopSignInURL,
  parseDesktopAuthDeepLink,
  parseDesktopHandoffQuery,
  parseDesktopSignInQuery,
} from '../src/lib/desktopAuth'
import { parseDesktopConnectLink } from '../src/lib/desktopConnect'
import { bridgeFormerShell, isFormerShell, moveFormerStorage } from '../src/lib/formerBrowser'

/* Canvases made before the rename hold the default agent's work, and people's mentions of it, under the
   product's former name. */
describe('the former name', () => {
  it('reads a stored agent name as the one that agent has now', () => {
    expect(currentAgentName('Doop')).toBe('Doodle')
    expect(currentAgentName('Doodle')).toBe('Doodle')
    expect(currentAgentName('Claude Code')).toBe('Claude Code')
    expect(currentAgentName(undefined)).toBeUndefined()
    expect(currentAgentName(null)).toBeNull()
  })

  it('finds the default agent by either name', () => {
    expect(roleByAgentName('Doop', AGENT_ROLES)?.name).toBe('Doodle')
    expect(roleByAgentName('doodle', AGENT_ROLES)?.name).toBe('Doodle')
  })

  it('finds the default agent by its former id, in a stored pipeline too', () => {
    expect(roleById('doop', AGENT_ROLES)?.id).toBe('doodle')
    expect(normalizePipeline(['doop', 'ux'], AGENT_ROLES)).toEqual(['doodle', 'ux'])
  })

  it.each(['@doop', '@Doop', '@doodle', '@Doodle'])('answers to %s in a comment', (mention) => {
    expect(mentionedRole(`${mention} make it blue`, AGENT_ROLES)?.name).toBe('Doodle')
    expect(withoutMentions(`${mention} hi`, AGENT_ROLES)).toBe(`${mention.slice(1)} hi`)
  })
})

describe('markup written under the former name', () => {
  it.each([
    ['<a data-doop-id="x" data-doop-link="y">', '<a data-doodle-id="x" data-doodle-link="y">'],
    ['<doop-use component="Card"></doop-use>', '<doodle-use component="Card"></doodle-use>'],
    ['&lt;doop-use component="Card"&gt;', '&lt;doodle-use component="Card"&gt;'],
    ['[data-doop-rules] > p { color: red }', '[data-doodle-rules] > p { color: red }'],
    ['el.dataset.doopId', 'el.dataset.doodleId'],
    ['<meta name="doop-import-source" content="z">', '<meta name="doodle-import-source" content="z">'],
  ])('reads %s', (stored, current) => expect(currentMarkup(stored)).toBe(current))

  it.each([
    '<p>We love doop and Doop.</p>',
    '<a href="https://doop.example.com/doop-user">doop</a>',
    '.doop-card { color: red }',
    'whoop-de-doop',
    '<img src="/f/doop-1.png">',
  ])('leaves a person’s own words alone: %s', (own) => expect(currentMarkup(own)).toBe(own))

  it('hands back the same object when nothing in it is old', () => {
    const value = { slots: ['<b>x</b>'], at: 1, none: null }
    expect(currentMarkupIn(value)).toBe(value)
    expect(currentMarkupIn({ slots: ['<b data-doop-slot="a">'], at: 1, none: null })).toEqual({
      slots: ['<b data-doodle-slot="a">'],
      at: 1,
      none: null,
    })
  })
})

describe('settings and headers under the former name', () => {
  it('reads an old setting unless the new one is there', () => {
    expect(
      currentSettings({ DOOP_A: 'old', DOOP_B: 'old', DOODLE_B: 'new', DOOP_C: 'old', DOODLE_C: ' ' }),
    ).toMatchObject({
      DOODLE_A: 'old',
      DOODLE_B: 'new',
      DOODLE_C: 'old',
    })
  })

  it('reads an old client’s headers, and answers in both names', () => {
    const headers: Record<string, string> = { 'x-doop-agent': 'Codex', 'x-doodle-key': 'new', 'x-doop-key': 'old' }
    currentHeaders(headers)
    expect(headers).toMatchObject({ 'x-doodle-agent': 'Codex', 'x-doodle-key': 'new' })
    expect(bothHeaderNames({ 'X-Doodle-Event': 'a', Link: 'b' })).toEqual({
      'X-Doop-Event': 'a',
      'X-Doodle-Event': 'a',
      Link: 'b',
    })
  })
})

describe('links from an app or extension of the former name', () => {
  const challenge = 'a'.repeat(32)

  it('opens a sign-in, an integration or a setup link under either scheme', () => {
    expect(parseDesktopAuthDeepLink(`doop://auth?token=t&challenge=${challenge}&to=/c/1`)?.to).toBe('/c/1')
    expect(parseDesktopConnectLink('doop://integration/linear?code=1')?.provider).toBe('linear')
    const setup = 'connect/codex?origin=https%3A%2F%2Fdoodle.bongbetic.com'
    expect(codexSetupTarget(`doop://${setup}`)).toBe(codexSetupTarget(`doodle://${setup}`))
    expect(codexSetupTarget(`doop://${setup}`)).not.toBeNull()
    expect(parseDesktopAuthDeepLink(`other://auth?token=t&challenge=${challenge}`)).toBeNull()
  })

  it('answers an older app on the only scheme it knows, all the way round', () => {
    const request = { provider: 'google', challenge, callbackURL: '/', newUserCallbackURL: '/' } as const
    const asked = (scheme: string) =>
      parseDesktopSignInQuery(new URL(desktopSignInURL('https://x.test', { ...request, scheme })).search)!
    const back = (scheme: string) =>
      parseDesktopHandoffQuery(
        new URL(desktopHandoffURL(challenge, '/', asked(scheme).scheme), 'https://x.test').search,
      )!
    expect(back(FORMER_DESKTOP_SCHEME).scheme).toBe('doop')
    expect(back(DESKTOP_SCHEME).scheme).toBe('doodle')
    expect(desktopAuthDeepLink('t', challenge, '/', back(FORMER_DESKTOP_SCHEME).scheme)).toMatch(/^doop:\/\/auth\?/)
    expect(asked('evil').scheme).toBe('doodle')
  })

  it('knows the editor extension by both ids and by no other', () => {
    expect(editorRedirect('vscode://bongbetic.bong-doodle/auth')?.editor).toBe('VS Code')
    expect(editorRedirect('vscode://doop.doop/auth')?.editor).toBe('VS Code')
    expect(editorRedirect('vscode://doop.other/auth')).toBeNull()
  })
})

describe('a browser that used the app before the rename', () => {
  it('keeps its saved settings, and a newer one wins', () => {
    const saved = new Map([
      ['doop-theme', 'dark'],
      ['doop:onboarding', '{}'],
      ['doopTabs', 'x'],
      ['doop-rail', 'old'],
      ['doodle-rail', 'new'],
      ['doopler', 'theirs'],
    ])
    moveFormerStorage({
      get length() {
        return saved.size
      },
      key: (at) => [...saved.keys()][at] ?? null,
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => void saved.set(key, value),
      removeItem: (key) => void saved.delete(key),
    })
    expect(Object.fromEntries(saved)).toEqual({
      'doodle-theme': 'dark',
      'doodle:onboarding': '{}',
      doodleTabs: 'x',
      'doodle-rail': 'new',
      doopler: 'theirs',
    })
  })

  it('works with an older desktop shell, in both directions', () => {
    const shell: Record<string, unknown> = { __DOOP_DESKTOP__: '0.3.0', __DOOP_CODEX_SETUP__: true }
    expect(isFormerShell(shell)).toBe(true)
    bridgeFormerShell(shell)
    expect(shell.__DOODLE_DESKTOP__).toBe('0.3.0')
    expect(shell.__DOODLE_CODEX_SETUP__).toBe(true)
    shell.__DOODLE_VIEW_MENU__ = 'page'
    expect(shell.__DOOP_VIEW_MENU__).toBe('page')

    const browser: Record<string, unknown> = {}
    bridgeFormerShell(browser)
    expect(browser).toEqual({})
  })
})
