import type { Express } from 'express'
import { DESKTOP_UPDATE_FEED } from '../../shared/links.ts'

/**
 * Where the desktop app looks for a newer shell. The address is built into the
 * app, so this step in between lets the feed move without shipping a new one.
 * With no feed set it answers 204, which the updater reads as "up to date".
 */
export function mountDesktopUpdates(app: Express, feed: string | null = DESKTOP_UPDATE_FEED) {
  app.get('/desktop/latest.json', (_req, res) => {
    res.set('Cache-Control', 'no-cache')
    if (feed) res.redirect(302, feed)
    else res.sendStatus(204)
  })
}
