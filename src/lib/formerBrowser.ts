import { formerSpelling } from '../../shared/formerNames'

/* Runs before anything else on the page (src/main.tsx imports it first): what a browser or an installed
   desktop app still holds under the name this product had before, so nobody is signed out of a setting or
   loses the shell's buttons on the day the server is updated. */

/** What a desktop shell puts on the window, or calls there. */
const SHELL_BRIDGE = [
  'APP_MENU',
  'CLAUDE_CHOOSE',
  'CLAUDE_CLI',
  'CLAUDE_EXTENSION',
  'CLAUDE_INSTALL',
  'CLAUDE_LOGIN',
  'CLI_AGENTS',
  'CODEX_SETUP',
  'DESKTOP',
  'DESKTOP_PLATFORM',
  'LOCAL_FONTS',
  'MENU_KEYS',
  'OPEN_EXTERNAL',
  'SERVER_CHOOSE',
  'UPDATE_CARD',
  'VIBE_SETUP',
  'VIEW_MENU',
].map((name) => `__DOODLE_${name}__`)

type Scope = Record<string, unknown>

/** Whether this page runs in a desktop shell from before the rename. */
export function isFormerShell(scope: object = globalThis): boolean {
  return formerSpelling('__DOODLE_DESKTOP__') in scope
}

/** One value under both names, whichever side sets it: the shell injects some and calls others. */
export function bridgeFormerShell(scope: object = globalThis): void {
  if (!isFormerShell(scope)) return
  const window = scope as Scope
  for (const name of SHELL_BRIDGE) {
    if (name in window) continue
    const former = formerSpelling(name)
    Object.defineProperty(window, name, {
      configurable: true,
      get: () => window[former],
      set: (value: unknown) => {
        window[former] = value
      },
    })
  }
}

/** Moves saved settings to the names they are read by now. One already saved under the new name wins. */
export function moveFormerStorage(storage: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>) {
  const former = formerSpelling('doodle')
  const keys = Array.from({ length: storage.length }, (_, at) => storage.key(at)).filter(
    (key): key is string => !!key && new RegExp(`^${former}(?![a-z])`).test(key),
  )
  for (const key of keys) {
    const current = `doodle${key.slice(former.length)}`
    const value = storage.getItem(key)
    if (value !== null && storage.getItem(current) === null) storage.setItem(current, value)
    storage.removeItem(key)
  }
}

bridgeFormerShell()
try {
  moveFormerStorage(localStorage)
  moveFormerStorage(sessionStorage)
} catch {
  /* storage is blocked or full: settings start from their defaults */
}
