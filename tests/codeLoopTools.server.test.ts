import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import WebSocket from 'ws'
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest'
import type { Canvas, Frame } from '../shared/types.ts'
import { DOODLE_ATTR } from '../shared/doodleAttrs.ts'
import { Client, sharedServer, type Server } from './harness.ts'

/** The design-to-code tools over the real endpoint: what a person points at, their edits and
 *  comments, several edits in one step, and a frame as code. */

let server: Server
let owner: Client
let key: string
let canvas: Canvas
let frame: Frame

const agent_name = 'Claude'

async function connect(query = '') {
  const mcp = new McpClient({ name: 'code-loop-test', version: '1.0.0' })
  await mcp.connect(
    new StreamableHTTPClientTransport(new URL(`/mcp${query}`, server.base), {
      requestInit: { headers: { authorization: `Bearer ${key}` } },
    }),
  )
  onTestFinished(() => mcp.close())
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = (await mcp.callTool({ name, arguments: { agent_name, ...args } })) as {
      isError?: boolean
      content: { type: string; text?: string }[]
    }
    return { failed: !!result.isError, texts: result.content.map((part) => part.text ?? '') }
  }
  return {
    mcp,
    call,
    json: async (name: string, args: Record<string, unknown>) => JSON.parse((await call(name, args)).texts[0]!),
  }
}

const html = async () =>
  ((await (await owner.get(`/api/canvases/${canvas.id}`)).json()) as Canvas).frames.find((f) => f.id === frame.id)!.html

beforeAll(async () => {
  server = await sharedServer()
  owner = await new Client(server).signUp('code-loop@test.dev', 'Ada')
  key = (await (await owner.post('/api/agent-keys', { name: 'loop' })).json()).secret
  canvas = await (await owner.post('/api/canvases', { name: 'Loop' })).json()
  frame = await (
    await owner.post(`/api/canvases/${canvas.id}/frames`, {
      name: 'Pricing card',
      html: `<!doctype html><html><body><h1 ${DOODLE_ATTR.id}="ttl001" style="color:#111">Pro plan</h1><p>For teams</p></body></html>`,
    })
  ).json()
}, 120_000)

afterAll(() => server?.stop())

describe('apply_edits', () => {
  it('makes every edit, or none of them', async () => {
    const { call } = await connect()
    const before = await html()
    const refused = await call('apply_edits', {
      frame_id: frame.id,
      edits: [
        { old_str: 'For teams', new_str: 'For studios' },
        { old_str: 'not in there', new_str: 'x' },
      ],
    })
    expect(refused.failed).toBe(true)
    expect(refused.texts[0]).toMatch(/edit 2 of 2.*None of the edits was written/s)
    expect(await html()).toBe(before)

    const made = await call('apply_edits', {
      frame_id: frame.id,
      edits: [
        { old_str: 'For teams', new_str: 'For studios' },
        { old_str: 'For studios', new_str: 'For small studios' },
        { old_str: 'Pro plan', new_str: 'Studio plan' },
      ],
    })
    expect(made.failed).toBe(false)
    expect(await html()).toMatch(/Studio plan.*For small studios/s)

    /* one step back brings the frame from before all of them */
    const versions = await (await owner.get(`/api/frames/${frame.id}/versions`)).json()
    const list = (Array.isArray(versions) ? versions : versions.versions) as { id: string }[]
    expect(list).toHaveLength(1)
  })
})

describe('get_selection', () => {
  it('tells an agent what its own person has selected, while they have the canvas open', async () => {
    const { json } = await connect()
    expect(await json('get_selection', { canvas_id: canvas.id })).toMatchObject({ canvas_open: false, frames: [] })

    const socket = new WebSocket(`ws://localhost:${server.port}/ws`, { headers: { Cookie: owner.header() } })
    onTestFinished(() => socket.close())
    await new Promise((resolve) => socket.once('open', resolve))
    const joined = new Promise((resolve) => socket.once('message', resolve))
    socket.send(JSON.stringify({ type: 'join', canvasId: canvas.id, clientId: 'sel-1', name: 'Ada', kind: 'user' }))
    await joined
    const selector = `[${DOODLE_ATTR.id}="ttl001"]`
    socket.send(
      JSON.stringify({
        type: 'selection',
        frameIds: [frame.id],
        element: { frameId: frame.id, selectors: [selector] },
      }),
    )
    await expect
      .poll(() => json('get_selection', { canvas_id: canvas.id }))
      .toMatchObject({
        canvas_open: true,
        frames: [{ id: frame.id, name: 'Pricing card' }],
        elements: { frame_id: frame.id, selectors: [selector], element_ids: ['ttl001'] },
      })
  })
})

