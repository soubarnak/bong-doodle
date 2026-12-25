import { createHash } from 'node:crypto'
import { eq, lt } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { mcpClients } from '../db/schema.ts'
import { claimsCards } from '../chatgptApp.ts'

/* Every HTTP request gets a fresh server, so the name a client sent in initialize, and whether it
   shows cards, is gone by the time it calls a tool. It is remembered per credential (a hash of the
   bearer, never the bearer itself), in the database, so a restart doesn't forget who is connected. */

export interface McpClientFacts {
  name: string
  claimsCards: boolean
}

const MAX_REMEMBERED = 10_000
/** A credential unused for this long has expired or been abandoned. */
const FORGET_AFTER_MS = 90 * 24 * 60 * 60_000

const remembered = new Map<string, McpClientFacts | null>()

const credentialKey = (bearer: string) => createHash('sha256').update(bearer).digest('hex')

function keep(key: string, facts: McpClientFacts | null) {
  remembered.delete(key)
  remembered.set(key, facts)
  if (remembered.size > MAX_REMEMBERED) {
    const oldest = remembered.keys().next().value
    if (oldest) remembered.delete(oldest)
  }
}

export async function rememberClient(
  bearer: string,
  params: { clientInfo?: { name?: unknown }; capabilities?: unknown },
): Promise<void> {
  const name = params.clientInfo?.name
  if (typeof name !== 'string' || !name.trim()) return
  const key = credentialKey(bearer)
  const facts = { name: name.trim().slice(0, 80), claimsCards: claimsCards(params.capabilities) }
  const known = remembered.get(key)
  keep(key, facts)
  /* clients initialize far more often than they change: write only what is new here */
  if (known?.name === facts.name && known.claimsCards === facts.claimsCards) return
  const seenAt = Date.now()
  await db
    .insert(mcpClients)
    .values({ credentialHash: key, ...facts, seenAt })
    .onConflictDoUpdate({ target: mcpClients.credentialHash, set: { ...facts, seenAt } })
  await db.delete(mcpClients).where(lt(mcpClients.seenAt, seenAt - FORGET_AFTER_MS))
}

export async function rememberedClient(bearer: string): Promise<McpClientFacts | undefined> {
  const key = credentialKey(bearer)
  const known = remembered.get(key)
  if (known !== undefined) return known ?? undefined
  const [row] = await db
    .select({ name: mcpClients.name, claimsCards: mcpClients.claimsCards })
    .from(mcpClients)
    .where(eq(mcpClients.credentialHash, key))
  keep(key, row ?? null)
  return row
}
