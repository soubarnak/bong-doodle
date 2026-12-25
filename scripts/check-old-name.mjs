#!/usr/bin/env node
/* Fails when the name this project had before it was Bong Doodle comes back: in text, in a file's name or
   in something that ships. `bun run check:name` reads every tracked file; folders and archives given as
   arguments (dist/, a packed extension) are read as built files, where only the reading of the former
   names may remain.

   An exception is a file that has to spell the old name, with the reason and the release that removes it. */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const OLD = ['do', 'op'].join('')
const OLD_NAME = new RegExp(OLD, 'i')
const LATER = 'v0.22, two releases after the rename'

/** @type {Record<string, { why: string, until: string, atMost: number }>} */
const EXCEPTIONS = {
  NOTICE: { why: 'the attribution AGPL-3.0 section 5 asks for', until: 'never', atMost: 3 },
  'docs/rules.md': { why: 'only the owner edits the rules', until: 'the owner rewrites the line', atMost: 1 },
  'server/db/migrations/0003_motionless_colossus.sql': {
    why: 'a migration that has run is never edited',
    until: 'never',
    atMost: 1,
  },
  'shared/formerNames.ts': {
    why: 'reads designs, settings and requests in the former names',
    until: LATER,
    atMost: 40,
  },
  'public/doodle-sync.js': { why: 'pages that still load the former script', until: LATER, atMost: 1 },
  'desktop/src-tauri/src/former_home.rs': { why: 'moves the former app’s data', until: LATER, atMost: 8 },
  'desktop/src-tauri/src/appimage.rs': { why: 'opens links made for the former app', until: LATER, atMost: 1 },
  'desktop/src-tauri/src/codex.rs': { why: 'renames the former connection', until: LATER, atMost: 8 },
  'desktop/src-tauri/src/json_agents.rs': {
    reason: 'finds the entry an older app wrote for the same server',
    until: LATER,
    atMost: 1,
  },
  'desktop/src-tauri/src/vibe.rs': { why: 'renames the former connection', until: LATER, atMost: 8 },
  'desktop/src-tauri/tauri.conf.json': { why: 'opens links made for the former app', until: LATER, atMost: 1 },
  'desktop/src-tauri-chromium/tauri.conf.json': { why: 'opens links made for the former app', until: LATER, atMost: 1 },
}
/** Tests of the above spell what they feed in. */
const TESTS = new Set([
  'tests/access.server.test.ts',
  'tests/doodleCli.server.test.ts',
  'tests/formerNames.server.test.ts',
  'tests/formerNames.test.ts',
  'tests/mcp-tools.test.ts',
  'tests/outsideLinks.test.ts',
  'tests/webCapture.test.ts',
])

/** What shared/formerNames.ts and the sync script look like once built: the bare word as a string, the former
 *  extension id, and the pattern that finds former marks in a design. */
const SHIPPED = [
  new RegExp(`(["'\`])${OLD}(?:\\.${OLD})?\\1`, 'gi'),
  new RegExp(`\\(\\\\bdata-\\|<\\\\/\\?.{0,60}\\)${OLD}\\(.{0,260}`, 'g'),
]
/** Compressed pictures, fonts and films can spell anything; a source map repeats sources checked already. */
const BINARY = /\.(map|png|jpe?g|webp|avif|gif|ico|icns|woff2?|ttf|otf|br|gz|wasm|mp4|webm)$/
const ZIP = /\.(zip|vsix|mcpb|crx)$/
const TAR = /\.(tgz|tar\.gz)$/
const BIG = { maxBuffer: 1 << 28 }

/** @type {string[]} */
const problems = []

function checkRepository() {
  const files = execFileSync('git', ['ls-files', '-z'], { ...BIG, encoding: 'utf8' })
    .split('\0')
    .filter((path) => path && existsSync(path) && statSync(path).isFile())
  for (const path of files) {
    if (OLD_NAME.test(path)) problems.push(`${path}: the old name is in the file's name`)
    const found = readFileSync(path, 'latin1')
      .split('\n')
      .flatMap((line, index) => (OLD_NAME.test(line) ? [{ at: index + 1, line: line.trim() }] : []))
      /* a lock file's checksums can spell anything */
      .filter(({ line }) => !(path.endsWith('.lock') && line.includes('"sha')))
    const allowed = TESTS.has(path) ? Infinity : (EXCEPTIONS[path]?.atMost ?? 0)
    if (found.length > allowed) {
      for (const { at, line } of found) problems.push(`${path}:${at}: ${line.slice(0, 160)}`)
    } else if (!found.length && (EXCEPTIONS[path] || TESTS.has(path))) {
      problems.push(`${path}: no longer needs its exception in scripts/check-old-name.mjs`)
    }
  }
}

/** One built file, wherever it was packed. @param {string} shown @param {() => Buffer} read */
function checkBuiltFile(shown, read) {
  if (OLD_NAME.test(shown.slice(shown.lastIndexOf('/') + 1)))
    problems.push(`${shown}: the old name is in the file's name`)
  if (BINARY.test(shown)) return
  let text = read().toString('latin1')
  for (const pattern of SHIPPED) text = text.replace(pattern, '')
  for (const [near] of text.matchAll(new RegExp(`.{0,60}${OLD}.{0,60}`, 'gi')))
    problems.push(`${shown}: …${near.trim()}…`)
}

/** @param {string} path */
function checkBuilt(path) {
  const shown = relative('.', path) || path
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) checkBuilt(join(path, name))
    return
  }
  const zip = ZIP.test(path)
  if (!zip && !TAR.test(path)) return checkBuiltFile(shown, () => readFileSync(path))
  /* read out of the archive one entry at a time, so nothing is unpacked */
  const listed = zip ? execFileSync('unzip', ['-Z1', path], BIG) : execFileSync('tar', ['-tzf', path], BIG)
  for (const entry of listed.toString().split('\n')) {
    if (!entry || entry.endsWith('/')) continue
    const literal = entry.replace(/[[\]*?\\]/g, '\\$&')
    checkBuiltFile(`${shown}/${entry}`, () =>
      zip ? execFileSync('unzip', ['-p', path, literal], BIG) : execFileSync('tar', ['-xzOf', path, entry], BIG),
    )
  }
}

const targets = process.argv.slice(2)
if (targets.length) for (const path of targets) checkBuilt(path)
else checkRepository()

if (problems.length) {
  console.error(`The former product name is back in ${problems.length} place(s):\n`)
  for (const problem of problems.slice(0, 80)) console.error(`  ${problem}`)
  if (problems.length > 80) console.error(`  … and ${problems.length - 80} more`)
  process.exit(1)
}
console.log(`no former names${targets.length ? ` in ${targets.join(', ')}` : ''}`)
