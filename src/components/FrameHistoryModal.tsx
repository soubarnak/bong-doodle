import { useEffect, useState } from 'react'
import type { Frame, FrameVersion, FrameVersionInfo } from '../../shared/types'
import { api, errorMessage } from '../lib/api'
import { recordUpdate } from '../lib/history'
import { canEditOpenCanvas, useStore } from '../lib/store'
import { timeAgo } from '../lib/time'
import { AgentIcon } from './AgentIcon'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { ListMeta, ListRow, ListSummary, ListTitle } from './ui/list'
import { Modal, ModalActions, ModalLede, ModalSpacer, ModalTitle } from './ui/modal'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { cn } from '@/lib/utils'
import { getLocale, t as translate, useT } from '@/lib/i18n'

/* a version is shown at its own size, scaled to fit the modal */
const PREVIEW_W = 696
const CURRENT = 'current'

type Shown = Pick<FrameVersion, 'html' | 'width' | 'height'>

/** A frame's design history: every state a later edit replaced, newest
 *  first, with the live design on top. Pick one to preview it at its own
 *  size; Restore puts it back (HTML and size) through the server, so the
 *  whole room sees it land. The server files the current design as a version
 *  first, so a restore can itself be undone from here — and ⌘Z reverts it
 *  locally like any other edit. */
