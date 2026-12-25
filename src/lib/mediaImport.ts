import { isLottie, lottieMarkup, riveMarkup } from '../../shared/animationFiles'
import { DOODLE_ATTR } from '../../shared/doodleAttrs'
import { api } from './api'
import { t } from './i18n'

/** Photos an iPhone takes. Browsers other than Safari can't show one and may not know its type. */
export function isHeicFile(file: File): boolean {
  return /^image\/hei[cf]$/.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

function mediaKind(file: File): 'video' | 'lottie' | 'rive' | null {
  if (file.type === 'video/mp4' || file.type === 'video/webm' || /\.(?:mp4|m4v|webm)$/i.test(file.name)) return 'video'
  if (/\.json$/i.test(file.name)) return 'lottie'
  return /\.riv$/i.test(file.name) ? 'rive' : null
}

export function isMediaFile(file: File): boolean {
  return mediaKind(file) !== null
}

/** What an image or a video that is a canvas element by itself is styled with: it fills its frame. */
export const FILLS_ELEMENT =
  'position:absolute;left:0;top:0;width:100%;height:100%;box-sizing:border-box;margin:0;display:block;'

/** A document that is one canvas element: a transparent shell the size of what it holds. */
export function canvasElementHtml(content: (doc: Document) => Element[]): string {
  const doc = new DOMParser().parseFromString('<!doctype html><html><head></head><body></body></html>', 'text/html')
  doc.documentElement.style.cssText = 'width:100%;height:100%;margin:0;'
  doc.body.style.cssText = 'width:100%;height:100%;margin:0;'
  doc.body.setAttribute(DOODLE_ATTR.canvasElement, 'true')
  doc.body.append(...content(doc))
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}

interface MediaElement {
  size: { width: number; height: number }
  html: () => Promise<string>
}

/** A video or an animation file as a canvas element. Throws, in words for the person, for a file that is neither. */
export async function readMedia(canvasId: string, file: File, name: string): Promise<MediaElement> {
  const kind = mediaKind(file)
  if (kind === 'video') return readVideo(canvasId, file, name)
  let size = { width: 500, height: 500 }
  if (kind === 'lottie') {
    const animation: unknown = await file
      .text()
      .then(JSON.parse)
      .catch(() => null)
    if (!isLottie(animation)) throw new Error(t('canvas.notLottie', { name: file.name }))
    size = { width: animation.w, height: animation.h }
  }
  return {
    size,
    html: async () => {
      const { url } = await api.uploadAsset(canvasId, file)
      return canvasElementHtml((doc) => {
        const markup = kind === 'lottie' ? lottieMarkup : riveMarkup
        /* a template parses the scripts without running them */
        const template = doc.createElement('template')
        template.innerHTML = markup(url, `style="${FILLS_ELEMENT}"`)
        const [holder, ...scripts] = [...template.content.children]
        holder!.setAttribute(DOODLE_ATTR.drawing, 'media')
        holder!.setAttribute('data-name', name)
        return [holder!, ...scripts]
      })
    },
  }
}

async function readVideo(canvasId: string, file: File, name: string): Promise<MediaElement> {
  const { size, still } = await videoStill(file)
  return {
    size,
    html: async () => {
      const [{ url }, poster] = await Promise.all([
        api.uploadAsset(canvasId, file),
        /* a video without its still plays all the same */
        still ? api.uploadAsset(canvasId, still).catch(() => null) : null,
      ])
      return canvasElementHtml((doc) => {
        const video = doc.createElement('video')
        video.setAttribute(DOODLE_ATTR.drawing, 'media')
        video.setAttribute('data-name', name)
        video.setAttribute('src', url)
        if (poster) video.setAttribute('poster', poster.url)
        for (const attribute of ['autoplay', 'muted', 'loop', 'playsinline']) video.setAttribute(attribute, '')
        video.setAttribute('aria-label', name)
        video.setAttribute('style', `${FILLS_ELEMENT}object-fit:contain;`)
        return [video]
      })
    },
  }
}

/** How long a browser may take over a video's first picture before the import goes on without it. */
const STILL_TIMEOUT_MS = 8_000

/** A video's size and its first picture, which stands for it in a preview, an export and on a slow line. */
function videoStill(file: File): Promise<{ size: { width: number; height: number }; still: Blob | null }> {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  return new Promise<{ size: { width: number; height: number }; still: Blob | null }>((resolve) => {
    const size = () => ({ width: video.videoWidth || 640, height: video.videoHeight || 360 })
    const without = () => resolve({ size: size(), still: null })
    setTimeout(without, STILL_TIMEOUT_MS)
    video.addEventListener('error', without)
    /* a moment in, since many videos open on black */
    video.addEventListener('loadeddata', () => (video.currentTime = Math.min(0.1, (video.duration || 0) / 2)))
    video.addEventListener('seeked', () => {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext('2d')?.drawImage(video, 0, 0)
      canvas.toBlob((still) => resolve({ size: size(), still }), 'image/jpeg', 0.85)
    })
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
  }).finally(() => {
    video.removeAttribute('src')
    URL.revokeObjectURL(url)
  })
}
