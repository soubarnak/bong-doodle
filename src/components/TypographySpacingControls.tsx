import type { ReactNode } from 'react'
import { commonValue } from '../lib/cssValues'
import type { ElementInfo, StylePatch } from '../lib/frameBridge'
import { useT } from '../lib/i18n'
import {
  formatLetterSpacing,
  formatLineHeight,
  parseLetterSpacing,
  parseLineHeight,
} from '../lib/typographyCss'
import { NumberField, PropertyRow, type FieldToken } from './ui/property-field'

export interface TypographySpacingControlsProps {
  selection: ElementInfo[]
  apply: (styles: StylePatch) => void
  lineHeightToken?: FieldToken
  letterSpacingToken?: FieldToken
  lineHeightTrailing?: ReactNode
  letterSpacingTrailing?: ReactNode
}

export function TypographySpacingControls({
  selection,
  apply,
  lineHeightToken,
  letterSpacingToken,
  lineHeightTrailing,
  letterSpacingTrailing,
}: TypographySpacingControlsProps) {
  const t = useT()

  const lineHeightRaw = commonValue(selection, (el) => el.lineHeight ?? null)
  const fontSize = commonValue(selection, (el) => el.fontSize ?? null)
  const letterSpacingRaw = commonValue(selection, (el) => el.letterSpacing ?? null)

  const parsedLineHeight = lineHeightRaw === null ? null : parseLineHeight(lineHeightRaw, fontSize)
  const parsedLetterSpacing = letterSpacingRaw === null ? null : parseLetterSpacing(letterSpacingRaw)

  const lineHeightUnit = parsedLineHeight?.unit === 'ratio' ? '' : parsedLineHeight?.unit === 'px' ? 'px' : ''
  const lineHeightPlaceholder = lineHeightRaw === null ? t('inspector.mixed') : t('inspector.lineHeightAuto')

  const letterSpacingUnit = parsedLetterSpacing?.unit === 'em' ? 'em' : 'px'
  const letterSpacingPlaceholder = letterSpacingRaw === null ? t('inspector.mixed') : '0'

  return (
    <>
      <PropertyRow label={t('inspector.rowLineHeight')}>
        <NumberField
          label={t('inspector.lineHeight')}
          value={parsedLineHeight ? parsedLineHeight.value : null}
          unit={lineHeightUnit}
          placeholder={lineHeightPlaceholder}
          token={lineHeightToken}
          trailing={lineHeightTrailing}
          min={0}
          onCommit={(value) => {
            const targetUnit =
              parsedLineHeight?.unit === 'ratio' ? 'ratio' : parsedLineHeight?.unit === 'px' ? 'px' : 'px'
            apply({ 'line-height': formatLineHeight(value, targetUnit, fontSize) })
          }}
        />
      </PropertyRow>
      <PropertyRow label={t('inspector.rowLetterSpacing')}>
        <NumberField
          label={t('inspector.letterSpacing')}
          value={parsedLetterSpacing ? parsedLetterSpacing.value : null}
          unit={letterSpacingUnit}
          placeholder={letterSpacingPlaceholder}
          token={letterSpacingToken}
          trailing={letterSpacingTrailing}
          min={-Infinity}
          onCommit={(value) => {
            const targetUnit = parsedLetterSpacing?.unit === 'em' ? 'em' : 'px'
            apply({ 'letter-spacing': formatLetterSpacing(value, targetUnit) })
          }}
        />
      </PropertyRow>
    </>
  )
}
