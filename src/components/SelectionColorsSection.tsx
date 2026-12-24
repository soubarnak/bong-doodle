import { useT } from '@/lib/i18n'
import type { SelectionColor } from '@/lib/selectionColors'
import { Input } from '@/components/ui/input'
import { ColorField, ColorSwatch, PropertySection, StaticField } from '@/components/ui/property-field'

export interface SelectionColorsSectionProps {
  colors: SelectionColor[]
  onReplace: (fromColor: string, toColor: string) => void
  disabled?: boolean
}

export function SelectionColorsSection({ colors, onReplace, disabled = false }: SelectionColorsSectionProps) {
  const t = useT()
  if (!colors.length) return null

  return (
    <PropertySection title={t('inspector.sectionSelectionColors')}>
      <div className="flex flex-col gap-1.5">
        {colors.map(({ color, count }) => (
          <div key={color} className="flex items-center gap-1.5">
            {disabled ? (
              <StaticField className="gap-1.5 opacity-60">
                <ColorSwatch label={`Selection color ${color}`} value={color} disabled onCommit={() => {}} />
                <Input
                  variant="bare"
                  inputSize="auto"
                  aria-label={`Selection color ${color}`}
                  className="font-mono text-caption uppercase text-ink-soft"
                  value={color}
                  disabled
                  readOnly
                />
              </StaticField>
            ) : (
              <ColorField
                value={color}
                clearable={false}
                label={`Selection color ${color}`}
                onCommit={(next) => {
                  if (next && next.toLowerCase() !== color.toLowerCase()) {
                    onReplace(color, next.toLowerCase())
                  }
                }}
              />
            )}
            <span className="min-w-5 flex-none text-right font-mono text-micro text-ink-faint">{count}</span>
          </div>
        ))}
      </div>
    </PropertySection>
  )
}
