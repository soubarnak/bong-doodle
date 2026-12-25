import { mkdir } from 'node:fs/promises'
import { bundleCli } from './doodle-cli-bundle.mjs'
import { fileURLToPath } from 'node:url'

/* The doodle CLI as the file Doodle serves at /cli/doodle.mjs, so a server hands out the CLI that
   matches its own tools. Behaviour: .context/reference/agents.md. */
const out = new URL('../public/cli/', import.meta.url)
await mkdir(out, { recursive: true })
await bundleCli(fileURLToPath(new URL('doodle.mjs', out)))
console.log('Built the doodle CLI in public/cli')
