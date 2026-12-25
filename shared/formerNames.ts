/** What this product was called before it was Bong Doodle. Designs, histories, keys and settings written
 *  under that name keep working: this file holds every old spelling that code still answers to, and nothing
 *  else in the code spells one (scripts/check-old-name.mjs fails on it). Nothing new is ever written with
 *  one of these. */
const FORMER_NAME = 'doop'

/** The default agent signed its work with the product's name, and people still type @ and that name. */
export const FORMER_AGENT_MENTION = FORMER_NAME
/** What agents' settings called this server; an entry under it for the same address is replaced. */
export const FORMER_CONNECTION_NAME = FORMER_NAME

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

/** A name as it was spelled before: `doodle` in any of its three cases becomes the former name in that case. */
export function formerSpelling(name: string): string {
  return name
    .replaceAll('DOODLE', FORMER_NAME.toUpperCase())
    .replaceAll('doodle', FORMER_NAME)
    .replaceAll('Doodle', 'Doop')
}

/* What the product itself writes into a design, a component or a guide, and nothing a person could have
   named: the attributes, the instance tag, the same attributes read through `dataset`, the marker metas
   and comments, and the topic an agent is told to load first. */
const FORMER_MARKUP =
  /(\bdata-|<\/?|&lt;\/?|\bdataset\.|\b)doop(?:(?<=data-doop)(?=-)|(?<=(?:<|<\/|&lt;|&lt;\/)doop)(?=-use\b)|(?<=dataset\.doop)(?=[A-Z])|(?=-(?:github-screen|github-placeholder|meta-ad|sync-page|import-source|height|instructions)\b))/g

/** Markup out of a database, a request or a file, in the names the code uses now. Stored rows stay as they
 *  are until the design is next saved: this is how they are read, not a conversion of them. */
export function currentMarkup(markup: string): string {
  return markup.includes(FORMER_NAME) ? markup.replace(FORMER_MARKUP, '$1doodle') : markup
}

/** `currentMarkup` for every string in a JSON value. The value itself when nothing in it changes. */
export function currentMarkupIn<Value>(value: Value): Value {
  if (typeof value === 'string') return currentMarkup(value) as Value
  if (Array.isArray(value)) {
    const items = value.map(currentMarkupIn)
    return items.some((item, at) => item !== value[at]) ? (items as Value) : value
  }
  if (value === null || typeof value !== 'object') return value
  const entries = Object.entries(value).map(([key, item]) => [key, currentMarkupIn<unknown>(item)] as const)
  const held = value as Record<string, unknown>
  return entries.some(([key, item]) => item !== held[key]) ? (Object.fromEntries(entries) as Value) : value
}

/** What an uploaded picture's id is derived from, with its canvas and bytes. Not renamed: the same picture
 *  has to come out under the id its canvas already holds it by. */
export const FRAME_ASSET_SEED = `${FORMER_NAME}:frame-asset\0`

/** Settings as the code names them. One given under both names counts under the current one. */
export function currentSettings<Values extends Record<string, string | undefined>>(values: Values): Values {
  const current: Record<string, string | undefined> = { ...values }
  for (const [name, value] of Object.entries(values)) {
    if (!name.startsWith(`${FORMER_NAME.toUpperCase()}_`)) continue
    const now = `DOODLE_${name.slice(FORMER_NAME.length + 1)}`
    if (!current[now]?.trim()) current[now] = value
  }
  return current as Values
}

/** Request headers as the code names them, in place: an older client sends `doop-…` and `x-doop-…`. */
export function currentHeaders(headers: Record<string, string | string[] | undefined>): void {
  for (const name of Object.keys(headers)) {
    if (!/^(?:x-)?doop-/.test(name)) continue
    headers[name.replace(FORMER_NAME, 'doodle')] ??= headers[name]
  }
}

/** Response headers under both names, for a client that knows only the former. */
export function bothHeaderNames(headers: Record<string, string>): Record<string, string> {
  return {
    ...Object.fromEntries(Object.entries(headers).map(([name, value]) => [formerSpelling(name), value])),
    ...headers,
  }
}
