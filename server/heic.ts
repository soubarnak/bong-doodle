import { Worker } from 'node:worker_threads'

const HEIC_BRANDS = /^(?:heic|heix|heim|heis|hevc|hevx)$/
/** A decode that takes longer than this is stuck, or fed something made to be slow. */
const TIMEOUT_MS = 30_000

/** An iPhone's photo: HEIF whose picture is HEVC. Told by its bytes, as every upload is. */
export function isHeic(buf: Buffer): boolean {
  if (buf.length < 16 || buf.toString('latin1', 4, 8) !== 'ftyp') return false
  const end = Math.min(buf.readUInt32BE(0), buf.length, 256)
  /* the brand, then four bytes of version, then the brands it is also readable as */
  for (let i = 8; i + 4 <= end; i += i === 8 ? 8 : 4)
    if (HEIC_BRANDS.test(buf.toString('latin1', i, i + 4))) return true
  return false
}

/* one at a time: a photo is some 50 MB of pixels while it is read */
let last: Promise<unknown> = Promise.resolve()

/** The photo as a WebP, which every browser shows. Throws when it can't be read. */
export function heicToWebp(buf: Buffer): Promise<Buffer> {
  const next = last.then(() => convert(buf))
  last = next.catch(() => undefined)
  return next
}

function convert(buf: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const unreadable = () => reject(new Error('this HEIC photo could not be read; save it as JPG and try again'))
    const worker = new Worker(new URL('./heicWorker.mjs', import.meta.url), {
      workerData: buf,
      stderr: true,
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    })
    const timer = setTimeout(() => void worker.terminate(), TIMEOUT_MS)
    worker.once('message', (webp: Uint8Array) => resolve(Buffer.from(webp)))
    worker.once('error', unreadable)
    /* settled already when the picture came */
    worker.once('exit', () => {
      clearTimeout(timer)
      unreadable()
    })
  })
}
