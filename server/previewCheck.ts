import { desc, inArray } from 'drizzle-orm'
import { db } from './db/index.ts'
import * as t from './db/schema.ts'
import { env } from './env.ts'
import { reportError } from './errorReports.ts'
import { guardPublicPageRequests } from './publicUrl.ts'
import { openIsolatedPage, rendererAvailable } from './screenshot.ts'
import { storedFile } from './storedFiles.ts'

/* once the server has its first visitors behind it: the check starts a browser */
const CHECK_AFTER_MS = 30_000
const LOAD_TIMEOUT_MS = 10_000

/** Whether a preview can show this server's newest uploaded picture; null when none was uploaded.
 *  Broken pictures in previews went unnoticed for weeks because the app itself showed them. */
export async function previewShowsUploads(): Promise<boolean | null> {
  const [newest] = await db
    .select({ id: t.assets.id, ext: t.assets.ext })
    .from(t.assets)
    .where(inArray(t.assets.mime, ['image/png', 'image/jpeg', 'image/webp']))
    .orderBy(desc(t.assets.createdAt))
    .limit(1)
  if (!newest) return null
  const { page, close } = await openIsolatedPage({ priority: 'background' })
  try {
    await guardPublicPageRequests(page, { stored: storedFile })
    const src = `${new URL(env.BETTER_AUTH_URL).origin}/a/${newest.id}.${newest.ext}`
    await page.setContent(`<!doctype html><img src="${src}">`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS })
    return await page.evaluate(() => (document.querySelector('img')?.naturalWidth ?? 0) > 0)
  } finally {
    await close()
  }
}

/** Say in the log, once after start-up, when previews would come out with broken pictures. */
export function startPreviewCheck(): void {
  if (!rendererAvailable()) {
    console.warn('⟡ previews          no browser found, so agents get no screenshots and frames no previews')
    return
  }
  const timer = setTimeout(() => {
    previewShowsUploads()
      .then((shown) => {
        if (shown === false) throw new Error('an uploaded picture does not load in previews')
        if (shown) console.log('⟡ previews          uploaded pictures load')
      })
      .catch((error: unknown) => {
        console.error('⟡ previews          check failed:', error)
        reportError(error, { where: 'previews.check' })
      })
  }, CHECK_AFTER_MS)
  timer.unref()
}
