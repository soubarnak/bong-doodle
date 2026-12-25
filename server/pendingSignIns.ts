import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, lte } from 'drizzle-orm'
import { db } from './db/index.ts'
import { pendingSignIns } from './db/schema.ts'

/* Codes and tickets that hand a sign-in from the browser to the program that asked for it: the
   editor extension's (server/editorConnect.ts) and the CLI's (server/cliConnect.ts). They are kept
   in the database, so a restart or a second server process in between doesn't lose them. */

export type PendingKind = 'editor-code' | 'editor-ticket' | 'cli-code'

const hashOf = (code: string) => createHash('sha256').update(code).digest('hex')

/** Keeps `value` for `ttlMs` under a fresh random code, which is what the program redeems. */
export async function rememberPending(kind: PendingKind, value: object, ttlMs: number): Promise<string> {
  const code = randomBytes(24).toString('base64url')
  const now = Date.now()
  await db.delete(pendingSignIns).where(lte(pendingSignIns.expiresAt, now))
  await db.insert(pendingSignIns).values({ codeHash: hashOf(code), kind, payload: value, expiresAt: now + ttlMs })
  return code
}

/** What was kept under `code`, once: deleting the row is what redeems it, so of two requests
 *  with one code only the first is answered. */
export async function takePending<T extends object>(kind: PendingKind, code: unknown): Promise<T | null> {
  if (typeof code !== 'string') return null
  const [row] = await db
    .delete(pendingSignIns)
    .where(
      and(
        eq(pendingSignIns.codeHash, hashOf(code)),
        eq(pendingSignIns.kind, kind),
        gt(pendingSignIns.expiresAt, Date.now()),
      ),
    )
    .returning({ payload: pendingSignIns.payload })
  return row ? (row.payload as T) : null
}
