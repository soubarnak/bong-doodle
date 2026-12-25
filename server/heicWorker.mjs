import decode from 'heic-decode'
import sharp from 'sharp'
import { Buffer } from 'node:buffer'
import { parentPort, workerData } from 'node:worker_threads'

/**
 * A photo from an iPhone as a WebP (server/heic.ts), on a thread of its own: decoding twelve million pixels
 * takes about a second, and nobody's canvas should wait for it. Plain JavaScript, like stallWatcher.mjs, so it
 * loads the same under vitest and in a built image.
 */

/* a photo is shown at a screen's size; this keeps one sharp on a 4K frame and well under the upload cap */
const MAX_SIDE = 4096
const MAX_PIXELS = 64_000_000

const images = await decode.all({ buffer: new Uint8Array(workerData) })
try {
  const [photo] = images
  if (!photo) throw new Error('no picture')
  if (photo.width * photo.height > MAX_PIXELS) throw new Error('too large')
  const { width, height, data } = await photo.decode()
  const webp = await sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
    raw: { width, height, channels: 4 },
  })
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer()
  parentPort?.postMessage(new Uint8Array(webp))
} finally {
  images.dispose()
}
