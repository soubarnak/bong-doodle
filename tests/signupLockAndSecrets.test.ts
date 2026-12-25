import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { getTableColumns } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { DEFAULT_INSTANCE_SETTINGS } from '../shared/instanceSettings.ts'
import { instanceSettings } from '../server/db/schema.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const guardsPath = path.join(ROOT, 'server', 'productionGuards.ts')
const envPath = path.join(ROOT, 'server', 'env.ts')
const composePath = path.join(ROOT, 'docker-compose.yml')

interface ProductionGuardsModule {
  KNOWN_PLACEHOLDER_SECRETS?: readonly string[]
  checkProductionSecrets: (input: {
    isProduction: boolean
    betterAuthSecret: string
    secretsEncryptionKeys: readonly unknown[]
  }) => { errors: string[]; warnings: string[] }
  assertProductionSecrets: (
    input: {
      isProduction: boolean
      betterAuthSecret: string
      secretsEncryptionKeys: readonly unknown[]
    },
    warn?: (message: string) => void,
  ) => void
}

async function loadGuards(): Promise<ProductionGuardsModule> {
  expect(existsSync(guardsPath), 'server/productionGuards.ts must exist').toBe(true)
  return (await import('../server/productionGuards.ts')) as ProductionGuardsModule
}

describe('AC-4: sign-ups closed by default', () => {
  it('test_ac4_default_instance_settings_closes_signup', () => {
    expect(DEFAULT_INSTANCE_SETTINGS.emailPasswordSignup).toBe(false)
  })

  it('test_ac4_schema_default_closes_signup', () => {
    const columns = getTableColumns(instanceSettings)
    expect(columns.emailPasswordSignup.default).toBe(false)
  })
})

describe('AC-5: production secret hygiene guards', () => {
  it('test_ac5_production_guard_rejects_placeholder_secrets', async () => {
    const guards = await loadGuards()
    const validKey = { id: 'k1', key: Buffer.alloc(32, 1) }

    for (const placeholder of ['change-me-please-not-for-production', 'doodle-dev-secret-not-for-production']) {
      const result = guards.checkProductionSecrets({
        isProduction: true,
        betterAuthSecret: placeholder,
        secretsEncryptionKeys: [validKey],
      })
      expect(result.errors.length, `expected error for placeholder ${placeholder}`).toBeGreaterThan(0)
      expect(result.errors.join('\n')).toMatch(/BETTER_AUTH_SECRET/i)

      expect(() =>
        guards.assertProductionSecrets({
          isProduction: true,
          betterAuthSecret: placeholder,
          secretsEncryptionKeys: [validKey],
        }),
      ).toThrow(/BETTER_AUTH_SECRET/i)
    }

    // Valid secret in production passes
    const ok = guards.checkProductionSecrets({
      isProduction: true,
      betterAuthSecret: 'a-strong-random-production-secret-0123456789abcdef',
      secretsEncryptionKeys: [validKey],
    })
    expect(ok.errors).toEqual([])
    expect(ok.warnings).toEqual([])

    // Non-production allows placeholder secret
    const dev = guards.checkProductionSecrets({
      isProduction: false,
      betterAuthSecret: 'doodle-dev-secret-not-for-production',
      secretsEncryptionKeys: [],
    })
    expect(dev.errors).toEqual([])
  })

  it('test_ac5_production_guard_flags_missing_encryption_keys', async () => {
    const guards = await loadGuards()
    const warnings: string[] = []

    const result = guards.checkProductionSecrets({
      isProduction: true,
      betterAuthSecret: 'a-strong-random-production-secret-0123456789abcdef',
      secretsEncryptionKeys: [],
    })
    expect(
      result.errors.length + result.warnings.length,
      'missing SECRETS_ENCRYPTION_KEYS in production must be flagged',
    ).toBeGreaterThan(0)
    expect([...result.errors, ...result.warnings].join('\n')).toMatch(/SECRETS_ENCRYPTION_KEYS/)

    guards.assertProductionSecrets(
      {
        isProduction: true,
        betterAuthSecret: 'a-strong-random-production-secret-0123456789abcdef',
        secretsEncryptionKeys: [],
      },
      (msg) => warnings.push(msg),
    )
    expect(warnings.join('\n')).toMatch(/SECRETS_ENCRYPTION_KEYS/)
  })

  it('test_ac5_env_wires_production_guards', () => {
    const envSource = readFileSync(envPath, 'utf8')
    expect(envSource).toMatch(/productionGuards/)
  })
})

describe('AC-6: docker-compose persistent volume and secret hygiene', () => {
  it('test_ac6_docker_compose_persistent_volume', () => {
    const compose = readFileSync(composePath, 'utf8')
    expect(compose).toMatch(/^\s*-\s*doodle-data:\/app\/data\s*$/m)
    expect(compose).toMatch(/^volumes:\s*$[\s\S]*^\s*doodle-data:/m)
  })

  it('test_ac6_docker_compose_no_default_secrets', () => {
    const compose = readFileSync(composePath, 'utf8')
    expect(compose).not.toContain('change-me-please-not-for-production')
    expect(compose).not.toContain('doodle-dev-secret-not-for-production')
    expect(compose).not.toMatch(/^\s*POSTGRES_PASSWORD:\s*doodle\s*$/m)
    expect(compose).not.toMatch(new RegExp('postgres:\\/\\/doodle:' + 'doodle@'))
    expect(compose).toMatch(/^\s*SECRETS_ENCRYPTION_KEYS:/m)
    expect(compose).toMatch(/^\s*ADMIN_EMAILS:/m)
  })
})
