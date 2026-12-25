import { useState } from 'react'
import type { Frame } from '../../shared/types'
import {
  DEFAULT_VIDEO,
  VIDEO_FORMATS,
  VIDEO_RATES,
  VIDEO_SCALES,
  VIDEO_SECONDS,
  videoSize,
  type VideoSettings,
} from '../../shared/videoExport'
import { trackExport } from '../lib/exportEvents'
import { downloadFrameVideo } from '../lib/frameExport'
import { useT } from '../lib/i18n'
import { Button } from './ui/button'
import { Modal, ModalActions, ModalLede, ModalTitle } from './ui/modal'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

/* the last choice holds while the app is open: a set of films is usually made alike */
let last = DEFAULT_VIDEO

/** A frame filmed as it moves: what file, how long, how smooth and how large. */
export function VideoExportModal({ frame, onClose }: { frame: Frame; onClose: () => void }) {
  const t = useT()
  const [settings, setSettings] = useState(last)
  const size = videoSize(frame, settings.scale)

  function change(patch: Partial<VideoSettings>) {
    last = { ...settings, ...patch }
    setSettings(last)
  }

  function make() {
    trackExport(settings.format, 1, 'frame_menu')
    void downloadFrameVideo(frame, settings)
    onClose()
  }

  return (
    <Modal size="sm" onClose={onClose}>
      <ModalTitle className="break-words">{t('panels.videoTitle', { name: frame.name })}</ModalTitle>
      <ModalLede>{t('panels.videoLede')}</ModalLede>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Choice
          label={t('panels.videoFormat')}
          value={settings.format}
          options={VIDEO_FORMATS.map((format) => [format, format === 'mp4' ? 'MP4' : 'WebM'])}
          onChange={(format) => change({ format: format as VideoSettings['format'] })}
        />
        <Choice
          label={t('panels.videoLength')}
          value={String(settings.seconds)}
          options={VIDEO_SECONDS.map((seconds) => [String(seconds), t('panels.videoSeconds', { count: seconds })])}
          onChange={(seconds) => change({ seconds: Number(seconds) })}
        />
        <Choice
          label={t('panels.videoRate')}
          value={String(settings.rate)}
          options={VIDEO_RATES.map((rate) => [String(rate), t('panels.videoRateValue', { rate: String(rate) })])}
          onChange={(rate) => change({ rate: Number(rate) })}
        />
        <Choice
          label={t('panels.videoSize')}
          value={String(settings.scale)}
          options={VIDEO_SCALES.map((scale) => {
            const { width, height } = videoSize(frame, scale)
            return [String(scale), `${width} × ${height}`]
          })}
          onChange={(scale) => change({ scale: Number(scale) })}
        />
      </div>
      {size.scale < settings.scale && <p className="mt-3 text-label text-ink-muted">{t('panels.videoFitted')}</p>}
      <ModalActions>
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button onClick={make}>{t('panels.videoMake')}</Button>
      </ModalActions>
    </Modal>
  )
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: (readonly [value: string, label: string])[]
  onChange: (value: string) => void
}) {
  return (
    <div className="grid gap-1.5">
      <span className="text-label text-ink-muted">{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger size="sm" aria-label={label}>
          <SelectValue>{options.find(([option]) => option === value)?.[1]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map(([option, text]) => (
            <SelectItem key={option} value={option}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
