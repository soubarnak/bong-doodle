import { randomUUID } from 'node:crypto'

/** This process, as /healthz names it, so a check of the public address can tell it reached this server. */
export const SERVER_ID = randomUUID()
