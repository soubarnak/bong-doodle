/** What an agent key may do. Everything its owner can, everything but delete, or only look.
 *  The server leaves the other tools out of what the key's agent is offered (server/mcp/toolSets.ts). */
export const KEY_ACCESS = ['full', 'no-delete', 'read'] as const
export type KeyAccess = (typeof KEY_ACCESS)[number]

/** How long a new key can be made to last, in days; none of these is until it is revoked. */
export const KEY_LIFETIMES = [7, 30, 90, 365] as const

export function keyAccess(value: unknown): KeyAccess | null {
  return KEY_ACCESS.find((access) => access === value) ?? null
}
