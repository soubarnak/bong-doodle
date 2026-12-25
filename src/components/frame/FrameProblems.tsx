import type { MissingPart } from '../../frame-runtime/missing'
import { useT } from '../../lib/i18n'
import { canDraw3D, scenesWaitForTap } from '../../lib/liveScenes'
import { useRestedFrames } from '../../lib/restedFrames'
import { useStore } from '../../lib/store'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { Pressable } from '../ui/pressable'

export interface FrameProblem {
  kind: 'load' | 'error'
  detail: string
}

interface Line {
  kind: FrameProblem['kind'] | MissingPart['kind'] | 'rested'
  text: string
  /** what a press on it does, where it can be put right from here */
  fix?: { label: string; run: () => void }
}

/* where a file came from, short enough to read on a small frame */
function shortAddress(url: string): string {
  try {
    const { host, pathname } = new URL(url)
    return host ? host + pathname : url.slice(0, 60)
  } catch {
    return url
  }
}

function scriptText({ kind, detail }: FrameProblem, t: ReturnType<typeof useT>): string {
  /* three.js and the like say WebGL when they get no context */
  if (kind === 'error' && /webgl/i.test(detail) && !canDraw3D()) return t('stage.frameNo3D')
  if (kind === 'error') return t('stage.frameScriptError', { message: detail })
  return detail ? t('stage.frameScriptMissing', { address: shortAddress(detail) }) : t('stage.frameModuleMissing')
}

interface FrameProblemsProps {
  frameId: string
  problems: FrameProblem[]
  missing: MissingPart[]
  /** the design has the pointer, or the canvas is being panned: the badge only says, and takes no press */
  inert: boolean
}

/** The frame's badge: why its design may look wrong. A script that failed, a picture or font that never came, a 3D
 *  scene standing still. A press lists them all, each with its way out. */
export function FrameProblems({ frameId, problems, missing, inert }: FrameProblemsProps) {
  const t = useT()
  const rested = useRestedFrames((s) => s.ids.has(frameId))
  const select = (selector: string) => {
    const store = useStore.getState()
    store.pickElement({ frameId, selector })
  }
  const lines: Line[] = [
    /* a library that did not load explains the errors that follow it */
    ...[...problems]
      .sort((a, b) => Number(a.kind === 'error') - Number(b.kind === 'error'))
      .map((problem) => ({ kind: problem.kind, text: scriptText(problem, t) })),
    ...missing.map(({ kind, detail, selector }) => ({
      kind,
      text:
        kind === 'picture'
          ? t('stage.framePictureMissing', { address: shortAddress(detail) })
          : t('stage.frameFontMissing', { font: detail }),
      fix: {
        label: kind === 'picture' ? t('stage.framePictureFix') : t('stage.frameFontFix'),
        run: () => select(selector),
      },
    })),
    ...(rested
      ? [
          {
            kind: 'rested' as const,
            text: t(scenesWaitForTap() ? 'stage.frameSceneTap' : 'stage.frameSceneRested'),
            /* a selected frame's scenes come first (liveScenes.ts) */
            fix: { label: t('stage.frameSceneWake'), run: () => useStore.getState().select(frameId) },
          },
        ]
      : []),
  ]
  const first = lines[0]
  if (!first) return null
  return (
    <div
      role="status"
      data-frame-problem={first.kind}
      /* screen px at every zoom, from the frame's bottom-left corner, and never part of the design */
      className="pointer-events-none absolute bottom-0 left-0 z-10 origin-bottom-left p-2"
      style={{ width: 'calc(100% * var(--zoom, 1))', transform: 'scale(calc(1 / var(--zoom, 1)))' }}
    >
      <Popover>
        <PopoverTrigger asChild>
          <Pressable
            layout="inline"
            focus="ring"
            tabIndex={inert ? -1 : 0}
            className={`max-w-full gap-1.5 rounded-tag bg-ink px-2 py-1 text-label text-paper ${inert ? '' : 'pointer-events-auto'}`}
            onPointerDown={(ev) => ev.stopPropagation()}
            onDoubleClick={(ev) => ev.stopPropagation()}
          >
            <span className="truncate">{first.text}</span>
            {lines.length > 1 && <span className="shrink-0 tabular-nums">+{lines.length - 1}</span>}
          </Pressable>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label={t('stage.frameProblems')}
          onPointerDown={(ev) => ev.stopPropagation()}
          className="p-3"
        >
          <ul className="flex flex-col gap-2.5">
            {lines.map(({ kind, text, fix }) => (
              <li key={kind + text} className="flex flex-col items-start gap-0.5 break-words">
                <span className="max-w-full">{text}</span>
                {fix && (
                  <Pressable layout="inline" focus="ring" className="text-brand hover:underline" onClick={fix.run}>
                    {fix.label}
                  </Pressable>
                )}
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  )
}
