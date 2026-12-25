import { beforeAll, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

/*
 * The doodle CLI as an npm package (scripts/pack-doodle-cli.mjs): what `npm publish` would send,
 * and that installing it puts a working `doodle` on the PATH.
 */

const run = promisify(execFile)

/* On Windows `npm`, and the `doodle` a global install makes, are `.cmd` shims, which only a shell
   runs (Node refuses to spawn one without), and a global install puts its shims in the prefix
   itself rather than in `prefix/bin`. The shell gets one command line, so a word with a space
   is quoted; only such a word: a quoted bare `npm` makes cmd look for the shim's own files
   under the working directory. */
const windows = process.platform === 'win32'
const quoted = (word: string) => (/[\s"]/.test(word) ? `"${word}"` : word)
const shimmed = (command: string, args: string[], options: { cwd?: string } = {}) =>
  windows ? run(quoted(command), args.map(quoted), { ...options, shell: true }) : run(command, args, options)
const npm = (args: string[], options: { cwd?: string } = {}) => shimmed('npm', args, options)
const installedBin = (prefix: string, name: string) =>
  windows ? join(prefix, `${name}.cmd`) : join(prefix, 'bin', name)

interface Manifest {
  name: string
  repository: { url: string }
  version: string
  bin: Record<string, string>
  dependencies?: Record<string, string>
  engines: { node: string }
}

describe('the doodle CLI package', () => {
  let manifest: Manifest

  beforeAll(async () => {
    await run('node', ['scripts/pack-doodle-cli.mjs'])
    manifest = JSON.parse(readFileSync('cli/dist/package.json', 'utf8')) as Manifest
  }, 60_000)

  it('carries its own version and one dependency-free file', async () => {
    const own = JSON.parse(readFileSync('cli/package.json', 'utf8')) as { version: string }
    expect(manifest).toMatchObject({
      name: '@bongbetic/doodle-cli',
      version: own.version,
      bin: { doodle: 'doodle.mjs' },
    })
    expect(own.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(manifest.dependencies).toBeUndefined()
    expect(manifest.engines.node).toBe('>=20')
    /* npm's trusted publishing holds this against the repository of publish-cli.yml */
    expect(manifest.repository.url).toBe('git+https://github.com/soubarnak/bong-doodle.git')

    const { stdout } = await npm(['pack', '--dry-run', '--json'], { cwd: 'cli/dist' })
    const [packed] = JSON.parse(stdout) as [{ files: { path: string }[] }]
    const expected = ['README.md', 'doodle.mjs', 'package.json', ...(existsSync('LICENSE') ? ['LICENSE'] : [])]
    expect(packed.files.map((file) => file.path).sort()).toEqual(expected.sort())
  })

  it('installs a `doodle` command that runs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'doodle-cli-npm-'))
    try {
      const { stdout: tarball } = await npm(['pack', '--pack-destination', dir], { cwd: 'cli/dist' })
      await npm(['install', '--global', '--prefix', join(dir, 'prefix'), join(dir, tarball.trim())])
      const doodle = installedBin(join(dir, 'prefix'), 'doodle')
      expect((await shimmed(doodle, ['--version'])).stdout.trim()).toBe(manifest.version)
      expect((await shimmed(doodle, ['help'])).stdout).toContain('design on a Doodle canvas from the shell')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)
})