describe('get_changes_since and wait_for_feedback', () => {
  it('lists what a person changed, with the text before and after', async () => {
    const { json } = await connect()
    const { now } = await json('get_changes_since', { canvas_id: canvas.id, since: new Date().toISOString() })
    const next = (await html()).replace('Studio plan', 'Team plan')
    expect((await owner.patch(`/api/frames/${frame.id}`, { html: next })).status).toBe(200)
    const { frames, comments } = await json('get_changes_since', { canvas_id: canvas.id, since: now })
    expect(frames).toMatchObject([{ id: frame.id, change: 'edited', by: 'Ada' }])
    expect(frames[0].changes).toContainEqual({ before: 'Studio plan', after: 'Team plan' })
    expect(comments).toEqual([])
  })

  it('returns as soon as a comment arrives', async () => {
    const { json } = await connect()
    const waiting = json('wait_for_feedback', { canvas_id: canvas.id, seconds: 30 })
    await new Promise((resolve) => setTimeout(resolve, 500))
    const left = await owner.post(`/api/frames/${frame.id}/comments`, {
      selector: `[${DOODLE_ATTR.id}="ttl001"]`,
      elementId: 'ttl001',
      snippet: '<h1>',
      text: 'Make this shorter',
    })
    expect(left.ok).toBe(true)
    expect(await waiting).toMatchObject({
      comments: [{ from: 'Ada', text: 'Make this shorter', element_id: 'ttl001' }],
    })
  }, 40_000)

  it('gives up when the time runs out', async () => {
    const { json } = await connect()
    expect(await json('wait_for_feedback', { canvas_id: canvas.id, seconds: 1 })).toMatchObject({
      feedback: [],
      comments: [],
    })
  })
})

describe('export_code', () => {
  it('imports the project’s own component and brings the tokens a frame uses', async () => {
    await owner.post(`/api/canvases/${canvas.id}/components`, {
      name: 'Badge',
      html: '<b class="badge" data-doodle-prop="label">New</b>',
      css: '.badge{color:var(--accent)}',
    })
    const { call } = await connect()
    await call('create_tokens', {
      canvas_id: canvas.id,
      tokens: [{ name: '--accent', type: 'color', value: '#0f766e' }],
    })
    const made = await (
      await owner.post(`/api/canvases/${canvas.id}/frames`, {
        name: 'Hero',
        html: '<!doctype html><html><body><main style="padding:16px"><doodle-use component="Badge" label="Beta"></doodle-use></main></body></html>',
      })
    ).json()
    const { texts } = await call('export_code', { frame_id: made.id, format: 'tailwind' })
    const code = texts.join('\n')
    expect(code).toContain('<Badge label="Beta" />')
    expect(code).toContain('className="p-4"')
    expect(code).toContain('--accent:#0f766e')
    expect((await call('export_code', { frame_id: made.id, format: 'react', element_id: 'nope' })).failed).toBe(true)
  })
})

describe('tool sets', () => {
  const names = async (query: string) => (await (await connect(query)).mcp.listTools()).tools.map((tool) => tool.name)

  it('offers every tool without a query and only the asked ones with it', async () => {
    const [all, review] = [await names(''), await names('?tools=review')]
    expect(all.length).toBeGreaterThan(70)
    expect(review).toEqual(expect.arrayContaining(['get_canvas', 'get_comments', 'wait_for_feedback']))
    expect(review).not.toContain('create_frame')
    expect(await names('?tools=review,design')).toContain('create_frame')
  })

  it('says which sets there are when asked for one there is not', async () => {
    await expect(names('?tools=paint')).rejects.toThrow(/Unknown tool set paint/)
  })

  it('offers the ready-made requests', async () => {
    const { mcp } = await connect()
    const { prompts } = await mcp.listPrompts()
    expect(prompts.map((prompt) => prompt.name)).toEqual([
      'design_from_repo',
      'build_frame',
      'update_design',
      'fix_comments',
      'review_screen',
    ])
    const { messages } = await mcp.getPrompt({ name: 'build_frame', arguments: { frame: 'Hero' } })
    expect(messages[0]!.content).toMatchObject({ type: 'text', text: expect.stringContaining('Hero') })
  })
})
