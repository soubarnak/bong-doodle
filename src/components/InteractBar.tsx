import { useEffect, useRef } from 'react'
import { onFrameMessage, setFrameInteracting } from '../lib/frameBridge'
import { useT } from '../lib/i18n'
import { useStore } from '../lib/store'
import { Pressable } from './ui/pressable'

/** Playing with a live design: the frame it is on (`liveFrameId`) has the pointer, the wheel and the keys, and this
 *  pill says so and leads out. Esc leaves too, wherever the keyboard is; so does selecting anything else, another tool
 *  or hiding the frame. */
export function InteractBar() {
  const id = useStore((s) => s.liveFrameId)
  const name = useStore((s) => s.canvas?.frames.find((frame) => frame.id === id && !frame.hidden)?.name)
  const still = useStore((s) => s.tool === 'select' && s.selectedIds.length === 1 && s.selectedIds[0] === id)
  const leave = useStore((s) => s.setLiveFrame)
  if (!id) return null
  if (name === undefined || !still) return <Leave />
  return <Playing key={id} id={id} name={name} onLeave={() => leave(null)} />
}

function Leave() {
  useEffect(() => useStore.getState().setLiveFrame(null), [])
  return null
}

function Playing({ id, name, onLeave }: { id: string; name: string; onLeave: () => void }) {
  const t = useT()
  const leave = useRef(onLeave)
  useEffect(() => {
    leave.current = onLeave
  })
  useEffect(() => {
    const iframe = () =>
      document.querySelector<HTMLIFrameElement>(`[data-frame-home="${CSS.escape(id)}"] iframe`) ?? undefined
    const start = () => {
      setFrameInteracting(id, true)
      iframe()?.focus({ preventScroll: true })
    }
    start()
    const unsubscribe = onFrameMessage(
      () => iframe()?.contentWindow,
      (message) => {
        /* a design that started afresh knows nothing of it yet */
        if (message.type === 'doodle:frame-ready') start()
        if (message.type === 'doodle:esc') leave.current()
      },
    )
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      leave.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      unsubscribe()
      window.removeEventListener('keydown', onKey, true)
      setFrameInteracting(id, false)
      iframe()?.blur()
    }
  }, [id])

  return (
    <div
      role="status"
      data-interact-bar=""
      className="absolute left-1/2 top-[calc(var(--chrome-top,0px)+7px)] z-[36] flex max-w-[min(420px,90vw)] -translate-x-1/2 items-center gap-2 rounded-full bg-brand py-1.5 pr-2 pl-3.5 text-body font-medium text-white shadow-pop"
    >
      <span className="truncate">{t('stage.interacting', { name })}</span>
      <Pressable
        layout="inline"
        focus="ring"
        className="shrink-0 rounded-full bg-white/25 px-2.5 py-0.5 hover:bg-white/40"
        title={t('stage.interactLeave')}
        onClick={onLeave}
      >
        {t('stage.interactDone')}
      </Pressable>
    </div>
  )
}
