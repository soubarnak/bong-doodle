import { spawnSync } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApp, mountFallbacks } from '../server/app.ts'

async function withApp(fn: (baseUrl: string) => Promise<void>): Promise<void> {
  const app = createApp((_req, _res, next) => next())
  mountFallbacks(app)

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = server.address() as AddressInfo
  const baseUrl = `http://127.0.0.1:${port}`

  try {
    await fn(baseUrl)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
}

describe('security headers middleware', () => {
  it('AC-1: sets X-Frame-Options DENY and CSP frame-ancestors none on health, api, and SPA routes', async () => {
    await withApp(async (baseUrl) => {
      for (const route of ['/healthz', '/api/me', '/oauth/consent', '/robots.txt']) {
        const res = await fetch(`${baseUrl}${route}`)
        expect(res.headers.get('x-frame-options'), `${route} X-Frame-Options`).toBe('DENY')
        const csp = res.headers.get('content-security-policy') ?? ''
        expect(csp, `${route} Content-Security-Policy`).toContain("frame-ancestors 'none'")
      }
    })
  })

  it('AC-2: sets X-Content-Type-Options nosniff and Referrer-Policy strict-origin-when-cross-origin', async () => {
    await withApp(async (baseUrl) => {
      for (const route of ['/healthz', '/api/me', '/oauth/consent', '/robots.txt']) {
        const res = await fetch(`${baseUrl}${route}`)
        expect(res.headers.get('x-content-type-options'), `${route} X-Content-Type-Options`).toBe('nosniff')
        expect(res.headers.get('referrer-policy'), `${route} Referrer-Policy`).toBe('strict-origin-when-cross-origin')
      }
    })
  })
})

describe('bong-verify readiness reporter', () => {
  const scriptPath = path.join(process.cwd(), 'scripts', 'bong-verify.py')

  it('AC-3: emits valid readiness JSON for regression, integration, e2e, security, and performance subcommands', () => {
    for (const suite of ['regression', 'integration', 'e2e', 'security', 'performance']) {
      const result = spawnSync('python3', [scriptPath, suite], {
        encoding: 'utf8',
        cwd: process.cwd(),
      })
      expect(result.status, `${suite} exit code (stderr: ${result.stderr})`).toBe(0)
      const parsed: unknown = JSON.parse(result.stdout)
      expect(typeof parsed, `${suite} JSON output type`).toBe('object')
      expect(parsed, `${suite} JSON output`).not.toBeNull()
      expect(Array.isArray(parsed), `${suite} JSON output should be an object`).toBe(false)
    }
  })
})
