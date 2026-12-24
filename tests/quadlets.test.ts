import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const QUADLETS_DIR = join(process.cwd(), 'deploy', 'quadlets')

const UNIT_FILES = [
  'bong-doodle.network',
  'bong-doodle-pg.volume',
  'bong-doodle-data.volume',
  'bong-doodle.build',
  'bong-doodle-db.container',
  'bong-doodle-app.container',
] as const

const readUnit = (name: string): string => readFileSync(join(QUADLETS_DIR, name), 'utf8')

const activeLines = (content: string): string[] =>
  content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith(';'))

describe('Fatboy Podman Quadlet units (deploy/quadlets)', () => {
  it('includes all 6 bong-doodle* unit files and README.md', () => {
    for (const file of UNIT_FILES) {
      expect(existsSync(join(QUADLETS_DIR, file)), `missing ${file}`).toBe(true)
    }
    expect(existsSync(join(QUADLETS_DIR, 'README.md')), 'missing README.md').toBe(true)
  })

  it('references consistent network, volumes, and build image across units', () => {
    const network = readUnit('bong-doodle.network')
    const pgVolume = readUnit('bong-doodle-pg.volume')
    const dataVolume = readUnit('bong-doodle-data.volume')
    const build = readUnit('bong-doodle.build')
    const db = activeLines(readUnit('bong-doodle-db.container'))
    const app = activeLines(readUnit('bong-doodle-app.container'))

    expect(network).toContain('[Network]')
    expect(network).toContain('NetworkName=bong-doodle')
    expect(pgVolume).toContain('[Volume]')
    expect(pgVolume).toContain('VolumeName=bong-doodle-pg')
    expect(dataVolume).toContain('[Volume]')
    expect(dataVolume).toContain('VolumeName=bong-doodle-data')
    expect(build).toContain('[Build]')
    expect(build).toContain('File=Dockerfile')
    expect(build).toMatch(/^ImageTag=.+/m)

    expect(db).toContain('Network=bong-doodle.network')
    expect(db).toContain('ContainerName=bong-doodle-db')
    expect(db.some((line) => line.startsWith('Volume=bong-doodle-pg.volume:/var/lib/postgresql/data'))).toBe(true)

    expect(app).toContain('Network=bong-doodle.network')
    expect(app).toContain('ContainerName=bong-doodle-app')
    expect(app).toContain('Image=bong-doodle.build')
    expect(app.some((line) => line.startsWith('Volume=bong-doodle-data.volume:/app/data'))).toBe(true)
    expect(app.some((line) => line.includes('bong-doodle-db.service'))).toBe(true)
  })

  it('binds bong-doodle-app only to localhost:4400, uses secrets, placeholder URL, StopTimeout=20, and CHROME_NO_SANDBOX note', () => {
    const rawApp = readUnit('bong-doodle-app.container')
    const app = activeLines(rawApp)
    const db = activeLines(readUnit('bong-doodle-db.container'))

    const publishPorts = app.filter((line) => line.startsWith('PublishPort='))
    expect(publishPorts).toEqual(['PublishPort=127.0.0.1:4400:4400'])

    expect(app).toContain('Environment=BETTER_AUTH_URL=https://doodle.example.com')
    expect(app).toContain('StopTimeout=20')
    expect(rawApp).toContain('CHROME_NO_SANDBOX')

    // Valid systemd Restart policy (not Docker's unless-stopped)
    expect(app).not.toContain('Restart=unless-stopped')
    expect(db).not.toContain('Restart=unless-stopped')

    const requiredAppSecrets = ['DATABASE_URL', 'BETTER_AUTH_SECRET', 'SECRETS_ENCRYPTION_KEYS']
    for (const target of requiredAppSecrets) {
      expect(
        app.some((line) => line.startsWith('Secret=') && line.includes(`target=${target}`)),
        `missing Podman Secret= for ${target}`,
      ).toBe(true)
      expect(
        app.some((line) => line.startsWith(`Environment=${target}=`)),
        `${target} must not be inline in Environment=`,
      ).toBe(false)
    }

    expect(
      app.some((line) => line.startsWith('Environment=SMTP_PASS=')),
      'SMTP_PASS must not be inline in Environment=',
    ).toBe(false)

    expect(
      db.some((line) => line.startsWith('Secret=') && line.includes('target=POSTGRES_PASSWORD')),
      'missing Podman Secret= for POSTGRES_PASSWORD',
    ).toBe(true)
    expect(
      db.some((line) => line.startsWith('Environment=POSTGRES_PASSWORD=')),
      'POSTGRES_PASSWORD must not be inline in Environment=',
    ).toBe(false)
  })

  it('documents human-owned Fatboy cutover steps in README.md', () => {
    const readme = readUnit('README.md')

    expect(readme).toContain('Podman 5.2+')
    expect(readme).toContain('loginctl enable-linger')
    expect(readme).toMatch(/WebSocket/i)
    expect(readme).toContain('SECRETS_ENCRYPTION_KEYS')
    expect(readme).toMatch(/off-server/i)
    expect(readme).toContain('ADMIN_EMAILS')
    expect(readme).toMatch(/SMTP/i)
    expect(readme).toMatch(/single[- ](instance|replica)/i)
    expect(readme).toContain('CHROME_NO_SANDBOX')
    expect(readme).toContain('scripts/backup-bong-doodle.sh')
  })
})
