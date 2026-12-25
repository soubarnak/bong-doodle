import { useState } from 'react'
import { commonValue } from '../lib/cssValues'
import type { ElementInfo, StylePatch } from '../lib/frameBridge'
import { useT } from '../lib/i18n'
import { FONT_AXES, FONT_FEATURES, readTags, writeTag } from '../lib/typeDetails'
import { cn } from '../lib/utils'
import { Pressable } from './ui/pressable'
import { NumberField, PropertyRow, PropertySection } from './ui/property-field'

const VARIATION = 'font-variation-settings'
const FEATURE = 'font-feature-settings'

/** A variable font's axes and a font's OpenType features. A setting the font does not have changes nothing. */
export function TypeDetailControls({
  selection,
  apply,
}: {
  selection: ElementInfo[]
  apply: (styles: StylePatch | ((el: ElementInfo) => StylePatch)) => void
}) {
  const t = useT()
  const selectionKey = selection.map((el) => `${el.tag}:${el.id}:${el.index}`).join('|')
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const used = selection.some((el) => readTags(el.fontVariation).size || readTags(el.fontFeatures).size)

  return (
    <PropertySection
      title={t('inspector.typeDetails')}
      collapsed={!used && expandedKey !== selectionKey}
      onExpand={() => setExpandedKey(selectionKey)}
    >
      {FONT_AXES.map(({ tag, label, start, slider, unit }) => (
        <PropertyRow key={tag} label={t(label)}>
          <NumberField
            label={t(label)}
            value={commonValue(selection, (el) => readTags(el.fontVariation).get(tag) ?? start)}
            placeholder={t('inspector.mixed')}
            unit={unit}
            min={-Infinity}
            slider={slider}
            onCommit={(value) =>
              apply((el) => ({ [VARIATION]: writeTag(el.fontVariation, tag, value === start ? null : value) }))
            }
          />
        </PropertyRow>
      ))}
      <div role="group" aria-label={t('inspector.fontFeatures')} className="mt-2 flex flex-wrap gap-1">
        {FONT_FEATURES.map(({ tag, label, usual }) => {
          const on = commonValue(selection, (el) => (readTags(el.fontFeatures).get(tag) ?? (usual ? 1 : 0)) > 0)
          return (
            <Pressable
              key={tag}
              type="button"
              aria-pressed={on ?? 'mixed'}
              className={cn(
                'h-[22px] rounded-row bg-sub px-2 text-caption text-ink-faint hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-ink',
                on && 'bg-paper-deep text-ink',
              )}
              onClick={() =>
                apply((el) => ({
                  [FEATURE]: writeTag(el.fontFeatures, tag, !on === usual ? null : on ? 0 : 1),
                }))
              }
            >
              {t(label)}
            </Pressable>
          )
        })}
      </div>
      <p className="mt-2 text-caption text-ink-faint">{t('inspector.typeDetailsHint')}</p>
    </PropertySection>
  )
}
