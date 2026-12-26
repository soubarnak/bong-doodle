import type { ElementInfo, StylePatch } from '../lib/frameBridge'
import { commonValue, rgbToHex } from '../lib/cssValues'
import { DEFAULT_BOX_SHADOW, parseBoxShadow, serializeBoxShadow, type BoxShadowLayer } from '../lib/shadowCss'
import { useT } from '../lib/i18n'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { PlusIcon, TrashIcon } from './ui/icons'
import { ColorField, NumberField, PropertySection } from './ui/property-field'

function readBoxShadow(el: ElementInfo): string {
  const inline = el.inline['box-shadow']
  if (typeof inline === 'string' && inline.trim() !== '') return inline.trim()
  const computed = el.boxShadow
  if (typeof computed === 'string' && computed.trim() !== '') return computed.trim()
  return 'none'
}

export function ShadowControls({
  selection,
  apply,
}: {
  selection: ElementInfo[]
  apply: (styles: StylePatch) => void
}) {
  const t = useT()
  const common = commonValue(selection, readBoxShadow)
  const mixed = selection.length > 1 && common === null
  const layers = mixed ? [] : parseBoxShadow(common)
  const collapsed = !mixed && layers.length === 0

  function commit(next: readonly BoxShadowLayer[]) {
    apply({ 'box-shadow': serializeBoxShadow(next) })
  }

  function addShadow() {
    commit([...layers, { ...DEFAULT_BOX_SHADOW }])
  }

  function updateLayer(index: number, patch: Partial<BoxShadowLayer>) {
    commit(layers.map((layer, i) => (i === index ? { ...layer, ...patch } : layer)))
  }

  function removeLayer(index: number) {
    commit(layers.filter((_, i) => i !== index))
  }

  return (
    <PropertySection
      title="Shadow"
      collapsed={collapsed}
      action={
        <Button
          variant="bare"
          size="icon-sm"
          className="size-5 rounded-tag text-ink-faint hover:bg-paper-deep hover:text-ink"
          aria-label="Add shadow"
          title="Add shadow"
          onClick={addShadow}
        >
          <PlusIcon size="rail" />
        </Button>
      }
    >
      {mixed && <p className="text-caption text-ink-faint">{t('inspector.mixed')}</p>}
      {!mixed &&
        layers.map((layer, index) => {
          const hex = rgbToHex(layer.color, true)
          const suffix = layers.length > 1 ? ` ${index + 1}` : ''
          return (
            <div
              key={index}
              className="mt-1.5 space-y-1.5 border-t border-line-soft pt-1.5 first:mt-0 first:border-t-0 first:pt-0"
            >
              <div className="grid grid-cols-2 gap-1.5">
                <NumberField
                  label={`X offset${suffix}`}
                  prefix="X"
                  value={layer.x}
                  unit="px"
                  min={-Infinity}
                  onCommit={(x) => updateLayer(index, { x })}
                />
                <NumberField
                  label={`Y offset${suffix}`}
                  prefix="Y"
                  value={layer.y}
                  unit="px"
                  min={-Infinity}
                  onCommit={(y) => updateLayer(index, { y })}
                />
                <NumberField
                  label={`Blur${suffix}`}
                  prefix="B"
                  value={layer.blur}
                  unit="px"
                  min={0}
                  onCommit={(blur) => updateLayer(index, { blur })}
                />
                <NumberField
                  label={`Spread${suffix}`}
                  prefix="S"
                  value={layer.spread}
                  unit="px"
                  min={-Infinity}
                  onCommit={(spread) => updateLayer(index, { spread })}
                />
              </div>
              <div className="flex items-center gap-1.5">
                <ColorField
                  label={`Shadow color${suffix}`}
                  value={hex}
                  clearable={false}
                  placeholder={layer.color}
                  onCommit={(color) => {
                    if (color) updateLayer(index, { color })
                  }}
                />
                <Button
                  variant="bare"
                  size="sm"
                  className={cn(
                    'h-[26px] min-h-0 shrink-0 rounded-row bg-sub px-2 text-caption text-ink-soft hover:bg-paper-deep hover:text-ink',
                    layer.inset && 'bg-paper-deep text-ink',
                  )}
                  aria-label={`Inset${suffix}`}
                  aria-pressed={layer.inset}
                  onClick={() => updateLayer(index, { inset: !layer.inset })}
                >
                  {t('inspector.shadowInset')}
                </Button>
                <Button
                  variant="bare"
                  size="icon-sm"
                  className="size-[26px] shrink-0 rounded-row text-ink-faint hover:bg-paper-deep hover:text-ink"
                  aria-label={`Remove shadow${suffix}`}
                  title={`Remove shadow${suffix}`}
                  onClick={() => removeLayer(index)}
                >
                  <TrashIcon size="rail" />
                </Button>
              </div>
            </div>
          )
        })}
    </PropertySection>
  )
}
