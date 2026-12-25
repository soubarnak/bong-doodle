import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { WebSocket } from 'ws'
import type { SelfCheckId, SelfCheckReason, SelfCheckResult } from '../shared/selfCheck.ts'
import { db } from './db/index.ts'
import { env } from './env.ts'
import { getInstanceSettings } from './instanceSettings.ts'
import { mailerConfigured, verifyMailer } from './mailer.ts'
import { SERVER_ID } from './serverId.ts'
import { deleteObject, getObject, putObject } from './storage.ts'

const TIMEOUT_MS = 8_000

type Outcome = Pick<SelfCheckResult, 'state' | 'reason' | 'detail'>
const OK: Outcome = { state: 'ok' }
const bad = (reason: SelfCheckReason, detail?: string, state: 'warn' | 'fail' = 'fail'): Outcome => ({
  state,
  reason,
  detail,
})

/* fetch hides why it failed (refused, no such host, a bad certificate) in its cause */
function why(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  return (cause instanceof Error ? cause.message || cause.name : String(cause)).slice(0, 300)
}

const get = (url: string, init?: RequestInit) =>
  fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })

async function address(origin: string): Promise<Outcome> {
  let answer: unknown
  try {
    const res = await get(`${origin}/healthz`)
    if (!res.ok) return bad('address-unreachable', `${origin} → ${res.status}`)
    answer = await res.json()
  } catch (error) {
    return bad('address-unreachable', `${origin}: ${why(error)}`)
  }
  if ((answer as { server?: string }).server !== SERVER_ID) return bad('address-other', origin)
  const { protocol, hostname } = new URL(origin)
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  return protocol === 'http:' && !local ? bad('address-insecure', origin, 'warn') : { state: 'ok', detail: origin }
}

/* a proxy that does not pass the upgrade on is why people stop seeing each other's changes */
function live(origin: string): Promise<Outcome> {
  const url = `${origin.replace(/^http/, 'ws')}/ws`
  return new Promise((resolve) => {
    const socket = new WebSocket(url, { origin, handshakeTimeout: TIMEOUT_MS })
    socket.once('open', () => {
      socket.close()
      resolve(OK)
    })
    socket.once('error', (error) => resolve(bad('live-blocked', `${url}: ${why(error)}`)))
  })
}

/* what an agent app does before it asks a person to sign in: call /mcp, then read where to sign in */
async function agents(origin: string): Promise<Outcome> {
  const endpoint = `${origin}/mcp`
  try {
    const refused = await get(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    const pointer = /resource_metadata="([^"]+)"/.exec(refused.headers.get('www-authenticate') ?? '')?.[1]
    if (refused.status !== 401 || !pointer) return bad('agents-unreachable', `${endpoint} → ${refused.status}`)
    /* the server names itself by the address the proxy passed on: http where it is https breaks every sign-in */
    if (new URL(pointer).origin !== new URL(origin).origin) return bad('agents-address', new URL(pointer).origin)
    const resource = (await (await get(pointer)).json()) as { resource?: string }
    if (resource.resource !== endpoint) return bad('agents-address', resource.resource)
    const signIn = await get(`${origin}/.well-known/oauth-authorization-server`)
    if (!signIn.ok) return bad('agents-unreachable', `/.well-known/oauth-authorization-server → ${signIn.status}`)
    await signIn.body?.cancel()
    return { state: 'ok', detail: endpoint }
  } catch (error) {
    return bad('agents-unreachable', `${endpoint}: ${why(error)}`)
  }
}

async function database(): Promise<Outcome> {
  try {
    await db.execute(sql`select 1`)
    return OK
  } catch (error) {
    return bad('database-failed', why(error))
  }
}

async function storage(): Promise<Outcome> {
  const key = `selfcheck-${randomUUID()}.txt`
  const body = Buffer.from(key)
  try {
    await putObject(key, body, 'text/plain')
    const back = await getObject(key)
    await deleteObject(key)
    return back?.equals(body) ? OK : bad('storage-failed')
  } catch (error) {
    return bad('storage-failed', why(error))
  }
}

async function pictures(): Promise<Outcome> {
  const { rendererAvailable, openIsolatedPage } = await import('./screenshot.ts')
  if (!rendererAvailable()) return bad('pictures-missing')
  try {
    const session = await openIsolatedPage()
    try {
      await session.page.setContent('<p style="color:red">ok</p>')
      const shot = await session.page.screenshot({ type: 'png' })
      return shot.length > 0 ? OK : bad('pictures-failed')
    } finally {
      await session.close()
    }
  } catch (error) {
    return bad('pictures-failed', why(error))
  }
}

async function email(): Promise<Outcome> {
  if (!mailerConfigured) return bad('email-off', undefined, 'warn')
  try {
    await verifyMailer()
    return OK
  } catch (error) {
    return bad('email-failed', why(error))
  }
}

async function signups(): Promise<Outcome> {
  return getInstanceSettings().emailPasswordSignup ? bad('signups-open', undefined, 'warn') : OK
}

let running: Promise<SelfCheckResult[]> | undefined

/** Try each part of this server the way a person or an agent reaches it. One run at a time: a second
 *  ask waits for the same answer. No mail is sent. */
export function selfCheck(origin = env.BETTER_AUTH_URL): Promise<SelfCheckResult[]> {
  const checks: Record<SelfCheckId, () => Promise<Outcome>> = {
    address: () => address(origin),
    live: () => live(origin),
    agents: () => agents(origin),
    database,
    storage,
    pictures,
    email,
    signups,
  }
  const run = async ([id, check]: [string, () => Promise<Outcome>]): Promise<SelfCheckResult> => {
    const start = performance.now()
    const outcome = await check()
    return { id: id as SelfCheckId, ...outcome, ms: Math.round(performance.now() - start) }
  }
  running ??= Promise.all(Object.entries(checks).map(run)).finally(() => {
    running = undefined
  })
  return running
}
