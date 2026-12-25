import type { HTTPRequest, Page } from 'puppeteer-core'

/**
 * What went wrong while a page was drawn: a file that did not arrive, a script that threw. A
 * picture of the page cannot say why part of it is missing, so the agent that asked for the
 * picture is told beside it.
 */

export interface RenderProblem {
  /** what is missing or broken */
  kind: 'picture' | 'font' | 'stylesheet' | 'script' | 'media' | 'data' | 'error'
  /** the file, without its query */
  url?: string
  detail: string
}

const MAX_PROBLEMS = 12
const MAX_DETAIL = 300

const KIND: Partial<Record<ReturnType<HTTPRequest['resourceType']>, RenderProblem['kind']>> = {
  image: 'picture',
  font: 'font',
  stylesheet: 'stylesheet',
  script: 'script',
  media: 'media',
  xhr: 'data',
  fetch: 'data',
}

/** An address an agent can recognise: no query, which may hold a signed link's key. */
function plainAddress(raw: string): string {
  try {
    const url = new URL(raw)
    return `${url.origin}${url.pathname}`
  } catch {
    return raw.slice(0, 200)
  }
}

/** Notes every fault from now until the page closes; read the list when the picture is taken. */
export function watchProblems(page: Page): RenderProblem[] {
  const problems: RenderProblem[] = []
  const add = (problem: RenderProblem) => {
    const detail = problem.detail.replace(/\s+/g, ' ').slice(0, MAX_DETAIL)
    if (problems.length >= MAX_PROBLEMS) return
    if (problems.some((known) => known.url === problem.url && known.detail === detail)) return
    problems.push({ ...problem, detail })
  }
  const failed = (request: HTTPRequest, detail: string) => {
    const kind = KIND[request.resourceType()]
    if (kind) add({ kind, url: plainAddress(request.url()), detail })
  }
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText ?? ''
    /* a request the page itself dropped (a source it changed its mind about) is no fault */
    if (reason !== 'net::ERR_ABORTED') failed(request, 'did not load')
  })
  page.on('response', (response) => {
    if (response.status() >= 400) failed(response.request(), `answered ${response.status()}`)
  })
  page.on('pageerror', (error) =>
    add({ kind: 'error', detail: error instanceof Error ? error.message : String(error) }),
  )
  return problems
}

/* the picture's own bytes are the key, so what went wrong follows it through every cache and
   goes with it when the last copy is dropped */
const byPicture = new WeakMap<Buffer, readonly RenderProblem[]>()

export function noteProblems(picture: Buffer, problems: readonly RenderProblem[]): Buffer {
  if (problems.length) byPicture.set(picture, problems)
  return picture
}

export function problemsIn(picture: Buffer): readonly RenderProblem[] {
  return byPicture.get(picture) ?? []
}

/** One line per fault for the agent, or nothing when the page loaded whole. */
export function problemsNote(problems: readonly RenderProblem[]): string {
  if (!problems.length) return ''
  const lines = problems.map(({ kind, url, detail }) =>
    kind === 'error' ? `- script error: ${detail}` : `- ${kind} ${url ?? ''} ${detail}`,
  )
  return `Not everything in this frame loaded, so the picture may be missing parts:\n${lines.join('\n')}`
}
