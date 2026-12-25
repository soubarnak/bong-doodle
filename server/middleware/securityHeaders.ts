import type express from 'express'
import { EDITOR_EMBED_PATH } from '../../shared/editorConnect.ts'

const NO_FRAMES = "frame-ancestors 'none'"

/** A code editor's own windows. The browser checks every window around the page, and on the desktop those are the
 *  extension's panel (`vscode-webview:`) and the editor around it (`vscode-file:`). No website can have either scheme. */
const EDITOR_FRAMES = 'frame-ancestors vscode-webview: vscode-file:'

/* the pages an editor's canvas panel shows (vscode-extension/src/canvasPanel.ts): a canvas, and the address that signs
   that one view in on the way to it. Everything else stays out of frames, the sign-in and approval pages above all. */
const CANVAS_PAGE = /^\/c\/[\w-]+\/?$/

const mayShowInEditor = (path: string) => path === EDITOR_EMBED_PATH || CANVAS_PAGE.test(path)

const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=()'

function withFrameAncestors(value: string | number | readonly string[], ancestors: string): string {
  const current = Array.isArray(value) ? value.join('; ') : String(value)
  if (/(?:^|;)\s*frame-ancestors\b/i.test(current)) return current
  return current.trim() ? `${current}; ${ancestors}` : ancestors
}

/** Baseline HTTP security headers applied to every response.
 *  Sandboxed frame iframes rendered with `srcdoc` continue working under `frame-ancestors 'none'`.
 *  Stricter asset routes and 404 fallbacks keep their directives while retaining the page's `frame-ancestors`.
 *  X-Frame-Options cannot name an editor, so a page an editor may show goes without it. */
export const securityHeaders: express.RequestHandler = (req, res, next) => {
  const inEditor = mayShowInEditor(req.path)
  const ancestors = inEditor ? EDITOR_FRAMES : NO_FRAMES
  if (!inEditor) res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Content-Security-Policy', ancestors)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY)

  const originalSetHeader = res.setHeader.bind(res)
  res.setHeader = (name, value) => {
    if (name.toLowerCase() === 'content-security-policy') {
      return originalSetHeader(name, withFrameAncestors(value, ancestors))
    }
    return originalSetHeader(name, value)
  }

  next()
}
