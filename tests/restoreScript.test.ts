import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeEach, expect, it } from 'vitest'

/* The backup and restore scripts end to end, on stand-ins for the Postgres tools. The same pair was run once on a
   real Postgres, and the server started on what came back (docs/deploy-2026-12.md). */

const scripts = path.join(import.meta.dirname, '..', 'scripts')
let dir = ''
let env: NodeJS.ProcessEnv = {}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'doodle-restore-'))
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const tool = (name: string, body: string) => {
    writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(path.join(bin, name), 0o755)
  }
  tool('pg_dump', 'for a in "$@"; do case "$a" in --file=*) echo "the database" > "${a#--file=}" ;; esac; done')
  tool('psql', 'echo "${TABLES:-0}"')
  tool('pg_restore', `cat > ${path.join(dir, 'restored.dump')}`)
  mkdirSync(path.join(dir, 'data', 'assets'), { recursive: true })
  writeFileSync(path.join(dir, 'data', 'assets', 'a.png'), 'a picture')
  env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, DATABASE_URL: 'postgres://nowhere/x', TMPDIR: dir }
  execFileSync(path.join(scripts, 'backup-bong-doodle.sh'), {
    env: { ...env, DATA_DIR: path.join(dir, 'data'), BACKUP_DIR: path.join(dir, 'backups') },
  })
})

const bundle = () => path.join(dir, 'backups', readdirSync(path.join(dir, 'backups'))[0]!)
const restore = (args: string[], more: NodeJS.ProcessEnv = {}) =>
  spawnSync(path.join(scripts, 'restore-bong-doodle.sh'), args, { env: { ...env, ...more }, encoding: 'utf8' })

it.skipIf(process.platform === 'win32')('puts the database and the uploads back into empty places', () => {
  const to = path.join(dir, 'new')
  const run = restore([bundle()], { DATA_DIR: to })
  expect(run.stderr).toBe('')
  expect(run.status).toBe(0)
  expect(readFileSync(path.join(to, 'assets', 'a.png'), 'utf8')).toBe('a picture')
  expect(readFileSync(path.join(dir, 'restored.dump'), 'utf8')).toBe('the database\n')
  expect(readdirSync(dir).filter((name) => name.startsWith('bong-doodle-restore.'))).toEqual([])
})

it.skipIf(process.platform === 'win32')('never writes over a database or a directory that holds something', () => {
  const full = restore([bundle()], { DATA_DIR: path.join(dir, 'new'), TABLES: '86' })
  expect(full.status).toBe(1)
  expect(full.stderr).toContain('already holds 86 tables')
  const files = restore([bundle()], { DATA_DIR: path.join(dir, 'data') })
  expect(files.status).toBe(1)
  expect(files.stderr).toContain('already holds files')
  expect(existsSync(path.join(dir, 'restored.dump'))).toBe(false)
})

it.skipIf(process.platform === 'win32')('tells a damaged bundle from a whole one', () => {
  expect(restore(['--check', bundle()]).status).toBe(0)
  const parts = path.join(dir, 'parts')
  mkdirSync(parts)
  execFileSync('tar', ['-xzf', bundle(), '-C', parts])
  writeFileSync(path.join(parts, 'postgres.dump'), 'something else')
  const bad = path.join(dir, 'bad.tar.gz')
  execFileSync('tar', ['-czf', bad, '-C', parts, ...readdirSync(parts)])
  const run = restore(['--check', bad])
  expect(run.status).toBe(1)
  expect(run.stderr).toContain('damaged')
})
