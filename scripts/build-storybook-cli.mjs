import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

/* The Storybook CLI (cli/doodle-storybook.ts) as one file Doodle serves at /cli/doodle-storybook.mjs,
   for a Storybook only the developer's machine reaches. Spec: .context/specs/storybook-import.md. */
const out = new URL('../public/cli/', import.meta.url)
await mkdir(out, { recursive: true })
await build({
  entryPoints: [fileURLToPath(new URL('../cli/doodle-storybook.ts', import.meta.url))],
  outfile: fileURLToPath(new URL('doodle-storybook.mjs', out)),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  banner: { js: '#!/usr/bin/env node' },
  /* the page is handed functions by their source: keep it free of esbuild's helpers */
  keepNames: false,
  minify: false,
})
console.log('Built the Storybook CLI in public/cli')
