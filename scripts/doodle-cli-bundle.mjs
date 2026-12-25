import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

/* The doodle CLI (cli/doodle.ts) as one dependency-free file, for the two places it ships from:
   Doodle's own /cli/doodle.mjs (scripts/build-doodle-cli.mjs) and the npm package
   (scripts/pack-doodle-cli.mjs). One build, so both are the same CLI. */
const root = new URL('../', import.meta.url)

/** The npm package's manifest (cli/package.json). Its version is the CLI's own, released on
 *  its own tag like the desktop app's and the editor extension's (.context/RELEASE.md). */
export async function cliManifest() {
  return JSON.parse(await readFile(new URL('cli/package.json', root), 'utf8'))
}

export async function bundleCli(outfile) {
  const { version } = await cliManifest()
  await build({
    entryPoints: [fileURLToPath(new URL('cli/doodle.ts', root))],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    banner: { js: '#!/usr/bin/env node' },
    define: { DOODLE_CLI_VERSION: JSON.stringify(version) },
    minify: false,
  })
}
