import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const read = (file: string) => readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
const json = (file: string) => (JSON.parse(read(file)) as { version: string }).version
const cargo = (file: string) => /^version = "([^"]+)"/m.exec(read(file))![1]
const locked = (file: string, name: string) => new RegExp(`name = "${name}"\\nversion = "([^"]+)"`).exec(read(file))![1]

it('gives the web app and both desktop shells one version', () => {
  const version = json('package.json')
  expect({
    package: json('desktop/package.json'),
    shell: json('desktop/src-tauri/tauri.conf.json'),
    shellCrate: cargo('desktop/src-tauri/Cargo.toml'),
    shellLock: locked('desktop/src-tauri/Cargo.lock', 'doodle-desktop'),
    chromium: json('desktop/src-tauri-chromium/tauri.conf.json'),
    chromiumCrate: cargo('desktop/src-tauri-chromium/Cargo.toml'),
    chromiumLock: locked('desktop/src-tauri-chromium/Cargo.lock', 'doodle-desktop-chromium'),
  }).toEqual({
    package: version,
    shell: version,
    shellCrate: version,
    shellLock: version,
    chromium: version,
    chromiumCrate: version,
    chromiumLock: version,
  })
  const released = JSON.parse(read('.release-please-manifest.json')) as Record<string, string>
  expect(released.desktop).toBe(released['.'])
})
