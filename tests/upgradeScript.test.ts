/* scripts/upgrade-bong-doodle.sh with real git and stand-ins for podman, systemctl and curl. */
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'upgrade-bong-doodle.sh')

function machine() {
  const dir = mkdtempSync(path.join(tmpdir(), 'doodle-upgrade-'))
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], { cwd, encoding: 'utf8' }).trim()
  const origin = path.join(dir, 'origin')
  mkdirSync(path.join(origin, 'deploy', 'quadlets'), { recursive: true })
  git(origin, 'init', '-q', '-b', 'main')
  const commit = (version: string) => {
    writeFileSync(path.join(origin, 'Dockerfile'), version)
    writeFileSync(path.join(origin, 'deploy', 'quadlets', 'app.container'), '')
    git(origin, 'add', '-A')
    git(origin, 'commit', '-q', '-m', version)
    return git(origin, 'rev-parse', 'HEAD')
  }
  const old = commit('v1')
  git(dir, 'clone', '-q', origin, 'checkout')
  const checkout = path.join(dir, 'checkout')
  const images = path.join(dir, 'images')
  const bin = path.join(dir, 'bin')
  mkdirSync(images)
  mkdirSync(bin)
  writeFileSync(path.join(images, 'latest'), 'v1')
  const tool = (name: string, body: string) => {
    writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(path.join(bin, name), 0o755)
  }
  /* an image is a file named for its tag, holding the Dockerfile it was built from */
  tool(
    'podman',
    `case "$1" in
      image) [[ -f "$IMAGES/\${3##*:}" ]] ;;
      build) [[ "$(cat Dockerfile)" != unbuildable ]] && cp Dockerfile "$IMAGES/next" ;;
      tag) cp "$IMAGES/\${2##*:}" "$IMAGES/\${3##*:}" ;;
    esac`,
  )
  tool('systemctl', `[[ "$2" != restart ]] || cp "$IMAGES/latest" "$IMAGES/../running"`)
  tool('curl', `[[ "$(cat "$IMAGES/../running")" != broken ]]`)
  const upgrade = (...args: string[]) => {
    const done = spawnSync('bash', [SCRIPT, ...args], {
      cwd: checkout,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, IMAGES: images, HEALTH_WAIT_S: '1' },
    })
    return { code: done.status, said: done.stdout + done.stderr }
  }
  const running = () => {
    const file = path.join(dir, 'running')
    return existsSync(file) ? readFileSync(file, 'utf8') : 'v1'
  }
  return { checkout, commit, git, old, running, upgrade, head: () => git(checkout, 'rev-parse', 'HEAD') }
}

describe.skipIf(process.platform === 'win32')('upgrading a Podman installation', () => {
  it('moves to the newest version, and back to the one before', () => {
    const it = machine()
    expect(it.upgrade().said).toContain('Already on the newest version')
    const next = it.commit('v2')
    expect(it.upgrade()).toMatchObject({ code: 0 })
    expect([it.running(), it.head()]).toEqual(['v2', next])
    expect(it.upgrade('--back')).toMatchObject({ code: 0 })
    expect([it.running(), it.head()]).toEqual(['v1', it.old])
    expect(it.upgrade()).toMatchObject({ code: 0 })
    expect(it.running()).toBe('v2')
  })

  it('puts the old version back when the new one does not answer', () => {
    const it = machine()
    it.commit('broken')
    const { code, said } = it.upgrade()
    expect(code).toBe(1)
    expect(said).toContain('is running again')
    expect([it.running(), it.head()]).toEqual(['v1', it.old])
  })

  it('leaves the old version running when the build fails', () => {
    const it = machine()
    it.commit('unbuildable')
    const { code, said } = it.upgrade()
    expect(code).toBe(1)
    expect(said).toContain('still running')
    expect([it.running(), it.head()]).toEqual(['v1', it.old])
  })

  it('changes nothing on a dry run or in a checkout with changes of its own', () => {
    const it = machine()
    it.commit('v2')
    expect(it.upgrade('--dry-run').said).toContain('would run: podman build')
    expect([it.running(), it.head()]).toEqual(['v1', it.old])
    writeFileSync(path.join(it.checkout, 'Dockerfile'), 'mine')
    expect(it.upgrade().said).toContain('changes of its own')
    expect(it.running()).toBe('v1')
  })
})
