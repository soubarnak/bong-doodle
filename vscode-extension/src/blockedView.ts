/* Why a canvas panel would stay blank. A page the server keeps out of frames, or one a proxy in front of it answers
   for, shows as an empty panel: the editor tells the extension nothing. So the extension asks for the same page itself
   and reads what the browser would have gone by. */

const EDITOR_FRAME = /(?:^|\s)(?:\*|vscode-webview:(?:\/\/\*)?)(?:\s|$)/

/** Whether a page with these headers may be shown inside the editor. */
export function framingBlocked(headers: Headers): boolean {
  const lists = (headers.get('content-security-policy') ?? '')
    .split(/[;,]/)
    .map((directive) => directive.trim())
    .filter((directive) => /^frame-ancestors(?:\s|$)/i.test(directive))
  /* frame-ancestors, where a page has it, is what a browser goes by; X-Frame-Options is only read without it */
  if (lists.length) return !lists.every((list) => EDITOR_FRAME.test(list.replace(/^frame-ancestors/i, '')))
  return /deny|sameorigin/i.test(headers.get('x-frame-options') ?? '')
}

/** A sentence for the panel on why `url` cannot show in it, or null when nothing stands in the way. */
export async function blockedReason(url: string, fetchPage: typeof fetch = fetch): Promise<string | null> {
  const { host, origin } = new URL(url)
  let page: Response
  try {
    page = await fetchPage(url, { signal: AbortSignal.timeout(10_000) })
    void page.body?.cancel()
  } catch {
    return `${host} did not answer.`
  }
  if (page.status >= 500) return `${host} is not working right now (error ${page.status}).`
  /* a sign-in wall in front of the server sends the page somewhere else */
  if (page.url && new URL(page.url).origin !== origin)
    return `${host} asks for a sign-in of its own first, which an editor panel cannot show.`
  if (framingBlocked(page.headers))
    return `${host} does not allow its canvases inside an editor. Its server needs an update.`
  return null
}