export function FrameHistoryModal({ frame, onClose }: { frame: Frame; onClose: () => void }) {
  /* the live frame: the prop is a snapshot from the menu that opened us */
  const live = useStore((s) => s.canvas?.frames.find((f) => f.id === frame.id)) ?? frame
  /* a view or comment link may browse the history, not restore from it */
  const readOnly = useStore((s) => !canEditOpenCanvas(s))
  const [versions, setVersions] = useState<FrameVersionInfo[] | null>(null)
  const [selected, setSelected] = useState<FrameVersionInfo | 'current' | null>(null)
  const [loaded, setLoaded] = useState<FrameVersion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /* what the picked version is held against, side by side: a version's id or CURRENT; null, alone */
  const [against, setAgainst] = useState<string | null>(null)
  const [other, setOther] = useState<FrameVersion | null>(null)
  const t = useT()

  useEffect(() => {
    let alive = true
    api
      .frameVersions(frame.id)
      .then((list) => alive && setVersions(list))
      .catch((err) => alive && setError(errorMessage(err, translate('panels.historyLoadFailed'))))
    return () => {
      alive = false
    }
  }, [frame.id])

  useEffect(() => {
    if (!selected || selected === 'current') return
    let alive = true
    api
      .frameVersion(frame.id, selected.id)
      .then((version) => alive && setLoaded(version))
      .catch((err) => alive && setError(errorMessage(err, translate('panels.historyVersionFailed'))))
    return () => {
      alive = false
    }
  }, [frame.id, selected])

  useEffect(() => {
    if (!against || against === CURRENT) return
    let alive = true
    api
      .frameVersion(frame.id, against)
      .then((version) => alive && setOther(version))
      .catch((err) => alive && setError(errorMessage(err, translate('panels.historyVersionFailed'))))
    return () => {
      alive = false
    }
  }, [frame.id, against])

  async function restore(version: FrameVersionInfo) {
    setBusy(true)
    setError(null)
    try {
      /* the undo copy is the server's, not this client's: during an agent's
         reveal the local frame holds only the HTML shown so far */
      const { frame: after, replaced } = await api.restoreFrameVersion(frame.id, version.id)
      recordUpdate(frame.id, replaced, { html: after.html, width: after.width, height: after.height })
      useStore.getState().upsertFrame(after)
      useStore.getState().pushNotice(t('panels.historyRestored', { name: after.name, when: timeAgo(version.savedAt) }))
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('panels.historyRestoreFailed')))
      setBusy(false)
    }
  }

  /* who wrote the picked state, and when — known from the listing before its HTML loads */
  const picked =
    selected === 'current'
      ? {
          label: t('panels.historyCurrentBy'),
          name: live.updatedBy,
          kind: undefined,
          at: live.updatedAt,
          why: undefined,
        }
      : selected
        ? {
            label: t('panels.historyBy'),
            name: selected.savedBy,
            kind: selected.savedByKind,
            at: selected.savedAt,
            why: selected.why,
          }
        : null
  const shown: Shown | null =
    selected === 'current'
      ? { html: live.html, width: live.width, height: live.height }
      : selected && loaded?.id === selected.id
        ? loaded
        : null
  const heldAgainst: Shown | null = against === CURRENT ? live : other?.id === against ? other : null
  const nameOf = (id: string) => {
    if (id === CURRENT) return t('panels.historyCurrent')
    const at = versions?.findIndex((v) => v.id === id) ?? -1
    return at < 0 ? '' : `v${versions!.length - at} · ${timeAgo(versions![at]!.savedAt)}`
  }

  return (
    <Modal size="xl" onClose={onClose}>
      <div className="flex flex-wrap items-baseline gap-2.5">
        <ModalTitle className="break-words">{t('panels.historyTitle', { name: live.name })}</ModalTitle>
        {shown && (
          <Badge tone="outline" className="rounded-full px-2 py-px">
            {Math.round(shown.width)}×{Math.round(shown.height)}
          </Badge>
        )}
      </div>
      {error && <p className="mt-2.5 text-body text-accent-ink">{error}</p>}
      {picked ? (
        <>
          <div className="mt-1.5 flex items-center gap-1.5 text-caption text-ink-faint">
            {picked.label} <Author name={picked.name} kind={picked.kind} /> ·{' '}
            {new Date(picked.at).toLocaleString(getLocale())}
          </div>
          {picked.why && <p className="mt-1 text-body text-ink-soft">{picked.why}</p>}
          {shown && against ? (
            <div className="mt-3.5 grid grid-cols-2 gap-3 phone:grid-cols-1">
              <figure className="min-w-0">
                <figcaption className="flex h-7 items-center text-label font-medium">
                  {nameOf(selected === 'current' ? CURRENT : selected!.id)}
                </figcaption>
                <VersionPreview title={live.name} version={shown} columns={2} />
              </figure>
              <figure className="min-w-0">
                <Select value={against} onValueChange={setAgainst}>
                  <SelectTrigger size="sm" className="w-full" aria-label={t('panels.historyCompareWith')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[CURRENT, ...(versions ?? []).map((v) => v.id)].map((id) => (
                      <SelectItem key={id} value={id}>
                        {nameOf(id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {heldAgainst ? (
                  <VersionPreview title={nameOf(against)} version={heldAgainst} columns={2} />
                ) : (
                  <ModalLede>{t('panels.historyLoadingVersion')}</ModalLede>
                )}
              </figure>
            </div>
          ) : shown ? (
            <VersionPreview title={live.name} version={shown} />
          ) : (
            <ModalLede>{t('panels.historyLoadingVersion')}</ModalLede>
          )}
          <ModalActions>
            <Button variant="ghost" disabled={busy} onClick={() => (against ? setAgainst(null) : setSelected(null))}>
              {t('common.back')}
            </Button>
            <ModalSpacer />
            {!against && !!versions?.length && (
              <Button onClick={() => setAgainst(selected === 'current' ? versions[0]!.id : CURRENT)}>
                {t('panels.historyCompare')}
              </Button>
            )}
            {selected && selected !== 'current' && !readOnly && (
              <Button variant="primary" disabled={busy || !shown} onClick={() => void restore(selected)}>
                {busy ? t('panels.memoryRestoring') : t('panels.memoryRestore')}
              </Button>
            )}
          </ModalActions>
        </>
      ) : (
        <>
          <ModalLede>{t('panels.historyLede')}</ModalLede>
          <div className="mt-3.5 overflow-hidden rounded-card border border-line bg-surface">
            <ListRow className="border-b-0" onClick={() => setSelected('current')}>
              <ListTitle>{t('panels.historyCurrent')}</ListTitle>
              <ListSummary>
                {Math.round(live.width)}×{Math.round(live.height)} · {kb(live.html.length)}
              </ListSummary>
              <ListMeta className="flex items-center gap-1">
                <Author name={live.updatedBy} /> · {timeAgo(live.updatedAt)}
              </ListMeta>
            </ListRow>
            {versions === null && !error && <ModalLede className="px-4 pb-3">{t('common.loading')}</ModalLede>}
            {versions?.length === 0 && <ModalLede className="px-4 pb-3">{t('panels.historyEmpty')}</ModalLede>}
            {(versions ?? []).map((v, i) => (
              <ListRow key={v.id} className="border-b-0 border-t border-line-soft" onClick={() => setSelected(v)}>
                <ListTitle>v{(versions?.length ?? 0) - i}</ListTitle>
                <ListSummary>
                  {v.why ?? `${Math.round(v.width)}×${Math.round(v.height)} · ${kb(v.htmlBytes)}`}
                </ListSummary>
                <ListMeta className="flex items-center gap-1">
                  <Author name={v.savedBy} kind={v.savedByKind} /> · {timeAgo(v.savedAt)}
                </ListMeta>
              </ListRow>
            ))}
          </div>
          <ModalActions>
            <Button variant="ghost" onClick={onClose}>
              {t('common.close')}
            </Button>
          </ModalActions>
        </>
      )}
    </Modal>
  )
}

function kb(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`
}

function Author({ name, kind }: { name: string; kind?: FrameVersion['savedByKind'] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {kind === 'agent' && <AgentIcon name={name} size={11} />}
      {name}
    </span>
  )
}

/** The version's HTML at its own size, scaled to fit; no scripts run. */
function VersionPreview({ title, version, columns = 1 }: { title: string; version: Shown; columns?: 1 | 2 }) {
  const full = Math.min(PREVIEW_W, window.innerWidth - 110)
  const w = columns === 2 && window.innerWidth >= PREVIEW_W ? (full - 12) / 2 : full
  const scale = Math.min(1, w / version.width)
  return (
    <div
      className={cn('overflow-auto rounded-card border border-line bg-surface', columns === 1 && 'mt-3.5')}
      style={{ height: Math.min(version.height * scale, window.innerHeight * 0.55) }}
    >
      <iframe
        className="pointer-events-none origin-top-left border-0"
        title={title}
        srcDoc={version.html}
        sandbox=""
        tabIndex={-1}
        style={{ width: version.width, height: version.height, transform: `scale(${scale})` }}
      />
    </div>
  )
}
