import { afterEach, expect, it, vi } from 'vitest'
import { addToVibe, canAddToVibe, vibeDesktopLink, vibeSetupTarget, parseVibeSetup } from '../src/lib/vibeConnection'

afterEach(() => vi.unstubAllGlobals())

it.each(['https://doodle.bongbetic.com', 'https://design.example.com:8443', 'http://localhost:4301'])(
  'hands off %s with canvas context, without embedding commands or credentials',
  (origin) => {
    const link = vibeDesktopLink(origin, 'canvas-123')
    const target = vibeSetupTarget(link)!
    expect(target.startsWith('/desktop/connect/vibe?')).toBe(true)
    expect(parseVibeSetup(new URL(target, origin).search, origin)).toEqual({ canvasId: 'canvas-123' })
    expect(parseVibeSetup(new URL(target, origin).search, 'https://other.example')).toBeNull()
  },
)

it('accepts the production www alias and strips unsupported handoff parameters', () => {
  const target = vibeSetupTarget(`${vibeDesktopLink('https://doodle.bongbetic.com')}&command=evil&canvas=../auth`)!
  expect(target).not.toContain('command')
  expect(target).not.toContain('canvas')
  expect(
    parseVibeSetup(new URL(target, 'https://doodle.bongbetic.com').search, 'https://doodle.bongbetic.com'),
  ).toEqual({
    canvasId: undefined,
  })
})

it.each([
  'https://connect/vibe?origin=https://doodle.bongbetic.com',
  'doodle://connect/codex?origin=https://doodle.bongbetic.com',
  'doodle://connect/other?origin=https://doodle.bongbetic.com',
  'doodle://auth?origin=https://doodle.bongbetic.com',
  'doodle://connect:123/vibe?origin=https://doodle.bongbetic.com',
  'doodle://user@connect/vibe?origin=https://doodle.bongbetic.com',
  'doodle://connect/vibe?origin=https://doodle.bongbetic.com#fragment',
  'doodle://connect/vibe',
  'doodle://connect/vibe?origin=file:///tmp',
  'doodle://connect/vibe?origin=https://doodle.bongbetic.com/mcp',
  'doodle://connect/vibe?origin=https://user:secret@doodle.bongbetic.com',
  'doodle://connect/vibe?origin=https://doodle.bongbetic.com?token=secret',
  'not a url',
])('ignores malformed or unrelated deep links: %s', (link) => {
  expect(vibeSetupTarget(link)).toBeNull()
})

it('only calls the native installer with no externally selected server or command', async () => {
  const invoke = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('__DOODLE_VIBE_SETUP__', true)
  vi.stubGlobal('__TAURI__', { core: { invoke } })
  expect(canAddToVibe()).toBe(true)
  await addToVibe()
  expect(invoke).toHaveBeenCalledExactlyOnceWith('vibe_add_mcp')
})

it('does not call unknown IPC commands in older shells', async () => {
  const invoke = vi.fn()
  vi.stubGlobal('__TAURI__', { core: { invoke } })
  expect(canAddToVibe()).toBe(false)
  await expect(addToVibe()).rejects.toThrow('Update Doodle Desktop')
  expect(invoke).not.toHaveBeenCalled()
})
