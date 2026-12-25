import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import express from 'express'
import { describe, expect, it, vi } from 'vitest'
import * as links from '../shared/links'
import { canvasAppBanner } from '../shared/iosApp'
import { mountDesktopUpdates } from '../server/routes/desktopUpdates'

/**
 * Every address leading out of the app belongs to this project, and one that
 * is not set is never shown (shared/links.ts). The original project's
 * downloads, updates and mail once reached this version's users.
 */

const ORIGINAL = /doop\.design|doop-design|kgoedecke|kevin-goedecke/i
/** The code that ships to people; the native shells have their own settings. */
const SHIPPED = ['src/lib', 'src/components', 'src/pages', 'shared', 'server', '.env.example']

async function update(feed: string | null) {
  const app = express()
  mountDesktopUpdates(app, feed)
  const server = app.listen(0)
  try {
    const { port } = server.address() as { port: number }
    const res = await fetch(`http://127.0.0.1:${port}/desktop/latest.json`, { redirect: 'manual' })
    return { status: res.status, location: res.headers.get('location') }
  } finally {
    server.close()
  }
}

describe('addresses outside the app', () => {
  it('are all set in one file, and none is the original project’s', () => {
    for (const [name, value] of Object.entries(links)) expect(JSON.stringify(value), name).not.toMatch(ORIGINAL)
    expect(existsSync('src/lib/siteLinks.ts')).toBe(false)
  })

  it('never reach the original project from the code that ships', () => {
    const files = execFileSync('git', ['ls-files', ...SHIPPED], { encoding: 'utf8' })
      .trim()
      .split('\n')
    const leaks = files.filter(
      (file) => /\.(ts|tsx|mjs|example)$/.test(file) && ORIGINAL.test(readFileSync(file, 'utf8')),
    )
    expect(leaks).toEqual([])
  })

  it('offer the source this version was built from, as the licence asks', () => {
    expect(links.SOURCE_URL).toBe('https://github.com/soubarnak/bong-doodle')
    expect(links.NOTICE_URL).toBe(`${links.SOURCE_URL}/blob/main/NOTICE`)
    expect(readFileSync('NOTICE', 'utf8')).toMatch(/AGPL|GNU Affero/)
  })

  it('leaves the App Store banner out while there is no listing', () => {
    expect(canvasAppBanner('c1', 'https://design.example', null)).toBeNull()
    expect(canvasAppBanner('c1', 'https://design.example', '42')).toContain('app-id=42,')
  })
})

describe('the desktop update feed', () => {
  it('answers that there is no update while none is set', async () => {
    expect(await update(null)).toEqual({ status: 204, location: null })
  })

  it('sends the app to the feed once there is one', async () => {
    expect(await update('https://example.com/latest.json')).toEqual({
      status: 302,
      location: 'https://example.com/latest.json',
    })
  })
})

vi.setConfig({ testTimeout: 20_000 })
