import sharp from 'sharp'

/** The smaller picture formats a render is offered in, made from its PNG. */
export const SMALL_FORMATS = ['webp', 'avif'] as const
export type SmallFormat = (typeof SMALL_FORMATS)[number]

export function isSmallFormat(ext: string): ext is SmallFormat {
  return (SMALL_FORMATS as readonly string[]).includes(ext)
}

/* by the PNG's own bytes, which the preview cache keeps: the same picture asked for twice is made once,
   and forgotten together with its render */
const made = new WeakMap<Buffer, Map<string, Promise<Buffer>>>()

/* WebP holds no more than this on a side */
const WEBP_SIDE = 16383

export function toSmallFormat(png: Buffer, format: SmallFormat, quality: number): Promise<Buffer> {
  const kept = made.get(png) ?? new Map<string, Promise<Buffer>>()
  made.set(png, kept)
  const key = `${format}:${quality}`
  let picture = kept.get(key)
  if (!picture) {
    const image = sharp(png, { limitInputPixels: false })
    picture = (
      format === 'webp'
        ? image
            .resize({ width: WEBP_SIDE, height: WEBP_SIDE, fit: 'inside', withoutEnlargement: true })
            .webp({ quality })
        : /* the slow efforts take seconds on a tall page for a few per cent */
          image.avif({ quality: Math.round(quality * 0.7), effort: 2 })
    ).toBuffer()
    kept.set(key, picture)
    picture.catch(() => kept.delete(key))
  }
  return picture
}
