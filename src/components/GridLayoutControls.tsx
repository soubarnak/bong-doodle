import { commonValue } from '../lib/cssValues'
import type { ElementInfo, StylePatch } from '../lib/frameBridge'
import { readSpan, readTracks, withTrackCount, writeTracks, type Track } from '../lib/gridTracks'
import { useT } from '../lib/i18n'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { ColumnGapIcon, PlusIcon, RowGapIcon, XIcon } from './ui/icons'
import { Pressable } from './ui/pressable'
import { NumberField, PropertyRow, PropertySection, SelectField, TextField } from './ui/property-field'

type Apply = (styles: StylePatch | ((el: ElementInfo) => StylePatch)) => void

const PICK_COLUMNS = 8
const PICK_ROWS = 4

function Tracks({
  axis,
  value,
  apply,
}: {
  axis: 'columns' | 'rows'
  value: string | null
  apply: (styles: StylePatch) => void
}) {
  const t = useT()
  const property = `grid-template-${axis}`
  const title = t(axis === 'columns' ? 'inspector.gridColumns' : 'inspector.gridRows')
  const tracks = value === null ? null : readTracks(value)
  const write = (next: Track[]) => apply({ [property]: writeTracks(next) })
  return (
    <div className="mt-2" role="group" aria-label={title}>
      <div className="flex items-center justify-between">
        <span className="text-caption text-ink-faint">{title}</span>
        {tracks && (
          <Button
            variant="bare"
            size="icon-sm"
            className="size-5 rounded-tag text-ink-faint"
            aria-label={t(axis === 'columns' ? 'inspector.gridAddColumn' : 'inspector.gridAddRow')}
            title={t(axis === 'columns' ? 'inspector.gridAddColumn' : 'inspector.gridAddRow')}
            onClick={() => write(withTrackCount(tracks, tracks.length + 1))}
          >
            <PlusIcon size="rail" />
          </Button>
        )}
      </div>
      {!tracks && (
        <TextField
          label={title}
          value={value ?? ''}
          placeholder={t('inspector.mixed')}
          onCommit={(next) => apply({ [property]: next || null })}
        />
      )}
      {tracks?.map((track, i) => {
        const name = t(axis === 'columns' ? 'inspector.gridColumnN' : 'inspector.gridRowN', { count: i + 1 })
        const put = (next: Track) => write(tracks.map((old, at) => (at === i ? next : old)))
        return (
          <div key={i} className="mt-1 flex items-center gap-1.5">
            <SelectField<Track['kind']>
              label={t('inspector.gridSizing', { track: name })}
              value={track.kind}
              options={[
                { value: 'fr', label: t('inspector.gridShare') },
                { value: 'px', label: t('inspector.gridFixed') },
                { value: 'auto', label: t('inspector.gridHug') },
                ...(track.kind === 'other' ? [{ value: 'other' as const, label: track.source }] : []),
              ]}
              onChange={(kind) => {
                if (kind === 'fr') put({ kind, value: 1 })
                else if (kind === 'px') put({ kind, value: 120 })
                else if (kind === 'auto') put({ kind })
              }}
            />
            {(track.kind === 'fr' || track.kind === 'px') && (
              <NumberField
                label={name}
                value={track.value}
                unit={track.kind}
                onCommit={(next) => put({ kind: track.kind, value: Math.max(0, next) })}
              />
            )}
            <Button
              variant="bare"
              size="icon-sm"
              className="size-5 shrink-0 rounded-tag text-ink-faint"
              aria-label={t('inspector.gridRemove', { track: name })}
              title={t('inspector.gridRemove', { track: name })}
              onClick={() => write(tracks.filter((_, at) => at !== i))}
            >
              <XIcon size="rail" />
            </Button>
          </div>
        )
      })}
    </div>
  )
}

/** The columns and rows of a CSS grid: press a cell of the small grid for that many, then size them one by one. */
export function GridLayoutControls({ selection, apply }: { selection: ElementInfo[]; apply: Apply }) {
  const t = useT()
  const columns = commonValue(selection, (el) => el.gridColumns ?? 'none')
  const rows = commonValue(selection, (el) => el.gridRows ?? 'none')
  const columnTracks = readTracks(columns)
  const rowTracks = readTracks(rows)
  const across = columnTracks?.length ?? 0
  const down = rowTracks?.length ?? 0
  return (
    <PropertySection title={t('inspector.gridLayout')}>
      {columnTracks && rowTracks && columns !== null && rows !== null && (
        <div role="group" aria-label={t('inspector.gridPick')} className="grid grid-cols-8 gap-0.5">
          {Array.from({ length: PICK_COLUMNS * PICK_ROWS }, (_, i) => {
            const x = (i % PICK_COLUMNS) + 1
            const y = Math.floor(i / PICK_COLUMNS) + 1
            const label = t('inspector.gridSize', { columns: x, rows: y })
            return (
              <Pressable
                key={i}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={x === across && y === Math.max(1, down)}
                className={cn(
                  'h-4 rounded-tag bg-sub hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-ink',
                  x <= across && y <= Math.max(1, down) && 'bg-ink/25',
                )}
                onClick={() =>
                  apply({
                    'grid-template-columns': writeTracks(withTrackCount(columnTracks, x)),
                    /* one row of cells means rows made as the items need them */
                    'grid-template-rows':
                      y === 1 ? 'none' : writeTracks(withTrackCount(down ? rowTracks : [{ kind: 'auto' }], y)),
                  })
                }
              />
            )
          })}
        </div>
      )}
      <Tracks axis="columns" value={columns} apply={apply} />
      <Tracks axis="rows" value={rows} apply={apply} />
      <PropertyRow label={t('inspector.rowGap')}>
        <NumberField
          label={t('inspector.rowGapLabel')}
          prefix={<RowGapIcon size="rail" />}
          value={commonValue(selection, (el) => el.rowGap ?? 0)}
          placeholder={t('inspector.mixed')}
          unit="px"
          onCommit={(v) => apply({ 'row-gap': `${Math.max(0, v)}px` })}
        />
        <NumberField
          label={t('inspector.columnGap')}
          prefix={<ColumnGapIcon size="rail" />}
          value={commonValue(selection, (el) => el.columnGap ?? 0)}
          placeholder={t('inspector.mixed')}
          unit="px"
          onCommit={(v) => apply({ 'column-gap': `${Math.max(0, v)}px` })}
        />
      </PropertyRow>
    </PropertySection>
  )
}

/** For something inside a grid: how many columns and rows it takes. */
export function GridSpanControls({ selection, apply }: { selection: ElementInfo[]; apply: Apply }) {
  const t = useT()
  const field = (axis: 'column' | 'row', label: string, prefix: string) => (
    <NumberField
      label={label}
      prefix={prefix}
      value={commonValue(selection, (el) => {
        const [start, end] = (axis === 'column' ? el.gridColumn : el.gridRow) ?? ['auto', 'auto']
        return readSpan(start, end)
      })}
      placeholder={t('inspector.mixed')}
      unit=""
      min={1}
      onCommit={(value) => {
        const count = Math.max(1, Math.round(value))
        apply({ [`grid-${axis}`]: count === 1 ? 'auto' : `span ${count}` })
      }}
    />
  )
  return (
    <PropertyRow label={t('inspector.gridSpan')}>
      {field('column', t('inspector.gridSpanColumns'), 'C')}
      {field('row', t('inspector.gridSpanRows'), 'R')}
    </PropertyRow>
  )
}
