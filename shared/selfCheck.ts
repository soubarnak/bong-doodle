/** What a self-check looks at, in the order it shows them. */
export const SELF_CHECKS = ['address', 'live', 'agents', 'database', 'storage', 'pictures', 'email', 'signups'] as const
export type SelfCheckId = (typeof SELF_CHECKS)[number]

/** Why a check is not fine: each has its own sentence saying what to do. */
export const SELF_CHECK_REASONS = [
  'address-unreachable',
  'address-other',
  'address-insecure',
  'live-blocked',
  'agents-unreachable',
  'agents-address',
  'database-failed',
  'storage-failed',
  'pictures-missing',
  'pictures-failed',
  'email-off',
  'email-failed',
  'signups-open',
] as const
export type SelfCheckReason = (typeof SELF_CHECK_REASONS)[number]

export interface SelfCheckResult {
  id: SelfCheckId
  /** `warn` works but is worth a look; `fail` does not work */
  state: 'ok' | 'warn' | 'fail'
  reason?: SelfCheckReason
  /** what the server saw, in its own words: an address, an error message */
  detail?: string
  ms: number
}
