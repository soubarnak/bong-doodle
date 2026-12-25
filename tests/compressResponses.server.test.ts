import { afterAll, beforeAll, expect, it } from 'vitest'
import { Client, sharedServer, type Server } from './harness.ts'

/* What the server sends is compressed where that helps, and an event stream still arrives line by line. */

let server: Server
let owner: Client

beforeAll(async () => {
  server = await sharedServer()
  owner = new Client(server)
  await owner.signUp('compress@test.dev', 'Owner')
}, 70_000)
afterAll(() => server?.stop())

async function canvasWith(html: string): Promise<string> {
  const canvas = await (await owner.post('/api/canvases', { name: 'Big' })).json()
  await owner.post(`/api/canvases/${canvas.id}/frames`, { name: 'Page', html })
  return canvas.id
}

it('sends a canvas compressed to a client that accepts it, and the same canvas plain to one that does not', async () => {
  const id = await canvasWith(`<main>${'<p>The same words again.</p>'.repeat(200)}</main>`)
  const packed = await owner.req(`/api/canvases/${id}`, { headers: { 'accept-encoding': 'br' } })
  expect(packed.headers.get('content-encoding')).toBe('br')
  expect(packed.headers.get('vary')).toMatch(/accept-encoding/i)
  const plain = await owner.req(`/api/canvases/${id}`, { headers: { 'accept-encoding': 'identity' } })
  expect(plain.headers.get('content-encoding')).toBeNull()
  expect(await packed.json()).toEqual(await plain.json())
})

it('streams a very large canvas compressed, whole', async () => {
  const text = '<p>The same words again.</p>'.repeat(100_000)
  const id = await canvasWith(`<main>${text}</main>`)
  const res = await owner.req(`/api/canvases/${id}`, { headers: { 'accept-encoding': 'gzip' } })
  expect(res.headers.get('content-encoding')).toBe('gzip')
  const canvas = await res.json()
  expect(canvas.frames[0].html.length).toBeGreaterThan(text.length)
})

it('leaves a short answer and an event stream as they are', async () => {
  const short = await owner.req('/healthz', { headers: { 'accept-encoding': 'br' } })
  expect(short.headers.get('content-encoding')).toBeNull()
  const stop = new AbortController()
  const events = await owner.req('/api/me/events', { headers: { 'accept-encoding': 'br' }, signal: stop.signal })
  expect(events.headers.get('content-encoding')).toBeNull()
  const first = await events.body!.getReader().read()
  expect(new TextDecoder().decode(first.value)).toContain('retry:')
  stop.abort()
})
