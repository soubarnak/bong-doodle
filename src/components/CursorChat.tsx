import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { CURSOR_CHAT_MAX, CURSOR_CHAT_MS } from '../../shared/cursorChat'
import { useT } from '../lib/i18n'
import { useStore } from '../lib/store'
import { sendWs } from '../lib/ws'
import { Input } from './ui/input'

/** Words typed beside your own cursor, seen live by the others on the canvas and kept nowhere. ⌥C opens it. */
export function CursorChat({ stage }: { stage: RefObject<HTMLElement | null> }) {
  const open = useStore((s) => s.cursorChatOpen)
  const bubble = useRef<HTMLDivElement>(null)
  const pointer = useRef<{ x: number; y: number } | null>(null)

  /* where the pointer is over the stage, in its own px: written straight to the element, never rendered */
  useEffect(() => {
    const follow = (event: PointerEvent) => {
      const box = stage.current?.getBoundingClientRect()
      if (!box) return
      pointer.current = { x: event.clientX - box.left, y: event.clientY - box.top }
      place(bubble.current, pointer.current)
    }
    window.addEventListener('pointermove', follow, { passive: true })
    return () => window.removeEventListener('pointermove', follow)
  }, [stage])

  if (!open) return null
  return (
    <div
      className="absolute left-0 top-0 z-40"
      ref={(element) => {
        bubble.current = element
        const box = stage.current?.getBoundingClientRect()
        if (box) place(element, pointer.current ?? { x: box.width / 2, y: box.height / 2 })
      }}
    >
      <Bubble />
    </div>
  )
}

function place(element: HTMLElement | null, at: { x: number; y: number }): void {
  if (element) element.style.translate = `${at.x + 14}px ${at.y + 18}px`
}

function Bubble() {
  const t = useT()
  const [text, setText] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => useStore.getState().setCursorChatOpen(false), CURSOR_CHAT_MS)
    return () => window.clearTimeout(timer)
  }, [text])
  /* closed in any way, it is gone from the other screens too */
  useEffect(() => () => sendWs({ type: 'chat', text: '' }), [])

  const say = (next: string) => {
    setText(next)
    sendWs({ type: 'chat', text: next })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') useStore.getState().setCursorChatOpen(false)
    /* Enter starts the next line of talk over */
    if (event.key === 'Enter') say('')
  }
  return (
    <Input
      variant="bare"
      inputSize="auto"
      autoFocus
      value={text}
      maxLength={CURSOR_CHAT_MAX}
      aria-label={t('canvas.cursorChat')}
      placeholder={t('canvas.cursorChatPlaceholder')}
      onChange={(event) => say(event.target.value)}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={() => useStore.getState().setCursorChatOpen(false)}
      className="field-sizing-content w-auto min-w-32 max-w-80 rounded-card bg-brand px-3 py-1.5 text-white placeholder:text-white/70"
    />
  )
}
