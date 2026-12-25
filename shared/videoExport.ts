/** What a video of a frame can be: the container, its length, its pictures a second and its size. */
export const VIDEO_FORMATS = ['mp4', 'webm'] as const
export type VideoFormat = (typeof VIDEO_FORMATS)[number]

export const VIDEO_SECONDS = [3, 5, 10, 15] as const
export const MAX_VIDEO_SECONDS = 15
export const VIDEO_RATES = [24, 30, 60] as const
export const VIDEO_SCALES = [0.5, 1, 1.5, 2] as const

/* one picture in memory and in the encoder: 4K, which every encoder and player here takes */
const MAX_VIDEO_PIXELS = 3840 * 2160
const MAX_VIDEO_SIDE = 4096

export interface VideoSettings {
  format: VideoFormat
  seconds: number
  rate: number
  scale: number
}

export const DEFAULT_VIDEO: VideoSettings = { format: 'mp4', seconds: 5, rate: 30, scale: 1 }

/** A length, rate and scale inside what a server makes, whatever was asked for. */
export function videoSettings(raw: Partial<Record<keyof VideoSettings, unknown>>): VideoSettings {
  const within = (value: unknown, min: number, max: number, fallback: number) => {
    const number = Number(value ?? fallback)
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
  }
  return {
    format: VIDEO_FORMATS.find((format) => format === raw.format) ?? DEFAULT_VIDEO.format,
    seconds: within(raw.seconds, 0.5, MAX_VIDEO_SECONDS, DEFAULT_VIDEO.seconds),
    rate: VIDEO_RATES.find((rate) => rate === Number(raw.rate)) ?? DEFAULT_VIDEO.rate,
    scale: within(raw.scale, 0.25, 2, DEFAULT_VIDEO.scale),
  }
}

/** The video's size: the frame's at `scale`, smaller where that is past what can be made, both sides even as the
 *  common encoders need them. */
export function videoSize(frame: { width: number; height: number }, scale: number) {
  const width = Math.max(1, frame.width)
  const height = Math.max(1, frame.height)
  const fitted = Math.min(
    scale,
    Math.sqrt(MAX_VIDEO_PIXELS / (width * height)),
    MAX_VIDEO_SIDE / Math.max(width, height),
  )
  const even = (side: number) => Math.max(2, Math.floor((side * fitted) / 2) * 2)
  return { scale: fitted, width: even(width), height: even(height) }
}
