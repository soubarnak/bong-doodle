import { useState } from 'react'
import { commonValue } from '../lib/cssValues'
import { BLEND_MODES, getBlurPx, setBlurPx, type BlendMode } from '../lib/effectsCss'
import type { ElementInfo, StylePatch } from '../lib/frameBridge'
import { useT, type PlainMessageKey } from '../lib/i18n'
import { lookPatch, LOOKS, readLook, readStrength, type Look } from '../lib/looks'
import { NumberField, PropertyRow, PropertySection, SelectField } from './ui/property-field'

const BLEND_MODE_LABELS: Record<BlendMode, PlainMessageKey> = {
  normal: 'inspector.blendNormal',
  multiply: 'inspector.blendMultiply',
  screen: 'inspector.blendScreen',
  overlay: 'inspector.blendOverlay',
  darken: 'inspector.blendDarken',
  lighten: 'inspector.blendLighten',
  'color-dodge': 'inspector.blendColorDodge',
  'color-burn': 'inspector.blendColorBurn',
  'hard-light': 'inspector.blendHardLight',
  'soft-light': 'inspector.blendSoftLight',
  difference: 'inspector.blendDifference',
  exclusion: 'inspector.blendExclusion',
  hue: 'inspector.blendHue',
  saturation: 'inspector.blendSaturation',
  color: 'inspector.blendColor',
  luminosity: 'inspector.blendLuminosity',
}

const LOOK_LABELS: Record<Look, PlainMessageKey> = {
  none: 'inspector.lookNone',
  glass: 'inspector.lookGlass',
  grain: 'inspector.lookGrain',
  halftone: 'inspector.lookHalftone',
  mesh: 'inspector.lookMesh',
}

export function EffectsControls({
  selection,
  apply,
}: {
  selection: ElementInfo[]
  apply: (styles: StylePatch | ((el: ElementInfo) => StylePatch)) => void
}) {
  const t = useT()
  const hasEffects = selection.some(
    (el) =>
      readLook(el) !== 'none' ||
      getBlurPx(el.filter) > 0 ||
      getBlurPx(el.backdropFilter) > 0 ||
      (el.mixBlendMode != null && el.mixBlendMode !== 'normal'),
  )
  const selectionKey = selection.map((el) => `${el.tag}:${el.id}:${el.index}`).join('|')
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const collapsed = !hasEffects && expandedKey !== selectionKey
  const look = commonValue(selection, readLook)
  const layerBlur = commonValue(selection, (el) => getBlurPx(el.filter))
  const backdropBlur = commonValue(selection, (el) => getBlurPx(el.backdropFilter))
  const blendMode = commonValue(selection, (el) => (el.mixBlendMode ?? 'normal') as BlendMode)
  const currentFilter = commonValue(selection, (el) => el.filter ?? 'none') ?? selection[0]?.filter
  const currentBackdrop = commonValue(selection, (el) => el.backdropFilter ?? 'none') ?? selection[0]?.backdropFilter
  const blendOptions = BLEND_MODES.map((mode) => ({ value: mode, label: t(BLEND_MODE_LABELS[mode]) }))

  return (
    <PropertySection
      title={t('inspector.sectionEffects')}
      collapsed={collapsed}
      onExpand={() => setExpandedKey(selectionKey)}
    >
      <PropertyRow label={t('inspector.look')}>
        <SelectField<Look>
          label={t('inspector.look')}
          value={look}
          options={LOOKS.map((value) => ({ value, label: t(LOOK_LABELS[value]) }))}
          placeholder={t('inspector.mixed')}
          onChange={(next) => apply((el) => lookPatch(el, next))}
        />
        {(look === 'grain' || look === 'halftone') && (
          <NumberField
            label={t('inspector.lookStrength')}
            value={commonValue(selection, readStrength)}
            unit="%"
            max={100}
            slider={[0, 100]}
            onCommit={(value) => apply((el) => lookPatch(el, look, value))}
          />
        )}
      </PropertyRow>
      <PropertyRow label={t('inspector.layerBlur')}>
        <NumberField
          label={t('inspector.layerBlur')}
          value={layerBlur}
          placeholder={t('inspector.mixed')}
          unit="px"
          min={0}
          onCommit={(value) => apply({ filter: setBlurPx(currentFilter, value) })}
        />
      </PropertyRow>
      <PropertyRow label={t('inspector.backdropBlur')}>
        <NumberField
          label={t('inspector.backdropBlur')}
          value={backdropBlur}
          placeholder={t('inspector.mixed')}
          unit="px"
          min={0}
          onCommit={(value) => apply({ 'backdrop-filter': setBlurPx(currentBackdrop, value) })}
        />
      </PropertyRow>
      <PropertyRow label={t('inspector.rowBlendMode')}>
        <SelectField<BlendMode>
          label={t('inspector.blendMode')}
          value={blendMode}
          options={blendOptions}
          placeholder={t('inspector.mixed')}
          onChange={(mode) => apply({ 'mix-blend-mode': mode })}
        />
      </PropertyRow>
    </PropertySection>
  )
}
