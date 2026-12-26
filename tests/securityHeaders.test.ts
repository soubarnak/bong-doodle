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

describe('showing a canvas inside a code editor', () => {
  const editorOnly = 'frame-ancestors vscode-webview: vscode-file:'

  it('lets an editor panel frame the embed sign-in and the canvas it opens, and nothing else frame them', async () => {
    await withApp(async (baseUrl) => {
      for (const route of ['/editor/embed?ticket=x&to=/c/abc123', '/c/abc123', '/c/abc-123_X/', '/c/abc123?frame=f1']) {
        const res = await fetch(`${baseUrl}${route}`, { redirect: 'manual' })
        const csp = res.headers.get('content-security-policy') ?? ''
        const directive = csp.split(';').find((part) => part.trim().startsWith('frame-ancestors'))
        expect(directive?.trim(), `${route} Content-Security-Policy`).toBe(editorOnly)
        /* X-Frame-Options has no way to name an editor: with DENY the panel stays blank */
        expect(res.headers.get('x-frame-options'), `${route} X-Frame-Options`).toBeNull()
      }
    })
  })

  it('keeps every other page out of a frame', async () => {
    await withApp(async (baseUrl) => {
      const blocked = [
        '/',
        '/login',
        '/signup',
        '/settings',
        '/oauth/consent',
        '/editor/connect',
        '/editor/connect/c/abc123',
        '/cli/connect',
        '/c',
        '/c/',
        '/c/abc123/anything',
        '/c/%2e%2e%2fsettings',
        '/C-other/abc123',
        '/community',
        '/api/canvases/c/abc123',
      ]
      for (const route of blocked) {
        const res = await fetch(`${baseUrl}${route}`, { redirect: 'manual' })
        expect(res.headers.get('x-frame-options'), `${route} X-Frame-Options`).toBe('DENY')
        expect(res.headers.get('content-security-policy'), `${route} Content-Security-Policy`).toContain(
          "frame-ancestors 'none'",
        )
      }
    })
  })
})

describe('bong-verify readiness reporter', () => {
  const scriptPath = path.join(process.cwd(), 'scripts', 'bong-verify.py')
  const suiteCases: Record<string, string[]> = {
    regression: ['rebrand_assets', 'rebrand_copy', 'quadlets'],
    integration: ['signup_and_secrets', 'container_and_backup'],
    e2e: ['app_shell_and_consent'],
    security: ['headers_and_hardening'],
  }

  it.skipIf(process.env.BONG_VERIFY_INNER === '1')(
    'AC-3: emits exact bong_readiness.py JSON schemas for regression, integration, e2e, security, and performance',
    () => {
      for (const [suite, expectedCases] of Object.entries(suiteCases)) {
        const result = spawnSync('python3', [scriptPath, suite], {
          encoding: 'utf8',
          cwd: process.cwd(),
        })
        expect(result.status, `${suite} exit code (stderr: ${result.stderr})`).toBe(0)
        const parsed = JSON.parse(result.stdout) as Record<string, unknown>
        expect(Object.keys(parsed).sort(), `${suite} keys`).toEqual(['cases', 'complete'])
        expect(typeof parsed.complete, `${suite} complete type`).toBe('boolean')

        const cases = parsed.cases as Record<string, unknown>
        expect(Object.keys(cases).sort(), `${suite} case keys`).toEqual([...expectedCases].sort())
        for (const [name, status] of Object.entries(cases)) {
          expect(status === 'pass' || status === 'fail', `${suite}.${name} status should be pass or fail`).toBe(true)
        }
      }

      const perf = spawnSync('python3', [scriptPath, 'performance'], {
        encoding: 'utf8',
        cwd: process.cwd(),
      })
      expect(perf.status, `performance exit code (stderr: ${perf.stderr})`).toBe(0)
      const parsedPerf = JSON.parse(perf.stdout) as Record<string, unknown>
      expect(Object.keys(parsedPerf).sort(), 'performance keys').toEqual(['environment', 'metrics', 'workload'])
      expect(parsedPerf.environment).toBe('local-node')
      expect(parsedPerf.workload).toBe('healthz-v1')

      const metrics = parsedPerf.metrics as Record<string, unknown>
      expect(Object.keys(metrics), 'performance metric keys').toEqual(['healthz_p95'])
      const samples = metrics.healthz_p95 as unknown[]
      expect(Array.isArray(samples), 'healthz_p95 should be an array').toBe(true)
      expect(samples.length, 'healthz_p95 sample count').toBe(5)
      for (const sample of samples) {
        expect(typeof sample, 'healthz_p95 sample type').toBe('number')
        expect(Number.isFinite(sample), 'healthz_p95 sample finite').toBe(true)
        expect(sample as number, 'healthz_p95 sample non-negative').toBeGreaterThanOrEqual(0)
      }
    },
    120_000,
  )
})
