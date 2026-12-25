/**
 * When a frame's picture is taken. A flat design is finished once its files are in; a drawn scene
 * needs its first frames, and an opening animation needs longer. A frame can say so itself, in
 * its own markup, so the choice travels with every copy, version and export of the design:
 *
 *  - `<html data-preview-at="2.5">`: the picture is of this many seconds after loading.
 *  - `data-preview-ready`: a script sets it on `<html>` once the scene is worth a picture.
 */

export const PREVIEW_AT_ATTRIBUTE = 'data-preview-at'
export const PREVIEW_READY_ATTRIBUTE = 'data-preview-ready'

/** As late as a chosen moment may be, in seconds. */
export const MAX_PREVIEW_AT_S = 10

const HTML_TAG = /<html\b[^>]*>/i
const AT = new RegExp(`\\s${PREVIEW_AT_ATTRIBUTE}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')

/** The moment a frame names for its picture, in milliseconds after loading. */
export function previewMoment(html: string): number | undefined {
  const match = AT.exec(HTML_TAG.exec(html)?.[0] ?? '')
  const seconds = Number(match?.[1] ?? match?.[2] ?? match?.[3])
  if (!match || !Number.isFinite(seconds) || seconds < 0) return undefined
  return Math.round(Math.min(seconds, MAX_PREVIEW_AT_S) * 1000)
}

/** The same document with its moment set, or taken away with null. */
export function withPreviewMoment(html: string, seconds: number | null): string {
  const attribute = seconds === null ? '' : ` ${PREVIEW_AT_ATTRIBUTE}="${seconds}"`
  const tag = HTML_TAG.exec(html)?.[0]
  if (tag) return html.replace(HTML_TAG, () => tag.replace(AT, '').replace(/\s*>$/, `${attribute}>`))
  if (!attribute) return html
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)?.[0] ?? ''
  return `${doctype}<html${attribute}>${html.slice(doctype.length)}</html>`
}

/** Whether the frame's own code says when it is ready. */
export function signalsReady(html: string): boolean {
  return html.includes(PREVIEW_READY_ATTRIBUTE) || html.includes('previewReady')
}
