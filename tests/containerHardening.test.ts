import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')
const DOCKERFILE_PATH = join(ROOT, 'Dockerfile')
const BACKUP_SCRIPT_PATH = join(ROOT, 'scripts', 'backup-bong-doodle.sh')

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function getRuntimeStage(dockerfile: string): string {
  const marker = 'FROM node:'
  const idx = dockerfile.indexOf(marker)
  expect(idx, 'Dockerfile must contain a Node runtime stage').toBeGreaterThanOrEqual(0)
  return dockerfile.slice(idx)
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('Dockerfile hardening', () => {
  const dockerfile = readFileSync(DOCKERFILE_PATH, 'utf8')
  const runtime = getRuntimeStage(dockerfile)

  it('creates /app/data owned by node:node before switching to USER node', () => {
    const mkdirIdx = runtime.search(/mkdir\s+-p\s+\/app\/data/)
    const chownIdx = runtime.search(/chown\s+(?:-R\s+)?node:node\s+\/app\/data/)
    const userIdx = runtime.search(/^USER\s+node\s*$/m)
    const cmdIdx = runtime.search(/^CMD\s+\["node",\s*"server\/index\.ts"\]\s*$/m)

    expect(mkdirIdx, 'must create /app/data').toBeGreaterThanOrEqual(0)
    expect(chownIdx, 'must chown /app/data to node:node').toBeGreaterThanOrEqual(0)
    expect(userIdx, 'must set USER node').toBeGreaterThanOrEqual(0)
    expect(cmdIdx, 'must preserve CMD ["node", "server/index.ts"]').toBeGreaterThanOrEqual(0)

    expect(mkdirIdx).toBeLessThan(userIdx)
    expect(chownIdx).toBeLessThan(userIdx)
    expect(userIdx).toBeLessThan(cmdIdx)
  })

  it('keeps CHROME_PATH=/usr/bin/chromium and configurable CHROME_NO_SANDBOX', () => {
    expect(runtime).toMatch(/CHROME_PATH=\/usr\/bin\/chromium/)
    expect(runtime).toMatch(/^ARG\s+CHROME_NO_SANDBOX=0\s*$/m)
    expect(runtime).toMatch(/CHROME_NO_SANDBOX=\$\{CHROME_NO_SANDBOX\}/)
  })

  it('preserves HEALTHCHECK against /healthz and CMD ["node", "server/index.ts"]', () => {
    expect(runtime).toMatch(/^HEALTHCHECK\b.*\/healthz/m)
    expect(runtime).toMatch(/^CMD\s+\["node",\s*"server\/index\.ts"\]\s*$/m)
  })
})

describe('scripts/backup-bong-doodle.sh', () => {
  it('passes bash -n syntax check and is executable', () => {
    execFileSync('bash', ['-n', BACKUP_SCRIPT_PATH], { stdio: 'pipe' })
    const mode = statSync(BACKUP_SCRIPT_PATH).mode
    expect(mode & 0o111, 'backup script must be executable').toBeGreaterThan(0)
  })

  it('supports DRY_RUN=1 without creating files and redacts DB credentials', () => {
    const base = makeTempDir('bong-backup-dry-')
    const backupDir = join(base, 'backups')
    const dataDir = join(base, 'data')
    const fakeUser = 'app'
    const fakeToken = ['redacted', 'test', 'val'].join('-')
    const fakeHost = 'db.internal:5432/bong_doodle'
    const fakeUrl = ['postgres://', `${fakeUser}:${fakeToken}`, '@', fakeHost].join('')

    const output = execFileSync('bash', [BACKUP_SCRIPT_PATH], {
      env: {
        ...process.env,
        DRY_RUN: '1',
        BACKUP_DIR: backupDir,
        DATA_DIR: dataDir,
        DATABASE_URL: fakeUrl,
        TIMESTAMP: '20261224T120000Z',
      },
      encoding: 'utf8',
    })

    expect(output).toContain('[dry-run]')
    expect(output).toContain('bong-doodle-backup-20261224T120000Z.tar.gz')
    expect(output).toContain(['postgres://', `${fakeUser}:***`, '@', fakeHost].join(''))
    expect(output).not.toContain(fakeToken)
    expect(existsSync(backupDir)).toBe(false)
  })

  it('fails cleanly when no database target is configured', () => {
    const base = makeTempDir('bong-backup-nodatabase-')
    const dataDir = join(base, 'data')
    mkdirSync(dataDir)

    let failed = false
    try {
      execFileSync('bash', [BACKUP_SCRIPT_PATH], {
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          BACKUP_DIR: join(base, 'backups'),
          DATA_DIR: dataDir,
        },
        stdio: 'pipe',
      })
    } catch {
      failed = true
    }

    expect(failed).toBe(true)
  })

  it('bundles pg_dump output, DATA_DIR archive, manifest, and valid SHA256SUMS atomically', () => {
    const base = makeTempDir('bong-backup-e2e-')
    const backupDir = join(base, 'backups')
    const dataDir = join(base, 'data')
    const extractDir = join(base, 'extract')
    const fakePgDump = join(base, 'fake-pg-dump')

    mkdirSync(join(dataDir, 'uploads'), { recursive: true })
    writeFileSync(join(dataDir, 'uploads', 'logo.txt'), 'bongbetic-asset\n', 'utf8')
    mkdirSync(extractDir, { recursive: true })

    // Minimal fake pg_dump that writes deterministic bytes to --file=...
    writeFileSync(
      fakePgDump,
      `#!/usr/bin/env bash
set -euo pipefail
out=""
for arg in "$@"; do
  case "$arg" in
    --file=*) out="\${arg#--file=}" ;;
  esac
done
if [[ -z "$out" ]]; then
  echo "missing --file" >&2
  exit 1
fi
printf 'FAKE-PG-DUMP-V1\\n' > "$out"
`,
      'utf8',
    )
    chmodSync(fakePgDump, 0o755)

    const fakeDbUrl = ['postgres://', 'app', '@', '127.0.0.1:5432/bong_doodle'].join('')
    execFileSync('bash', [BACKUP_SCRIPT_PATH], {
      env: {
        ...process.env,
        BACKUP_DIR: backupDir,
        DATA_DIR: dataDir,
        DATABASE_URL: fakeDbUrl,
        PG_DUMP_BIN: fakePgDump,
        TIMESTAMP: '20261224T123000Z',
      },
      stdio: 'pipe',
    })

    const bundlePath = join(backupDir, 'bong-doodle-backup-20261224T123000Z.tar.gz')
    expect(existsSync(bundlePath)).toBe(true)

    execFileSync('tar', ['-xzf', bundlePath, '-C', extractDir], { stdio: 'pipe' })

    const dumpBytes = readFileSync(join(extractDir, 'postgres.dump'))
    const dataArchiveBytes = readFileSync(join(extractDir, 'data.tar.gz'))
    const checksumsText = readFileSync(join(extractDir, 'SHA256SUMS'), 'utf8')
    const manifest = JSON.parse(readFileSync(join(extractDir, 'manifest.json'), 'utf8')) as {
      bundle: string
      timestamp: string
      artifacts: string[]
    }

    const dumpHash = createHash('sha256').update(dumpBytes).digest('hex')
    const dataHash = createHash('sha256').update(dataArchiveBytes).digest('hex')

    expect(dumpBytes.toString('utf8')).toBe('FAKE-PG-DUMP-V1\n')
    expect(checksumsText).toContain(`${dumpHash}  postgres.dump`)
    expect(checksumsText).toContain(`${dataHash}  data.tar.gz`)
    expect(manifest.bundle).toBe('bong-doodle-backup-20261224T123000Z.tar.gz')
    expect(manifest.timestamp).toBe('20261224T123000Z')
    expect(manifest.artifacts).toEqual(['postgres.dump', 'data.tar.gz', 'SHA256SUMS', 'manifest.json'])

    // Confirm uploaded file is inside data.tar.gz
    const dataExtractDir = join(base, 'data-extract')
    mkdirSync(dataExtractDir, { recursive: true })
    execFileSync('tar', ['-xzf', join(extractDir, 'data.tar.gz'), '-C', dataExtractDir], { stdio: 'pipe' })
    expect(readFileSync(join(dataExtractDir, 'uploads', 'logo.txt'), 'utf8')).toBe('bongbetic-asset\n')
  })
})
