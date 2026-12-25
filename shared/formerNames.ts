/** What this product was called before it was Bong Doodle. Designs, histories, keys and settings written
 *  under that name keep working: this file holds every old spelling that code still answers to, and nothing
 *  else in the code spells one (scripts/check-old-name.mjs fails on it). Nothing new is ever written with
 *  one of these. */
const FORMER_NAME = 'doop'

/** The default agent signed its work with the product's name, and people still type @ and that name. */
export const FORMER_AGENT_MENTION = FORMER_NAME

/** A built-in agent's id out of the database or a request, as it is now. */
export function currentRoleId(id: string): string {
  return id === FORMER_NAME ? 'doodle' : id
}

/** The id the default agent's settings may still be stored under. */
export const FORMER_DEFAULT_ROLE_ID = FORMER_NAME

/** An agent name out of the database, under the name that agent has now. */
export function currentAgentName<Name extends string | null | undefined>(name: Name): Name | 'Doodle' {
  return name?.toLowerCase() === FORMER_NAME ? 'Doodle' : name
}
