import { describe, expect, it } from 'vitest'
import { blockedReason, framingBlocked } from '../vscode-extension/src/blockedView.ts'

const CANVAS = 'https://design.example/c/abc123'

const answering = (init: ResponseInit, url = CANVAS) =>
  (async () => Object.defineProperty(new Response('', init), 'url', { value: url })) as typeof fetch

describe('framingBlocked', () => {
  it('goes by frame-ancestors where the page has one', () => {
    const csp = (value: string, extra = {}) =>
      framingBlocked(new Headers({ 'content-security-policy': value, ...extra }))
    expect(csp("frame-ancestors 'none'")).toBe(true)
    expect(csp("default-src 'none'; frame-ancestors 'self' https://a.example")).toBe(true)
    expect(csp('frame-ancestors vscode-webview: vscode-file:')).toBe(false)
    expect(csp('frame-ancestors vscode-webview: vscode-file:', { 'x-frame-options': 'DENY' })).toBe(false)
    expect(csp('frame-ancestors *')).toBe(false)
    /* two policies, one added by a proxy: the page has to pass both */
    expect(csp("frame-ancestors vscode-webview:, frame-ancestors 'none'")).toBe(true)
  })

  it('goes by X-Frame-Options without one', () => {
    expect(framingBlocked(new Headers({ 'x-frame-options': 'DENY' }))).toBe(true)
    expect(framingBlocked(new Headers({ 'x-frame-options': 'SAMEORIGIN' }))).toBe(true)
    expect(framingBlocked(new Headers({ 'content-security-policy': "default-src 'self'" }))).toBe(false)
    expect(framingBlocked(new Headers())).toBe(false)
  })
})

describe('blockedReason', () => {
  it('is null for a page the panel can show', async () => {
    const headers = { 'content-security-policy': 'frame-ancestors vscode-webview: vscode-file:' }
    expect(await blockedReason(CANVAS, answering({ headers }))).toBeNull()
  })

  it('names what is in the way', async () => {
    const blocked = answering({ headers: { 'x-frame-options': 'DENY' } })
    expect(await blockedReason(CANVAS, blocked)).toMatch(/design\.example does not allow its canvases inside an editor/)
    expect(await blockedReason(CANVAS, answering({ status: 502 }))).toMatch(/not working right now \(error 502\)/)
    expect(await blockedReason(CANVAS, answering({}, 'https://login.example/'))).toMatch(
      /asks for a sign-in of its own/,
    )
    const offline = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    expect(await blockedReason(CANVAS, offline)).toBe('design.example did not answer.')
  })
})
