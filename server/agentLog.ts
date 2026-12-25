import { randomUUID } from 'node:crypto'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { and, desc, eq, lt } from 'drizzle-orm'
import { isLoggedTool, type AgentLogEntry, type LoggedTool } from '../shared/agentLog.ts'
import { db } from './db/index.ts'
import { agentLog, canvases, frames } from './db/schema.ts'
import { store } from './store.ts'

/* What agents deleted, restored, signed off and shared, kept per person (Settings → Agent keys). A canvas's own
   history goes with the canvas; this stays, so a canvas an agent deleted can still be asked about. */

const KEPT_MS = 90 * 86_400_000
const SHOWN = 100
const NAME_MAX = 120

interface Result {
  isError?: boolean
  content?: { type: string; text?: string }[]
}

type Noted = Pick<AgentLogEntry, 'canvasId' | 'canvasName' | 'subject' | 'detail'>

const named = (value: unknown) => (typeof value === 'string' && value ? value.slice(0, NAME_MAX) : null)

/* From memory when the canvas is open, else from its row: the call that follows opens what it needs. */
async function frameNamed(id: string): Promise<{ canvasId: string; name: string } | undefined> {
  const open = store.getFrame(id)
  if (open) return open
  const [row] = await db.select({ canvasId: frames.canvasId, name: frames.name }).from(frames).where(eq(frames.id, id))
  return row
}

async function canvasName(id: string): Promise<string | undefined> {
  const open = store.canvasIfLoaded(id)
  if (open) return open.name
  const [row] = await db.select({ name: canvases.name }).from(canvases).where(eq(canvases.id, id))
  return row?.name
}

/** What a call is about, read before it runs: afterwards the frame may be gone. */
async function noted(args: Record<string, unknown>): Promise<Noted> {
  const frame = typeof args.frame_id === 'string' ? await frameNamed(args.frame_id) : undefined
  const canvasId = frame?.canvasId ?? named(args.canvas_id)
  return {
    canvasId,
    canvasName: canvasId ? named(await canvasName(canvasId)) : null,
    subject: named(frame?.name ?? args.component),
    detail: named(args.status),
  }
}

/** The name in the answer, for a folder or canvas the arguments gave by its id. */
function answeredName(result: Result): string | null {
  try {
    return named((JSON.parse(result.content?.[0]?.text ?? '') as { name?: unknown }).name)
  } catch {
    return null
  }
}

async function record(userId: string, tool: LoggedTool, agent: string, about: Noted): Promise<void> {
  const at = Date.now()
  await db.insert(agentLog).values({ id: randomUUID(), userId, tool, agent, ...about, at })
  await db.delete(agentLog).where(and(eq(agentLog.userId, userId), lt(agentLog.at, at - KEPT_MS)))
}

/** Every tool registered on `server` from here on leaves a line for `userId` when it is one of
 *  `LOGGED_TOOLS` and did what it was asked. */
export function logAgentActions(server: McpServer, userId: string, clientName?: string): void {
  type Callback = (...params: unknown[]) => Promise<Result>
  const register = server.registerTool.bind(server) as (...args: unknown[]) => ReturnType<McpServer['registerTool']>
  server.registerTool = ((name: string, config: unknown, callback: Callback) => {
    if (!isLoggedTool(name)) return register(name, config, callback)
    return register(name, config, async (...params: unknown[]) => {
      const args = (params[0] ?? {}) as Record<string, unknown>
      /* a name that cannot be read costs the line its name, never the agent its call */
      const about = await noted(args).catch(() => null)
      const result = await callback(...params)
      if (result.isError) return result
      const agent = named(args.agent_name) ?? named(clientName) ?? 'Agent'
      const line = about ?? {
        canvasId: named(args.canvas_id),
        canvasName: null,
        subject: null,
        detail: named(args.status),
      }
      line.subject ??= answeredName(result)
      /* the call is done, whatever becomes of its line */
      await record(userId, name, agent, line).catch((error: unknown) => console.error('agent log', error))
      return result
    })
  }) as unknown as McpServer['registerTool']
}

export async function listAgentLog(userId: string): Promise<AgentLogEntry[]> {
  const columns = {
    id: agentLog.id,
    tool: agentLog.tool,
    agent: agentLog.agent,
    canvasId: agentLog.canvasId,
    canvasName: agentLog.canvasName,
    subject: agentLog.subject,
    detail: agentLog.detail,
    at: agentLog.at,
  }
  return db.select(columns).from(agentLog).where(eq(agentLog.userId, userId)).orderBy(desc(agentLog.at)).limit(SHOWN)
}
