export type PaddingSide = 'top' | 'right' | 'bottom' | 'left'
export type SpacingProperty = 'row-gap' | 'column-gap' | `padding-${PaddingSide}`

export const SPACING_SNAP_STEP = 8

export interface SpacingValueInput {
  initial: number
  delta: number
  shiftKey?: boolean
  cancelled?: boolean
}

export interface SpacingPatchInput extends SpacingValueInput {
  target: SpacingProperty
  altKey?: boolean
}

export function computeSpacingValue({ initial, delta, shiftKey = false, cancelled = false }: SpacingValueInput): number {
  if (cancelled) return Math.max(0, Math.round(initial))
  const raw = Math.max(0, initial + delta)
  if (shiftKey) return Math.max(0, Math.round(raw / SPACING_SNAP_STEP) * SPACING_SNAP_STEP)
  return Math.round(raw)
}

export function resolvePaddingSides(side: PaddingSide, altKey: boolean): readonly PaddingSide[] {
  if (!altKey) return [side]
  return side === 'left' || side === 'right' ? ['left', 'right'] : ['top', 'bottom']
}

export function computeSpacingPatch({
  target,
  initial,
  delta,
  shiftKey = false,
  altKey = false,
  cancelled = false,
}: SpacingPatchInput): { value: number; patch: Record<string, string> } {
  const value = computeSpacingValue({ initial, delta, shiftKey, cancelled })
  const px = `${value}px`
  if (target.startsWith('padding-')) {
    const side = target.slice('padding-'.length) as PaddingSide
    const patch: Record<string, string> = {}
    for (const resolved of resolvePaddingSides(side, altKey)) {
      patch[`padding-${resolved}`] = px
    }
    return { value, patch }
  }
  return { value, patch: { [target]: px } }
}
