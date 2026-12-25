import { nanoid } from 'nanoid'
import type { Frame } from '../shared/types.ts'
import { exportScaleSuffix } from '../shared/exportScale.ts'
import type { VideoSettings } from '../shared/videoExport.ts'
import { renderVideo, type FrameVideo } from './frameVideo.ts'
import { rateLimiter } from './rateLimit.ts'

/**
 * Videos being made and the last few made. A video takes from seconds to minutes, longer than a request may stay open
 * behind a proxy, so a caller starts one, asks how far it is, and fetches the file. Held in memory: a finished video
 * is a download, not a file the canvas keeps.
 */

const KEPT_MS = 20 * 60_000
const KEPT_BYTES = 256 * 1024 * 1024
/* waiting ones included; each is made alone, since filming keeps a processor busy */
const MAX_WAITING = 6

interface VideoJob {
  id: string
  fileName: string
  state: 'waiting' | 'making' | 'ready' | 'failed'
  progress: number
  error?: string
  video?: FrameVideo
  endedAt?: number
  done: Promise<void>
}

export type VideoStatus = Pick<VideoJob, 'id' | 'state' | 'progress' | 'error'> & {
  file?: string
  width?: number
  height?: number
  bytes?: number
  codec?: string
}

const jobs = new Map<string, VideoJob>()
const starts = rateLimiter({ limit: 6, windowMs: 60_000 })
let line: Promise<void> = Promise.resolve()

/** Drops finished videos that are old, and the oldest ones while all of them together are too big. */
function tidy(now = Date.now()): void {
  const ended = [...jobs.values()].filter((job) => job.endedAt !== undefined).sort((a, b) => b.endedAt! - a.endedAt!)
  let bytes = 0
  for (const [index, job] of ended.entries()) {
    bytes += job.video?.body.length ?? 0
    /* the newest stays whatever its size, or it could never be fetched */
    if (now - job.endedAt! > KEPT_MS || (index > 0 && bytes > KEPT_BYTES)) jobs.delete(job.id)
  }
}

export type VideoStart = { ok: true; status: VideoStatus } | { ok: false; error: string; status: 429 }

export function startVideo(frame: Frame, settings: VideoSettings, who: string): VideoStart {
  tidy()
  if ([...jobs.values()].filter((job) => job.endedAt === undefined).length >= MAX_WAITING)
    return { ok: false, status: 429, error: 'Several videos are being made. Try again in a minute.' }
  if (!starts.take(who)) return { ok: false, status: 429, error: 'Too many videos at once. Wait a minute.' }
  const name = frame.name.replace(/[^\w\- ]+/g, '').trim() || 'frame'
  const job: VideoJob = {
    id: nanoid(),
    fileName: `${name}${exportScaleSuffix(settings.scale)}.${settings.format}`,
    state: 'waiting',
    progress: 0,
    done: Promise.resolve(),
  }
  jobs.set(job.id, job)
  job.done = line = line.then(async () => {
    job.state = 'making'
    try {
      job.video = await renderVideo(frame, settings, (done) => (job.progress = done))
      job.state = 'ready'
    } catch (error) {
      console.error('[video]', error)
      job.state = 'failed'
      job.error = 'The video could not be made. A shorter or smaller one may work.'
    }
    job.endedAt = Date.now()
    tidy()
    setTimeout(tidy, KEPT_MS + 1000).unref()
  })
  return { ok: true, status: statusOf(job) }
}

function statusOf({ id, state, progress, error, video }: VideoJob): VideoStatus {
  if (!video) return { id, state, progress, error }
  const { width, height, codec, body } = video
  return { id, state, progress, file: `/api/videos/${id}/file`, width, height, bytes: body.length, codec }
}

export function videoStatus(id: string): VideoStatus | null {
  const job = jobs.get(id)
  return job ? statusOf(job) : null
}

/** The status once the video has ended, or as it stands after `ms`. */
export async function waitForVideo(id: string, ms: number): Promise<VideoStatus | null> {
  const job = jobs.get(id)
  if (!job) return null
  let timer: NodeJS.Timeout | undefined
  await Promise.race([job.done, new Promise((resolve) => (timer = setTimeout(resolve, ms)))])
  clearTimeout(timer)
  return statusOf(job)
}

export function videoFile(id: string): { fileName: string; mime: string; body: Buffer } | null {
  const job = jobs.get(id)
  return job?.video ? { fileName: job.fileName, mime: job.video.mime, body: job.video.body } : null
}
