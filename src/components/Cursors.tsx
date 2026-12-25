import { memo, useEffect } from 'react'
import { CURSOR_CHAT_MS } from '../../shared/cursorChat'
import { useStore } from '../lib/store'
import { getIdentity } from '../lib/identity'
import { AgentIcon } from './AgentIcon'

/** What they are typing beside their cursor, gone a while after the last letter. */
function Saying({ clientId }: { clientId: string }) {
  const text = useStore((s) => s.cursorChats[clientId])
  useEffect(() => {
    if (!text) return
    const timer = window.setTimeout(() => useStore.getState().setCursorChat(clientId, ''), CURSOR_CHAT_MS)
    return () => window.clearTimeout(timer)
  }, [text, clientId])
  if (!text) return null
  return (
    <span className="mt-0.5 block w-max max-w-80 whitespace-pre-wrap break-words text-body font-normal">{text}</span>
  )
}

/* Smooth only the peer's movement. The arrow and name must counter-scale
   immediately with --zoom, without a React render. */
export const Cursors = memo(function Cursors() {
  const cursors = useStore((s) => s.cursors)
  const presences = useStore((s) => s.presences)
  const peerViewports = useStore((s) => s.peerViewports)
  const activePageId = useStore((s) => s.activePageId)
  const me = getIdentity().clientId

  return (
    <>
      {Object.entries(cursors).map(([clientId, pos]) => {
        if (clientId === me) return null
        const p = presences[clientId]
        const pageId = peerViewports[clientId]?.pageId
        if (!p || (pageId && pageId !== activePageId)) return null
        return (
          <div
            key={clientId}
            className="pointer-events-none absolute z-30 origin-top-left [transition:translate_0.06s_linear]"
            style={{ translate: `${pos.x}px ${pos.y}px`, scale: 'calc(1 / var(--zoom, 1))' }}
          >
            <svg width="18" height="20" viewBox="0 0 18 20">
              <path
                d="M1 1 L16 8.5 L9 10.5 L6.5 18 Z"
                fill={p.color}
                stroke="#fff"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
            <span
              className="absolute left-3.5 top-4 whitespace-nowrap rounded-flag px-2 py-[3px] text-caption font-medium text-white"
              style={{ background: p.color }}
            >
              {p.kind === 'agent' && (
                <>
                  <AgentIcon name={p.name} brand={p.brand} size={9} color="#fff" />{' '}
                </>
              )}
              {p.name}
              <Saying clientId={clientId} />
            </span>
          </div>
        )
      })}
    </>
  )
})
