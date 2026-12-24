import type express from 'express'

const FRAME_ANCESTORS = "frame-ancestors 'none'"
const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=()'

function withFrameAncestors(value: string | number | readonly string[]): string {
  const current = Array.isArray(value) ? value.join('; ') : String(value)
  if (/(?:^|;)\s*frame-ancestors\b/i.test(current)) return current
  return current.trim() ? `${current}; ${FRAME_ANCESTORS}` : FRAME_ANCESTORS
}

/** Baseline HTTP security headers applied to every response.
 *  Sandboxed frame iframes rendered with `srcdoc` continue working under `frame-ancestors 'none'`.
 *  Stricter asset routes and 404 fallbacks keep their directives while retaining `frame-ancestors 'none'`. */
export const securityHeaders: express.RequestHandler = (_req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Content-Security-Policy', FRAME_ANCESTORS)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY)

  const originalSetHeader = res.setHeader.bind(res)
  res.setHeader = (name, value) => {
    if (name.toLowerCase() === 'content-security-policy') {
      return originalSetHeader(name, withFrameAncestors(value))
    }
    return originalSetHeader(name, value)
  }

  next()
}
