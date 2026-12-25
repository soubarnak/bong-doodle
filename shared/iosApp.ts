import { IOS_APP_ID } from './links.ts'

/** What Safari's Smart App Banner reads: it passes the argument to the iOS app's CanvasLink handler on
 *  Open. Null while there is no App Store listing to offer. */
export function canvasAppBanner(canvasId: string, origin: string, appId: string | null = IOS_APP_ID): string | null {
  if (!appId) return null
  return `app-id=${appId}, app-argument=doodle://canvas/${encodeURIComponent(canvasId)}?server=${encodeURIComponent(origin)}`
}
