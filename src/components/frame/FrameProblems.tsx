import { useT } from '../../lib/i18n'

export interface FrameProblem {
  kind: 'load' | 'error'
  detail: string
}

/* where a script came from, short enough to read on a small frame */
function shortAddress(url: string): string {
  try {
    const { host, pathname } = new URL(url)
    return host ? host + pathname : url.slice(0, 60)
  } catch {
    return url
  }
}

/** Says on the frame itself why its design may be blank: a script that never loaded, or one that threw. */
export function FrameProblems({ problems }: { problems: FrameProblem[] }) {
  const t = useT()
  /* a library that did not load explains the errors that follow it */
  const first = problems.find((p) => p.kind === 'load') ?? problems[0]
  if (!first) return null
  const text =
    first.kind === 'error'
      ? t('stage.frameScriptError', { message: first.detail })
      : first.detail
        ? t('stage.frameScriptMissing', { address: shortAddress(first.detail) })
        : t('stage.frameModuleMissing')
  return (
    <div
      role="status"
      data-frame-problem={first.kind}
      /* screen px at every zoom, from the frame's bottom-left corner; never in
         the way of a press, and never part of the design */
      className="pointer-events-none absolute bottom-0 left-0 origin-bottom-left p-2"
      style={{ width: 'calc(100% * var(--zoom, 1))', transform: 'scale(calc(1 / var(--zoom, 1)))' }}
    >
      <div className="inline-block max-w-full truncate rounded-tag bg-ink px-2 py-1 text-label text-paper">{text}</div>
    </div>
  )
}
