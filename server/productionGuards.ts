import { formerSpelling } from '../shared/formerNames.ts'

export const KNOWN_PLACEHOLDER_SECRETS: readonly string[] = [
  'change-me-please-not-for-production',
  'doodle-dev-secret-not-for-production',
  formerSpelling('doodle-dev-secret-not-for-production'),
]

export interface ProductionSecretInput {
  isProduction: boolean
  betterAuthSecret: string
  secretsEncryptionKeys: readonly unknown[]
}

export interface ProductionGuardResult {
  errors: string[]
  warnings: string[]
}

/**
 * Checks secret hygiene rules for production deployments:
 * - Rejects known placeholder BETTER_AUTH_SECRET values.
 * - Flags missing SECRETS_ENCRYPTION_KEYS so stored user credentials aren't
 *   silently left unencrypted.
 */
export function checkProductionSecrets(input: ProductionSecretInput): ProductionGuardResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!input.isProduction) return { errors, warnings }

  const secret = input.betterAuthSecret.trim()
  if (KNOWN_PLACEHOLDER_SECRETS.includes(secret)) {
    errors.push(
      'BETTER_AUTH_SECRET is set to a known placeholder value; generate a unique secret (e.g. openssl rand -hex 32).',
    )
  }

  if (input.secretsEncryptionKeys.length === 0) {
    warnings.push(
      'SECRETS_ENCRYPTION_KEYS is unset in production — user credentials will be stored unencrypted. Generate a key with openssl rand -base64 32.',
    )
  }

  return { errors, warnings }
}

/**
 * Enforces production secret hygiene at boot: logs warnings and throws if any
 * hard error is present.
 */
export function assertProductionSecrets(
  input: ProductionSecretInput,
  warn: (message: string) => void = console.warn,
): void {
  const { errors, warnings } = checkProductionSecrets(input)
  for (const warning of warnings) warn(warning)
  if (errors.length > 0) {
    throw new Error(`Invalid production secret configuration:\n${errors.map((e) => `  ${e}`).join('\n')}`)
  }
}
