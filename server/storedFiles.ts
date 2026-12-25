import { env } from './env.ts'

/**
 * The files this server keeps, read in-process for a page it renders itself. A preview used to
 * ask for them at the public address like any visitor, and a server that cannot reach its own
 * public address (behind a tunnel, a proxy or a home router) drew a broken picture in every
 * preview while the same design looked right in the app.
 */

export interface StoredFile {
  body: Buffer
  mime: string
}

/** The file at one of this server's own addresses; undefined when the address is not a stored
 *  file's, null when it is and there is no such file. */
export function storedFile(url: URL): Promise<StoredFile | null> | undefined {
  if (url.origin !== new URL(env.BETTER_AUTH_URL).origin) return undefined
  return /^\/(a|bg|icons\/iconify|photos\/pexels)\//.test(url.pathname) ? read(url) : undefined
}

/* the stores load with the first file read: they bring the image library, which starting a browser does not need */
async function read(url: URL): Promise<StoredFile | null> {
  const asset = /^\/a\/([A-Za-z0-9_-]+)\.([a-z0-9]+)$/.exec(url.pathname)
  if (asset) {
    const { getAsset } = await import('./assets.ts')
    const found = await getAsset(asset[1]!)
    return found && found.meta.ext === asset[2] ? { body: found.buf, mime: found.meta.mime } : null
  }
  const background = /^\/bg\/([^/]+)$/.exec(url.pathname)
  if (background) {
    const [{ keyForFile }, storage] = await Promise.all([import('./backgrounds.ts'), import('./storage.ts')])
    const key = keyForFile(background[1]!)
    const body = key && (await storage.getObject(key))
    return body ? { body, mime: 'image/webp' } : null
  }
  const [{ hostedIconSvg }, { hostedPhoto }] = await Promise.all([import('./iconProxy.ts'), import('./photoProxy.ts')])
  const icon = await hostedIconSvg(url)
  if (icon) return { body: icon, mime: 'image/svg+xml' }
  const photo = await hostedPhoto(url)
  return photo ? { body: photo, mime: url.pathname.endsWith('.png') ? 'image/png' : 'image/jpeg' } : null
}
