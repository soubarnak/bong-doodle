import type { CaptureOptions, Properties } from 'posthog-js'

/* Analytics, as the rest of the app sees it. The SDK itself (src/lib/posthogClient.ts) is loaded after the page has
   started, and only when the build carries a key; until it arrives calls are kept and then replayed in order, with
   the time each event really happened. Nothing here waits for it, and a browser that refuses to load it only loses
   the analytics. */

type Client = typeof import('./posthogClient')

/* The key is inlined at build time, so a build that never saw it ships an app with analytics silently off. Warn
   rather than throw: a missing key must not white-screen a fresh clone that hasn't copied .env.example yet. */
const enabled = Boolean(import.meta.env.VITE_POSTHOG_KEY)

let client: Client | null = null
let waiting: ((client: Client) => void)[] | null = enabled ? [] : null

function withClient(run: (client: Client) => void): void {
  if (client) run(client)
  else waiting?.push(run)
}

if (enabled) {
  import('./posthogClient').then(
    (loaded) => {
      client = loaded
      const calls = waiting ?? []
      waiting = null
      for (const run of calls) run(loaded)
    },
    () => {
      waiting = null
    },
  )
} else {
  console.warn('VITE_POSTHOG_KEY is unset — PostHog is disabled and no events will be sent.')
}

export const posthog = {
  capture(event: string, properties?: Properties): void {
    const options: CaptureOptions | undefined = client ? undefined : { timestamp: new Date() }
    withClient(({ posthog: sdk }) => sdk.capture(event, properties, options))
  },
  identify(id: string, properties?: Properties): void {
    withClient(({ posthog: sdk }) => sdk.identify(id, properties))
  },
  reset(): void {
    withClient(({ posthog: sdk }) => sdk.reset())
  },
}

/** Call on every identify: stops replay for internal accounts, (re)starts it for the others. */
export function syncReplayForUser(email: string | null | undefined): void {
  withClient((loaded) => loaded.syncReplayForUser(email))
}

/** An error the page caught and contained (an error boundary), which the SDK's own capture never sees. */
export function captureCaughtError(error: Error, properties: Record<string, unknown>): void {
  withClient((loaded) => loaded.captureCaughtError(error, properties))
}

/** An admin viewing as another user: nothing of it is recorded under the customer. */
export function suspendAnalyticsWhileImpersonating(): void {
  withClient((loaded) => loaded.suspendAnalyticsWhileImpersonating())
}

/** The support chat bubble: shown around the editor, never over it. */
export function setSupportWidgetVisible(visible: boolean): void {
  withClient((loaded) => loaded.setSupportWidgetVisible(visible))
}

/** "Contact support": opens the chat. False when there is none to open. */
export function openSupportChat(): boolean {
  return client?.openSupportChat() ?? false
}
