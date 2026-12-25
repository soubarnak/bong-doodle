/* What a browser downloads before a page can be used, weighed after `bun run build` and held to a limit, so the
   first load does not grow back a little at a time. A page weighs the app's entry and everything it imports
   directly; a file loaded later (a language, analytics, a tool someone opens) is not part of it.

   node scripts/check-first-load.mjs [dist folder] */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

const dist = process.argv[2] ?? 'dist'
/** Limits in kB of JavaScript and CSS as sent (brotli). Raise one only for something every visitor needs at once. */
const LIMITS = [
  { page: 'sign-in', file: 'src/pages/AuthPage.tsx', limit: 465 },
  { page: 'home', file: 'src/pages/Home.tsx', limit: 550 },
  { page: 'canvas', file: 'src/pages/CanvasPage.tsx', limit: 780 },
]

const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'))

function filesOf(name, seen = new Set(), files = new Set()) {
  if (seen.has(name)) return files
  seen.add(name)
  const chunk = manifest[name]
  if (!chunk) throw new Error(`${name} is not in the build's manifest`)
  files.add(chunk.file)
  for (const css of chunk.css ?? []) files.add(css)
  for (const next of chunk.imports ?? []) filesOf(next, seen, files)
  return files
}

const weights = new Map()
/** kB of a built file as the server sends it (brotli at the quality server/app.ts uses). */
function weigh(file) {
  if (!weights.has(file)) {
    const sent = brotliCompressSync(readFileSync(join(dist, file)), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
    })
    weights.set(file, sent.length / 1000)
  }
  return weights.get(file)
}

let failed = false
for (const { page, file, limit } of LIMITS) {
  const files = filesOf(file, new Set(), filesOf('index.html'))
  const total = [...files].reduce((sum, each) => sum + weigh(each), 0)
  const over = total > limit
  failed ||= over
  console.log(
    `${over ? 'over ' : 'ok   '} ${page.padEnd(8)} ${total.toFixed(0).padStart(4)} of ${limit} kB, ${files.size} files`,
  )
}
if (failed) {
  console.error('\nThe first load is over its limit. Load the new part when it is needed (src/lib/lazyPart.ts).')
  process.exitCode = 1
}
